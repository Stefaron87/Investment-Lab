import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BookmarkCheck,
  Bot,
  CheckCircle2,
  Compass,
  History,
  Info,
  LineChart as LineChartIcon,
  RotateCcw,
  Search,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  formatDateTimeIt,
  formatEur,
  formatNumber,
  formatPct,
  normalizeSymbolKey,
} from '../lib/portfolioEngine';
import {
  ASSET_TYPE_SHORT,
  MACRO_REGIME_LABELS,
  MacroContext,
  MarketQuote,
  PortfolioSettings,
  PortfolioSummary,
  STRATEGY_ACTION_LABELS,
  STRATEGY_RISK_PROFILE_LABELS,
  StrategyActionType,
  StrategyCandidateScore,
  StrategyChangeSummary,
  StrategyConfidence,
  StrategyMetaRecord,
  StrategyRiskProfile,
  StrategySuggestionDraft,
  StrategySuggestionRecord,
} from '../types/portfolio';

interface StrategyViewProps {
  settings: PortfolioSettings;
  summary: PortfolioSummary;
  macroContext: MacroContext | null;
  marketQuotes: MarketQuote[];
  riskProfile: StrategyRiskProfile;
  strategyMeta: StrategyMetaRecord | null;
  sessionDiff: StrategyChangeSummary;
  candidates: StrategyCandidateScore[];
  activeDrafts: StrategySuggestionDraft[];
  decisionHistory: StrategySuggestionRecord[];
  onChangeRiskProfile: (profile: StrategyRiskProfile) => Promise<void>;
  onSaveCheckpoint: () => Promise<void>;
  onApplySuggestion: (draft: StrategySuggestionDraft) => void;
  onIgnoreSuggestion: (draft: StrategySuggestionDraft, note: string) => Promise<void>;
  onRestoreSuggestion: (record: StrategySuggestionRecord) => Promise<void>;
  onAnalyzeTicker: (ticker: string) => void;
  onNavigateTab: (tab: 'catalog' | 'settings' | 'macro') => void;
  onOpenCryptoStrategy?: () => void;
  onAskAssistant?: (prompt?: string) => void;
}

type ActionFilter = 'ALL' | 'BUY_SIDE' | 'SELL_SIDE';

function actionIcon(action: StrategyActionType) {
  if (action === 'BUY' || action === 'INCREASE') {
    return <ArrowUpRight className="w-4 h-4 text-teal-700 shrink-0" />;
  }
  return <ArrowDownRight className="w-4 h-4 text-red-700 shrink-0" />;
}

function confidenceColor(conf: StrategyConfidence): string {
  if (conf === 'ALTA') return 'text-emerald-700';
  if (conf === 'MEDIA') return 'text-amber-700';
  return 'text-red-700';
}

function scoreColor(score: number): string {
  if (score >= 68) return 'text-emerald-700';
  if (score >= 52) return 'text-slate-900';
  if (score >= 40) return 'text-amber-700';
  return 'text-red-700';
}

function barColor(score: number): string {
  if (score >= 65) return 'bg-teal-600';
  if (score >= 45) return 'bg-slate-500';
  return 'bg-amber-600';
}

