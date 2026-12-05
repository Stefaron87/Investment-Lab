import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Check,
  Copy,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import {
  askAssistantApi,
  AssistantChatMessage,
  AssistantWorkspaceSnapshot,
} from '../services/assistantService';

interface AssistantDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  contextSnapshot: AssistantWorkspaceSnapshot;
  pendingPrompt: string | null;
  onConsumePendingPrompt: () => void;
}

interface StoredMessage extends AssistantChatMessage {
  id: string;
  timestampIso: string;
}

function renderInlineFormatting(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={`b-${idx++}`} className="font-semibold text-slate-900 dark:text-slate-100">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={`c-${idx++}`}
          className="font-mono text-[12px] px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return parts;
}

function FormattedAssistantReply({ content }: { content: string }) {
  const lines = content.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let listItems: string[] = [];
  let listOrdered = false;
  let blockIdx = 0;

  const flushList = () => {
    if (listItems.length === 0) return;
    if (listOrdered) {
      blocks.push(
        <ol
          key={`ol-${blockIdx++}`}
          className="list-decimal pl-5 space-y-1.5 text-[13px] leading-relaxed text-slate-700 dark:text-slate-200"
        >
          {listItems.map((item, i) => (
            <li key={i}>{renderInlineFormatting(item)}</li>
          ))}
        </ol>
      );
    } else {
      blocks.push(
        <ul
          key={`ul-${blockIdx++}`}
          className="list-disc pl-5 space-y-1.5 text-[13px] leading-relaxed text-slate-700 dark:text-slate-200"
        >
          {listItems.map((item, i) => (
            <li key={i}>{renderInlineFormatting(item)}</li>
          ))}
        </ul>
      );
    }
    listItems = [];
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushList();
      continue;
    }

    const bulletMatch = trimmed.match(/^[-*•]\s+(.*)$/);
    const orderedMatch = trimmed.match(/^\d+[.)]\s+(.*)$/);

    if (bulletMatch) {
      if (listItems.length > 0 && listOrdered) flushList();
      listOrdered = false;
      listItems.push(bulletMatch[1]);
      continue;
    }

    if (orderedMatch) {
      if (listItems.length > 0 && !listOrdered) flushList();
      listOrdered = true;
      listItems.push(orderedMatch[1]);
      continue;
    }

    flushList();

    const headingMatch = trimmed.match(/^#{1,3}\s+(.*)$/);
    if (headingMatch) {
      blocks.push(
        <h4
          key={`h-${blockIdx++}`}
          className="text-[13px] font-semibold text-slate-900 dark:text-slate-100 pt-1"
        >
          {renderInlineFormatting(headingMatch[1])}
        </h4>
      );
      continue;
    }

    blocks.push(
      <p
        key={`p-${blockIdx++}`}
        className="text-[13px] leading-relaxed text-slate-700 dark:text-slate-200"
      >
        {renderInlineFormatting(trimmed)}
      </p>
    );
  }

  flushList();

  return <div className="space-y-2">{blocks}</div>;
}

export const AssistantDrawer: React.FC<AssistantDrawerProps> = ({
  isOpen,
  onClose,
  contextSnapshot,
  pendingPrompt,
  onConsumePendingPrompt,
}) => {
  const [messages, setMessages] = useState<StoredMessage[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const inFlightRef = useRef(false);
  const messagesRef = useRef<StoredMessage[]>(messages);
  messagesRef.current = messages;

  const quickPrompts = useMemo(() => {
    const prompts: Array<{ label: string; question: string }> = [];
    const cg = contextSnapshot.cryptoAndGlobal;
    const isCryptoFocus = contextSnapshot.activeTab === 'crypto' && Boolean(cg);

    if (isCryptoFocus && cg) {
      const topCrypto = cg.activeSuggestions?.[0];
      if (topCrypto) {
        prompts.push({
          label: `Crypto: perché ${topCrypto.action} ${topCrypto.symbol}?`,
          question: `Spiegami in dettaglio perché il motore Strategia Cripto propone ${topCrypto.action} su ${topCrypto.symbol} (${topCrypto.compositeScore}/100) con profilo ${cg.cryptoRiskProfile || 'BILANCIATO'}, Fear & Greed ${cg.fearGreedValue ?? 'N/D'} e le regole di rischio cripto attive.`,
        });
      } else {
        prompts.push({
          label: 'Crypto: perché nessuna proposta ora?',
          question:
            'Spiegami perché il motore Strategia Cripto al momento non propone nuovi ordini operativi e quali limiti (liquidità EUR+stablecoin, quota Core BTC+ETH, Fear & Greed o blocchi hack) stanno guidando la decisione.',
        });
      }

      if (cg.selectedCryptoAnalysis?.symbol) {
        const sym = cg.selectedCryptoAnalysis.symbol;
        prompts.push({
          label: `Analisi tecnica ${sym} (24/7)`,
          question: `Spiegami gli indicatori tecnici 24/7 calcolati per ${sym} (punteggio ${cg.selectedCryptoAnalysis.technicalScore ?? 'N/D'}, RSI ${cg.selectedCryptoAnalysis.rsi14 ?? 'N/D'}, SMA50/200, volatilità √365 e drawdown).`,
        });
      }

      if ((cg.highImpactAlerts?.length || 0) > 0) {
        prompts.push({
          label: `Allarmi notizie crypto (${cg.highImpactAlerts?.length})`,
          question:
            'Quali notizie o comunicati crypto ad alto impatto hanno generato un allarme e come incidono sulle posizioni e sui blocchi operativi?',
        });
      } else {
        prompts.push({
          label: 'Pesi strategia Cripto & Core BTC/ETH',
          question:
            'Come pesano i 4 pilastri Crypto con il mio profilo attuale e qual è il bilancio attuale tra liquidità (EUR + stablecoin), Core BTC+ETH e altcoin?',
        });
      }

      prompts.push({
        label: 'Confronto Globale Titoli vs Crypto',
        question:
          'Riassumi con i numeri reali il risultato globale separato tra il portafoglio Titoli e il portafoglio Crypto.',
      });

      return prompts.slice(0, 4);
    }

    if (contextSnapshot.activeSuggestions.length > 0) {
      const top = contextSnapshot.activeSuggestions[0];
      prompts.push({
        label: `Perché ${top.action} ${top.ticker}?`,
        question: `Spiegami in dettaglio perché il motore Strategia propone ${top.action} su ${top.ticker} (${top.compositeScore}/100) con profilo ${contextSnapshot.riskProfile}, analizzando i 4 pilastri e le regole di rischio applicate.`,
      });
    } else {
      prompts.push({
        label: 'Perché nessun suggerimento ora?',
        question:
          'Spiegami perché il motore Strategia al momento non propone operazioni operative e quali soglie o riserve stanno guidando questa scelta.',
      });
    }

    if (contextSnapshot.selectedAssetAnalysis?.ticker) {
      const sym = contextSnapshot.selectedAssetAnalysis.ticker;
      prompts.push({
        label: `Punteggio tecnico ${sym}`,
        question: `Come ha calcolato il motore il punteggio tecnico e il posizionamento in strategia di ${sym}?`,
      });
    }

    if (contextSnapshot.activeAlerts.length > 0) {
      prompts.push({
        label: `Spiega allarmi attivi (${contextSnapshot.activeAlerts.length})`,
        question:
          'Quali regole o dati hanno attivato gli allarmi attualmente aperti sul mio portafoglio e cosa significano in ordine di priorità?',
      });
    } else {
      prompts.push({
        label: 'Come pesano i 4 pilastri?',
        question:
          'Come vengono calcolati e pesati i 4 pilastri (Tecnico, Fondamentale, Macro, Notizie) con il mio profilo attuale?',
      });
    }

    prompts.push({
      label: 'Logica backtest senza bias',
      question:
        'Come funziona il motore Backtest storico (commissioni, cambio EUR e filtro SMA senza look-ahead bias)?',
    });

    return prompts.slice(0, 4);
  }, [contextSnapshot]);

  const sendMessage = useCallback(
    async (rawText: string) => {
      const trimmed = rawText.trim();
      if (!trimmed || inFlightRef.current) return;

      inFlightRef.current = true;
      setLoading(true);
      setErrorMsg(null);

      const userEntry: StoredMessage = {
        id: `u-${Date.now()}`,
        role: 'user',
        content: trimmed,
        timestampIso: new Date().toISOString(),
      };

      const nextHistory = [...messagesRef.current, userEntry];
      setMessages(nextHistory);
      setInputValue('');

      try {
        const res = await askAssistantApi({
          messages: nextHistory.map((m) => ({
            role: m.role,
            content: m.content,
          })),
          contextSnapshot,
        });

        const assistantEntry: StoredMessage = {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: res.reply,
          timestampIso: res.answeredAtIso,
        };
        setMessages((prev) => [...prev, assistantEntry]);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Impossibile ottenere una risposta dall’assistente.';
        setErrorMsg(msg);
      } finally {
        inFlightRef.current = false;
        setLoading(false);
      }
    },
    [contextSnapshot]
  );

  useEffect(() => {
    if (isOpen && pendingPrompt && pendingPrompt.trim().length > 0) {
      const promptToSend = pendingPrompt;
      onConsumePendingPrompt();
      void sendMessage(promptToSend);
    }
  }, [isOpen, pendingPrompt, onConsumePendingPrompt, sendMessage]);

  useEffect(() => {
    if (!isOpen) return;
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [isOpen, messages, loading]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (isOpen && !pendingPrompt) {
      const timer = window.setTimeout(() => {
        inputRef.current?.focus();
      }, 150);
      return () => window.clearTimeout(timer);
    }
  }, [isOpen, pendingPrompt]);

  if (!isOpen) return null;

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Clipboard non disponibile
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="assistant-drawer-title"
    >
      {/* Backdrop */}
      <button
        type="button"
        aria-label="Chiudi assistente"
        onClick={onClose}
        className="fixed inset-0 bg-slate-950/45 transition-opacity"
      />

      {/* Drawer Panel */}
      <aside className="relative z-10 w-full sm:max-w-[480px] h-full bg-white border-l border-slate-200 flex flex-col shadow-2xl">
        {/* Drawer Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
              <Bot className="w-4 h-4 text-teal-700" />
            </div>
            <div className="min-w-0">
              <h2
                id="assistant-drawer-title"
                className="text-sm font-semibold text-slate-900 truncate"
              >
                Assistente ai motori
              </h2>
              <p className="text-[11px] text-slate-500 truncate">
                Profilo {contextSnapshot.riskProfile.toLowerCase()} · Risposte solo su richiesta
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setMessages([]);
                  setErrorMsg(null);
                }}
                disabled={loading}
                title="Nuova conversazione"
                aria-label="Cancella conversazione"
                className="inline-flex items-center justify-center w-9 h-9 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Chiudi finestra assistente"
              className="inline-flex items-center justify-center w-9 h-9 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Conversation Area */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-4">
          {messages.length === 0 ? (
            <div className="space-y-4">
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2">
                <p className="text-xs font-semibold text-slate-900">
                  Come funzionano le decisioni dei motori
                </p>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Puoi chiedere perché il sistema propone un acquisto o una riduzione, come è
                  composto il punteggio di un titolo, cosa ha attivato un allarme o come il
                  backtest applica commissioni e medie mobili causali.
                </p>
                <p className="text-[11px] text-slate-500">
                  Nessuna chiamata automatica: consuma token solo quando invii una domanda.
                </p>
              </div>

              <div className="space-y-2">
                <p className="text-[11px] font-medium text-slate-500">
                  Domande rapide sui tuoi dati attuali
                </p>
                <div className="grid grid-cols-1 gap-2">
                  {quickPrompts.map((qp, i) => (
                    <button
                      key={i}
                      type="button"
                      disabled={loading}
                      onClick={() => void sendMessage(qp.question)}
                      className="text-left px-3.5 py-2.5 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 hover:border-slate-300 transition-colors min-h-[40px]"
                    >
                      {qp.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3.5">
              {messages.map((msg) => {
                const isUser = msg.role === 'user';
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[92%] rounded-xl px-3.5 py-2.5 ${
                        isUser
                          ? 'bg-slate-900 text-white text-[13px] leading-relaxed'
                          : 'bg-slate-50 border border-slate-200 text-slate-800'
                      }`}
                    >
                      {isUser ? (
                        <p className="whitespace-pre-wrap">{msg.content}</p>
                      ) : (
                        <FormattedAssistantReply content={msg.content} />
                      )}
                    </div>

                    {!isUser && (
                      <button
                        type="button"
                        onClick={() => void handleCopy(msg.id, msg.content)}
                        className="mt-1 inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-700 px-1 py-0.5"
                      >
                        {copiedId === msg.id ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-700" />
                            <span className="text-emerald-700">Copiato</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Copia spiegazione</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                );
              })}

              {loading && (
                <div className="flex items-start">
                  <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 space-y-2 w-4/5">
                    <div className="h-2.5 w-3/4 bg-slate-200 rounded animate-pulse" />
                    <div className="h-2.5 w-full bg-slate-200 rounded animate-pulse" />
                    <div className="h-2.5 w-2/3 bg-slate-200 rounded animate-pulse" />
                  </div>
                </div>
              )}

              {errorMsg && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 flex items-start gap-2.5 text-xs text-amber-900">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <p className="leading-relaxed">{errorMsg}</p>
                </div>
              )}

              {!loading && messages.length > 0 && (
                <div className="pt-2 space-y-1.5">
                  <p className="text-[11px] text-slate-400">Approfondimenti rapidi</p>
                  <div className="flex flex-wrap gap-1.5">
                    {quickPrompts.slice(0, 2).map((qp, idx) => (
                      <button
                        key={idx}
                        type="button"
                        disabled={loading}
                        onClick={() => void sendMessage(qp.question)}
                        className="px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
                      >
                        {qp.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

        {/* Input Footer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage(inputValue);
          }}
          className="p-3.5 sm:p-4 border-t border-slate-200 bg-white space-y-2 shrink-0"
        >
          <div className="flex items-end gap-2">
            <textarea
              ref={inputRef}
              rows={2}
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void sendMessage(inputValue);
                }
              }}
              placeholder="Chiedi perché un motore ha scelto un titolo, una crypto, un peso o un allarme..."
              className="flex-1 min-w-0 px-3 py-2 text-base sm:text-sm bg-white border border-slate-300 rounded-lg resize-none focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
            <button
              type="submit"
              disabled={loading || inputValue.trim().length === 0}
              aria-label="Invia domanda"
              className="inline-flex items-center justify-center w-10 h-10 text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
          <p className="text-[11px] text-slate-400">
            Spiegazioni educative basate sui dati in cache e sulle regole dei motori (non consulenza).
          </p>
        </form>
      </aside>
    </div>
  );
};