export const StrategyView: React.FC<StrategyViewProps> = ({
  settings,
  summary,
  macroContext,
  marketQuotes,
  riskProfile,
  strategyMeta,
  sessionDiff,
  candidates,
  activeDrafts,
  decisionHistory,
  onChangeRiskProfile,
  onSaveCheckpoint,
  onApplySuggestion,
  onIgnoreSuggestion,
  onRestoreSuggestion,
  onAnalyzeTicker,
  onNavigateTab,
  onOpenCryptoStrategy,
  onAskAssistant,
}) => {
  const [actionFilter, setActionFilter] = useState<ActionFilter>('ALL');
  const [ignoringKey, setIgnoringKey] = useState<string | null>(null);
  const [ignoreNote, setIgnoreNote] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingCheckpoint, setSavingCheckpoint] = useState(false);
  const [radarSearch, setRadarSearch] = useState('');
  const [showExcluded, setShowExcluded] = useState(false);
  const [historyFilter, setHistoryFilter] = useState<'ALL' | 'APPLIED' | 'IGNORED'>('ALL');
  const [actionError, setActionError] = useState<string | null>(null);

  const quoteMap = useMemo(() => {
    const map = new Map<string, MarketQuote>();
    for (const q of marketQuotes) {
      map.set(normalizeSymbolKey(q.symbolKey), q);
    }
    return map;
  }, [marketQuotes]);

  const totalVal = Math.max(summary.totalPortfolioValueEur, settings.initialCapital, 1);
  const minReserveEur = totalVal * (settings.minCashPct / 100);
  const investableCashEur = Math.max(0, summary.cashEur - minReserveEur);

  const filteredDrafts = useMemo(() => {
    if (actionFilter === 'BUY_SIDE') {
      return activeDrafts.filter((d) => d.action === 'BUY' || d.action === 'INCREASE');
    }
    if (actionFilter === 'SELL_SIDE') {
      return activeDrafts.filter((d) => d.action === 'SELL' || d.action === 'REDUCE');
    }
    return activeDrafts;
  }, [activeDrafts, actionFilter]);

  const completedHistory = useMemo(
    () =>
      decisionHistory.filter((r) => {
        if (r.status === 'PENDING') return false;
        if (historyFilter !== 'ALL' && r.status !== historyFilter) return false;
        return true;
      }),
    [decisionHistory, historyFilter]
  );

  const filteredCandidates = useMemo(() => {
    const q = radarSearch.trim().toLowerCase();
    return candidates.filter((c) => {
      if (!showExcluded && c.excludedReason) return false;
      if (!q) return true;
      return (
        c.ticker.toLowerCase().includes(q) ||
        c.productName.toLowerCase().includes(q) ||
        c.sector.toLowerCase().includes(q) ||
        c.isin.toLowerCase().includes(q)
      );
    });
  }, [candidates, radarSearch, showExcluded]);

  const handleSelectProfile = async (next: StrategyRiskProfile) => {
    if (next === riskProfile || savingProfile) return;
    setActionError(null);
    setSavingProfile(true);
    try {
      await onChangeRiskProfile(next);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Errore cambio profilo di rischio.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleManualCheckpoint = async () => {
    setActionError(null);
    setSavingCheckpoint(true);
    try {
      await onSaveCheckpoint();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Errore salvataggio checkpoint.');
    } finally {
      setSavingCheckpoint(false);
    }
  };

  const handleConfirmIgnore = async (draft: StrategySuggestionDraft) => {
    setActionError(null);
    setBusyKey(draft.suggestionKey);
    try {
      await onIgnoreSuggestion(draft, ignoreNote);
      setIgnoringKey(null);
      setIgnoreNote('');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Errore salvataggio decisione.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleRestore = async (record: StrategySuggestionRecord) => {
    setActionError(null);
    setBusyKey(record.id);
    try {
      await onRestoreSuggestion(record);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Errore ripristino suggerimento.');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header operativo, profilo rischio & stato regole */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Compass className="w-4 h-4 text-indigo-700 shrink-0" />
              <h2 className="text-base font-semibold text-slate-900">
                Titoli · Motore di strategia multi-fattore
              </h2>
              <span className="text-[11px] font-medium text-indigo-800 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-md">
                Solo Portafoglio Titoli (separata da Crypto)
              </span>
            </div>
            <p className="text-xs text-slate-600 max-w-2xl">
              Combina analisi tecnica, fondamentali e costi (TER), contesto macro/geopolitico e
              notizie recenti. Esclude derivati, CFD, opzioni, prodotti a leva e titoli segnati come
              non disponibili su Fineco. Propone anche riduzioni e vendite totali su stop-loss,
              sforamento limiti o deterioramento del segnale.
            </p>
            {onOpenCryptoStrategy && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={onOpenCryptoStrategy}
                  className="text-xs font-medium text-amber-700 hover:text-amber-800 hover:underline"
                >
                  Passa alla scheda separata Crypto · Strategia &rarr;
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
            <div
              role="group"
              aria-label="Profilo di rischio strategia"
              className="inline-flex p-1 bg-slate-100 rounded-lg"
            >
              {(['PRUDENTE', 'BILANCIATO', 'DINAMICO'] as StrategyRiskProfile[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  disabled={savingProfile}
                  onClick={() => handleSelectProfile(p)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    riskProfile === p
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {STRATEGY_RISK_PROFILE_LABELS[p]}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleManualCheckpoint}
              disabled={savingCheckpoint}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-60 transition-colors whitespace-nowrap min-h-[38px]"
            >
              <BookmarkCheck className="w-3.5 h-3.5" />
              <span>{savingCheckpoint ? 'Salvo...' : 'Aggiorna checkpoint'}</span>
            </button>

            {onAskAssistant && (
              <button
                type="button"
                onClick={() =>
                  onAskAssistant(
                    `Spiegami la logica generale delle scelte del motore Strategia con il profilo ${riskProfile}: come pesano i 4 pilastri, quali limiti di rischio stanno bloccando o favorendo i titoli e perché emergono le proposte attuali.`
                  )
                }
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-teal-800 bg-teal-50/70 border border-teal-200 rounded-lg hover:bg-teal-50 transition-colors whitespace-nowrap min-h-[38px]"
              >
                <Bot className="w-3.5 h-3.5 text-teal-700" />
                <span>Spiega scelte</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-100 text-xs">
          <div>
            <span className="text-slate-500 block">Liquidità investibile netta</span>
            <span className="font-mono tabular-nums font-semibold text-slate-900">
              {formatEur(investableCashEur)}
            </span>
            <span className="text-[11px] text-slate-500 block">
              Riserva min. {settings.minCashPct}% ({formatEur(minReserveEur)})
            </span>
          </div>

          <div>
            <span className="text-slate-500 block">Limiti concentrazione</span>
            <span className="font-mono tabular-nums font-semibold text-slate-900">
              Azione {settings.maxSingleStockPct}% · ETF {settings.maxBroadEtfPct}%
            </span>
            <span className="text-[11px] text-slate-500 block">
              Max settore {settings.maxSectorPct}% · Stop -{settings.defaultStopLossPct}%
            </span>
          </div>

          <div>
            <span className="text-slate-500 block">Diversificazione attuale</span>
            <span className="font-mono tabular-nums font-semibold text-slate-900">
              {summary.openPositions.length} / {settings.minPositions} posizioni
            </span>
            <span className="text-[11px] text-slate-500 block">
              {summary.openPositions.length < settings.minPositions
                ? 'Priorità a nuovi ingressi diversificati'
                : 'Obiettivo minimo posizioni raggiunto'}
            </span>
          </div>

          <div>
            <span className="text-slate-500 block">Quadro macro di riferimento</span>
            <span className="font-semibold text-slate-900 truncate block">
              {macroContext
                ? MACRO_REGIME_LABELS[macroContext.regimeLabel]
                : 'Non ancora sincronizzato'}
            </span>
            <button
              type="button"
              onClick={() => onNavigateTab('macro')}
              className="text-[11px] text-teal-700 hover:underline"
            >
              Vedi Macro &amp; Allarmi
            </button>
          </div>
        </div>

        {actionError && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
            {actionError}
          </div>
        )}
      </section>

      {/* Cosa è cambiato dall'ultima apertura */}
      <section
        aria-label="Cambiamenti dall'ultima apertura"
        className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Info className="w-4 h-4 text-teal-700 shrink-0" />
            <h3 className="text-sm font-semibold text-slate-900">
              Cosa è cambiato dall’ultima apertura
            </h3>
          </div>
          <span className="text-xs text-slate-500 font-mono tabular-nums">
            {sessionDiff.hasBaseline && sessionDiff.previousSnapshotIso
              ? `Confronto vs checkpoint del ${formatDateTimeIt(sessionDiff.previousSnapshotIso)}`
              : strategyMeta?.snapshotAtIso
                ? `Checkpoint iniziale: ${formatDateTimeIt(strategyMeta.snapshotAtIso)}`
                : 'Inizializzazione checkpoint in corso'}
          </span>
        </div>

        <ul className="space-y-1.5 text-xs text-slate-700">
          {sessionDiff.bullets.map((bullet, i) => (
            <li key={i} className="flex items-start gap-2">
              <span className="text-teal-700 font-mono font-bold mt-0.5">&bull;</span>
              <span>{bullet}</span>
            </li>
          ))}
        </ul>
      </section>

      {/* Suggerimenti operativi attivi */}
      <section aria-label="Suggerimenti operativi" className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Suggerimenti operativi attivi ({activeDrafts.length})
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Premi &ldquo;Applica al portafoglio&rdquo; per precompilare l&rsquo;operazione (prezzo
              e quantità restano modificabili) o &ldquo;Ignora&rdquo; per tracciare la scelta.
            </p>
          </div>

          <div className="inline-flex p-1 bg-white border border-slate-200 rounded-lg self-start sm:self-auto">
            {(
              [
                { id: 'ALL', label: 'Tutti' },
                { id: 'BUY_SIDE', label: 'Acquisti / Incrementi' },
                { id: 'SELL_SIDE', label: 'Riduzioni / Vendite' },
              ] as { id: ActionFilter; label: string }[]
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setActionFilter(f.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  actionFilter === f.id
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {filteredDrafts.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-6 text-center space-y-2">
            <ShieldCheck className="w-6 h-6 text-teal-700 mx-auto" />
            <p className="text-sm font-medium text-slate-900">
              Nessun suggerimento operativo pendente in questa vista
            </p>
            <p className="text-xs text-slate-500 max-w-lg mx-auto">
              Tutte le posizioni rispettano le regole di rischio oppure la liquidità residua sopra
              la riserva minima ({settings.minCashPct}%) o i segnali disponibili non giustificano
              nuove operazioni in questo momento. Controlla comunque il radar punteggi in basso.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {filteredDrafts.map((draft) => {
              const isSellSide = draft.action === 'SELL' || draft.action === 'REDUCE';
              const isIgnoring = ignoringKey === draft.suggestionKey;
              const isBusy = busyKey === draft.suggestionKey;

              return (
                <article
                  key={draft.suggestionKey}
                  className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    {/* Top row */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span
                            className={`inline-flex items-center gap-1 font-semibold ${
                              isSellSide ? 'text-red-700' : 'text-teal-700'
                            }`}
                          >
                            {actionIcon(draft.action)}
                            <span>{STRATEGY_ACTION_LABELS[draft.action]}</span>
                          </span>
                          <span className="text-slate-300">|</span>
                          <span className="font-mono font-semibold text-slate-900">
                            {draft.ticker}
                          </span>
                          <span className="text-slate-500">
                            {ASSET_TYPE_SHORT[draft.assetType]}
                          </span>
                          {draft.isin && (
                            <span className="font-mono text-[11px] text-slate-400">
                              {draft.isin}
                            </span>
                          )}
                        </div>
                        <h4 className="text-sm font-semibold text-slate-900 leading-snug">
                          {draft.productName}
                        </h4>
                      </div>

                      <div className="text-right shrink-0">
                        <span
                          className={`text-lg font-mono tabular-nums font-bold ${scoreColor(
                            draft.compositeScore
                          )}`}
                        >
                          {draft.compositeScore}
                        </span>
                        <span className="text-xs font-mono text-slate-400">/100</span>
                        <p className={`text-[11px] font-medium ${confidenceColor(draft.confidence)}`}>
                          Conf. {draft.confidence.toLowerCase()}
                        </p>
                      </div>
                    </div>

                    {/* 4-Pillar breakdown */}
                    <div className="grid grid-cols-4 gap-2 pt-1">
                      {(
                        [
                          { label: 'Tecnico', value: draft.pillars.technical },
                          { label: 'Fond./Costi', value: draft.pillars.fundamental },
                          { label: 'Macro', value: draft.pillars.macro },
                          { label: 'Notizie', value: draft.pillars.news },
                        ] as const
                      ).map((p) => (
                        <div key={p.label} className="space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-slate-500">{p.label}</span>
                            <span className="font-mono tabular-nums font-medium text-slate-800">
                              {p.value}
                            </span>
                          </div>
                          <div className="h-1.5 w-full bg-slate-100 rounded-sm overflow-hidden">
                            <div
                              className={`h-full ${barColor(p.value)}`}
                              style={{ width: `${p.value}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Execution specs */}
                    <div className="grid grid-cols-3 gap-2 bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs">
                      <div>
                        <span className="text-slate-500 block">Quantità stimata</span>
                        <span className="font-mono tabular-nums font-semibold text-slate-900">
                          {formatNumber(draft.suggestedQuantity, 4)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">
                          Prezzo ({draft.currency})
                        </span>
                        <span className="font-mono tabular-nums font-semibold text-slate-900">
                          {formatNumber(draft.suggestedPrice, 2)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Controvalore stim.</span>
                        <span className="font-mono tabular-nums font-semibold text-slate-900">
                          {formatEur(draft.suggestedAmountEur)}
                        </span>
                      </div>
                    </div>

                    {/* Rationale & Risk */}
                    <div className="space-y-1.5 text-xs">
                      <p className="text-slate-700 leading-relaxed">{draft.rationale}</p>
                      <p className="text-[11px] text-slate-500 flex items-start gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5 text-teal-700 shrink-0 mt-0.5" />
                        <span>
                          {draft.riskNote} · Comm. stimata{' '}
                          <span className="font-mono">{formatEur(draft.estimatedCommissionEur)}</span>
                        </span>
                      </p>
                      {draft.finecoAvailable === 'TO_VERIFY' && (
                        <p className="text-[11px] text-amber-800 flex items-center gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          <span>
                            Disponibilità Fineco ancora &ldquo;Da verificare&rdquo;: confermala nel{' '}
                            <button
                              type="button"
                              onClick={() => onNavigateTab('catalog')}
                              className="underline font-medium"
                            >
                              Catalogo
                            </button>{' '}
                            prima dell&rsquo;eventuale operatività futura.
                          </span>
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="pt-3 border-t border-slate-100 space-y-2.5">
                    {isIgnoring ? (
                      <div className="space-y-2">
                        <input
                          type="text"
                          maxLength={300}
                          value={ignoreNote}
                          onChange={(e) => setIgnoreNote(e.target.value)}
                          placeholder="Motivo facoltativo (es. aspetto trimestrale, prezzo troppo alto)"
                          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                        />
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setIgnoringKey(null);
                              setIgnoreNote('');
                            }}
                            className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
                          >
                            Annulla
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleConfirmIgnore(draft)}
                            className="px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60"
                          >
                            {isBusy ? 'Salvataggio...' : 'Conferma Ignora'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => onAnalyzeTicker(draft.ticker)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                          >
                            <LineChartIcon className="w-3.5 h-3.5" />
                            <span>Analisi</span>
                          </button>

                          {onAskAssistant && (
                            <button
                              type="button"
                              onClick={() =>
                                onAskAssistant(
                                  `Spiegami perché il motore Strategia propone ${STRATEGY_ACTION_LABELS[draft.action]} su ${draft.ticker} (${draft.compositeScore}/100, confidenza ${draft.confidence.toLowerCase()}) per ${draft.suggestedQuantity} quote (~${formatEur(draft.suggestedAmountEur)}), scomponendo i punteggi Tecnico ${draft.pillars.technical}, Fondamentale ${draft.pillars.fundamental}, Macro ${draft.pillars.macro} e Notizie ${draft.pillars.news}.`
                                )
                              }
                              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800"
                            >
                              <Bot className="w-3.5 h-3.5" />
                              <span>Spiega perché</span>
                            </button>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setIgnoringKey(draft.suggestionKey);
                              setIgnoreNote('');
                            }}
                            className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 min-h-[38px]"
                          >
                            Ignora
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => onApplySuggestion(draft)}
                            className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 min-h-[38px]"
                          >
                            Applica al portafoglio
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Storico decisioni (Applicati vs Ignorati) e confronto ex-post */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-teal-700 shrink-0" />
              <h3 className="text-sm font-semibold text-slate-900">
                Storico suggerimenti (Applicati &amp; Ignorati)
              </h3>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Confronta l&rsquo;esito di mercato rispetto al prezzo al momento del segnale per il
              bilancio semestrale.
            </p>
          </div>

          <div className="inline-flex p-1 bg-slate-100 rounded-lg self-start sm:self-auto">
            {(
              [
                { id: 'ALL', label: 'Tutti' },
                { id: 'APPLIED', label: 'Applicati' },
                { id: 'IGNORED', label: 'Ignorati' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setHistoryFilter(tab.id)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                  historyFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {completedHistory.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 text-center border border-dashed border-slate-200 rounded-lg">
            Nessun suggerimento ancora applicato o ignorato. Le tue decisioni verranno archiviate qui.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-medium">
                  <th className="py-2.5 pr-3 whitespace-nowrap">Data decisione</th>
                  <th className="py-2.5 pr-3">Titolo</th>
                  <th className="py-2.5 pr-3">Azione</th>
                  <th className="py-2.5 pr-3 whitespace-nowrap">Esito scelta</th>
                  <th className="py-2.5 pr-3 text-right whitespace-nowrap">Quantità</th>
                  <th className="py-2.5 pr-3 text-right whitespace-nowrap">Prezzo segnale</th>
                  <th className="py-2.5 pr-3 text-right whitespace-nowrap">Totale op.</th>
                  <th className="py-2.5 pr-3 text-right whitespace-nowrap">Prezzo attuale</th>
                  <th className="py-2.5 pr-3 text-right whitespace-nowrap">Var. titolo dal segnale</th>
                  <th className="py-2.5 text-right">Azioni</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {completedHistory.map((rec) => {
                  const sym = normalizeSymbolKey(rec.ticker);
                  const liveQuote = quoteMap.get(sym);
                  const livePrice = liveQuote?.price || 0;
                  const deltaPct =
                    rec.suggestedPrice > 0 && livePrice > 0
                      ? ((livePrice - rec.suggestedPrice) / rec.suggestedPrice) * 100
                      : null;
                  const totalNative = rec.suggestedQuantity * rec.suggestedPrice;
                  const totalAmountEur =
                    rec.suggestedAmountEur > 0
                      ? rec.suggestedAmountEur
                      : totalNative * (rec.suggestedFxRateToEur || 1);

                  return (
                    <tr key={rec.id} className="align-top">
                      <td className="py-3 pr-3 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {rec.decidedAtIso ? formatDateTimeIt(rec.decidedAtIso) : '—'}
                      </td>
                      <td className="py-3 pr-3">
                        <p className="font-mono font-semibold text-slate-900">{rec.ticker}</p>
                        <p className="text-[11px] text-slate-500 line-clamp-1 max-w-[200px]">
                          {rec.productName}
                        </p>
                        {rec.decisionNote && (
                          <p className="text-[11px] text-slate-600 mt-0.5 italic">
                            Nota: {rec.decisionNote}
                          </p>
                        )}
                      </td>
                      <td className="py-3 pr-3 whitespace-nowrap">
                        <span
                          className={
                            rec.action === 'BUY' || rec.action === 'INCREASE'
                              ? 'text-teal-700 font-medium'
                              : 'text-red-700 font-medium'
                          }
                        >
                          {STRATEGY_ACTION_LABELS[rec.action]}
                        </span>
                      </td>
                      <td className="py-3 pr-3 whitespace-nowrap">
                        {rec.status === 'APPLIED' ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Applicato</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-slate-600 font-medium">
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Ignorato</span>
                          </span>
                        )}
                      </td>
                      <td className="py-3 pr-3 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                        {formatNumber(rec.suggestedQuantity, 4)}
                      </td>
                      <td className="py-3 pr-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {formatNumber(rec.suggestedPrice, 2)} {rec.currency}
                      </td>
                      <td className="py-3 pr-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <span className="font-semibold text-slate-900 block">
                          {formatEur(totalAmountEur)}
                        </span>
                        {rec.currency !== 'EUR' && totalNative > 0 && (
                          <span className="text-[11px] text-slate-500 block">
                            {formatNumber(totalNative, 2)} {rec.currency}
                          </span>
                        )}
                      </td>
                      <td className="py-3 pr-3 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                        {livePrice > 0 ? `${formatNumber(livePrice, 2)} ${rec.currency}` : '—'}
                      </td>
                      <td
                        className={`py-3 pr-3 text-right font-mono tabular-nums font-medium whitespace-nowrap ${
                          deltaPct === null
                            ? 'text-slate-400'
                            : deltaPct >= 0
                              ? 'text-emerald-700'
                              : 'text-red-700'
                        }`}
                      >
                        {deltaPct !== null ? formatPct(deltaPct) : '—'}
                      </td>
                      <td className="py-3 text-right whitespace-nowrap">
                        {rec.status === 'IGNORED' && (
                          <button
                            type="button"
                            disabled={busyKey === rec.id}
                            onClick={() => handleRestore(rec)}
                            className="inline-flex items-center gap-1 text-xs text-teal-700 hover:underline disabled:opacity-50"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Ripristina</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Radar punteggi universo investibile */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Radar punteggi universo di investimento ({filteredCandidates.length})
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Valutazione trasparente su tutti i prodotti attivi in catalogo (profilo{' '}
              {STRATEGY_RISK_PROFILE_LABELS[riskProfile]})
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={showExcluded}
                onChange={(e) => setShowExcluded(e.target.checked)}
                className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
              />
              <span>Mostra esclusi</span>
            </label>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={radarSearch}
                onChange={(e) => setRadarSearch(e.target.value)}
                placeholder="Cerca ticker, nome, settore..."
                className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600 w-52"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 font-medium">
                <th className="py-2.5 pr-3">Strumento</th>
                <th className="py-2.5 pr-3">Tipo / Fineco</th>
                <th className="py-2.5 pr-3 text-right">Score</th>
                <th className="py-2.5 pr-3 text-right">Tecn.</th>
                <th className="py-2.5 pr-3 text-right">Fond.</th>
                <th className="py-2.5 pr-3 text-right">Macro</th>
                <th className="py-2.5 pr-3 text-right">News</th>
                <th className="py-2.5 pr-3 text-right">Peso</th>
                <th className="py-2.5 text-right">Dettagli</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredCandidates.slice(0, 35).map((c) => (
                <tr key={c.symbolKey} className={c.excludedReason ? 'opacity-60' : ''}>
                  <td className="py-2.5 pr-3">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono font-semibold text-slate-900">{c.ticker}</span>
                      {c.inPortfolio && (
                        <span className="text-[10px] font-medium text-teal-700">In portaf.</span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-600 line-clamp-1 max-w-[240px]">
                      {c.productName}
                    </p>
                    {c.excludedReason && (
                      <p className="text-[11px] text-red-700">{c.excludedReason}</p>
                    )}
                  </td>
                  <td className="py-2.5 pr-3 whitespace-nowrap text-slate-600">
                    <span className="block">{ASSET_TYPE_SHORT[c.assetType]}</span>
                    <span className="text-[11px] text-slate-400">
                      Fineco:{' '}
                      {c.finecoAvailable === 'YES'
                        ? 'Sì'
                        : c.finecoAvailable === 'NO'
                          ? 'No'
                          : 'Da verif.'}
                    </span>
                  </td>
                  <td
                    className={`py-2.5 pr-3 text-right font-mono tabular-nums font-bold ${scoreColor(
                      c.compositeScore
                    )}`}
                  >
                    {c.compositeScore}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-slate-700">
                    {c.pillars.technical}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-slate-700">
                    {c.pillars.fundamental}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-slate-700">
                    {c.pillars.macro}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-slate-700">
                    {c.pillars.news}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-slate-700">
                    {c.portfolioWeightPct > 0 ? `${formatNumber(c.portfolioWeightPct, 1)}%` : '—'}
                  </td>
                  <td className="py-2.5 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onAnalyzeTicker(c.ticker)}
                      className="text-xs font-medium text-teal-700 hover:underline"
                    >
                      Analizza
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
