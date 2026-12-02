import React, { useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  Bot,
  CheckCircle2,
  ExternalLink,
  Globe2,
  Info,
  Layers,
  Newspaper,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import {
  formatDateIt,
  formatDateTimeIt,
  formatEur,
  formatNumber,
  formatPct,
} from '../lib/portfolioEngine';
import { acknowledgePortfolioAlert } from '../services/firestoreMacroAlerts';
import { refreshMacroContextOnly } from '../services/marketRefreshService';
import {
  ALERT_CATEGORY_LABELS,
  AlertSeverity,
  CatalogProduct,
  GeopoliticalRiskLevel,
  MACRO_REGIME_LABELS,
  MacroContext,
  MarketNewsItem,
  PortfolioAlertRecord,
  PortfolioExposureSummary,
  PortfolioNewsLink,
  PortfolioSettings,
  PortfolioSummary,
} from '../types/portfolio';

interface MacroAlertsViewProps {
  userId: string;
  settings: PortfolioSettings;
  summary: PortfolioSummary;
  catalog: CatalogProduct[];
  macroContext: MacroContext | null;
  alerts: PortfolioAlertRecord[];
  exposures: PortfolioExposureSummary;
  news: MarketNewsItem[];
  newsLinksById: Record<string, PortfolioNewsLink>;
  onAnalyzeTicker: (ticker: string) => void;
  onOpenNews: () => void;
  onAskAssistant?: (prompt?: string) => void;
}

type AlertFilter = 'ALL_ACTIVE' | 'UNREAD' | 'CRITICAL' | 'RESOLVED';

function SeverityBadge({ severity }: { severity: AlertSeverity }) {
  if (severity === 'CRITICO') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-700">
        <AlertOctagon className="w-3.5 h-3.5 shrink-0" />
        <span>Critico</span>
      </span>
    );
  }
  if (severity === 'ATTENZIONE') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        <span>Attenzione</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600">
      <Info className="w-3.5 h-3.5 shrink-0" />
      <span>Informativo</span>
    </span>
  );
}

function GeopoliticalIndicator({ risk }: { risk: GeopoliticalRiskLevel }) {
  if (risk === 'ELEVATO') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700">
        <AlertOctagon className="w-3.5 h-3.5 shrink-0" />
        <span>Rischio geopolitico elevato</span>
      </span>
    );
  }
  if (risk === 'MODERATO') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        <span>Rischio geopolitico moderato</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
      <span>Rischio geopolitico contenuto</span>
    </span>
  );
}

export const MacroAlertsView: React.FC<MacroAlertsViewProps> = ({
  userId,
  settings,
  summary,
  catalog,
  macroContext,
  alerts,
  exposures,
  news,
  newsLinksById,
  onAnalyzeTicker,
  onOpenNews,
  onAskAssistant,
}) => {
  const [alertFilter, setAlertFilter] = useState<AlertFilter>('ALL_ACTIVE');
  const [acknowledgingId, setAcknowledgingId] = useState<string | null>(null);
  const [syncingMacro, setSyncingMacro] = useState(false);
  const [macroSyncError, setMacroSyncError] = useState<string | null>(null);
  const [macroSyncWarning, setMacroSyncWarning] = useState<string | null>(null);

  const alertCounts = useMemo(() => {
    let active = 0;
    let unread = 0;
    let critical = 0;
    let resolved = 0;
    for (const a of alerts) {
      if (a.active) {
        active += 1;
        if (!a.acknowledged) unread += 1;
        if (a.severity === 'CRITICO') critical += 1;
      } else {
        resolved += 1;
      }
    }
    return { active, unread, critical, resolved };
  }, [alerts]);

  const filteredAlerts = useMemo(() => {
    return alerts.filter((a) => {
      if (alertFilter === 'ALL_ACTIVE') return a.active;
      if (alertFilter === 'UNREAD') return a.active && !a.acknowledged;
      if (alertFilter === 'CRITICAL') return a.active && a.severity === 'CRITICO';
      return !a.active;
    });
  }, [alerts, alertFilter]);

  const linkedNewsList = useMemo(() => {
    return news
      .filter((n) => Boolean(newsLinksById[n.id]))
      .map((n) => ({
        item: n,
        link: newsLinksById[n.id],
      }))
      .sort(
        (a, b) =>
          b.link.relevanceScore - a.link.relevanceScore ||
          b.item.publishedDate.localeCompare(a.item.publishedDate)
      )
      .slice(0, 8);
  }, [news, newsLinksById]);

  const handleToggleAcknowledge = async (alert: PortfolioAlertRecord) => {
    if (acknowledgingId) return;
    setAcknowledgingId(alert.id);
    try {
      await acknowledgePortfolioAlert(userId, alert.id, !alert.acknowledged);
    } finally {
      setAcknowledgingId(null);
    }
  };

  const handleManualMacroSync = async () => {
    if (syncingMacro) return;
    setSyncingMacro(true);
    setMacroSyncError(null);
    setMacroSyncWarning(null);
    try {
      const res = await refreshMacroContextOnly({
        userId,
        openPositions: summary.openPositions,
        catalog,
      });
      if (res.warning) {
        setMacroSyncWarning(res.warning);
      }
    } catch (err) {
      setMacroSyncError(
        err instanceof Error
          ? err.message
          : 'Errore durante l’aggiornamento del quadro macroeconomico.'
      );
    } finally {
      setSyncingMacro(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Sezione 1: Centro Allarmi Persistenti */}
      <section
        aria-label="Centro allarmi di portafoglio"
        className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-slate-900 shrink-0" />
              <h2 className="text-sm font-semibold text-slate-900">
                Allarmi di portafoglio, stop loss e rischi emersi
              </h2>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Verifica automatica ad ogni apertura dell’app senza controlli in background. Ogni
              allarme registra data e ora della prima rilevazione e rimane visibile fino alla
              risoluzione o presa visione manuale.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3 shrink-0 text-right">
            <div className="border border-slate-200 rounded-lg px-3 py-2">
              <p className="text-[11px] text-slate-500">Critici</p>
              <p
                className={`text-base font-semibold font-mono tabular-nums ${
                  alertCounts.critical > 0 ? 'text-red-700' : 'text-slate-900'
                }`}
              >
                {alertCounts.critical}
              </p>
            </div>
            <div className="border border-slate-200 rounded-lg px-3 py-2">
              <p className="text-[11px] text-slate-500">Da leggere</p>
              <p
                className={`text-base font-semibold font-mono tabular-nums ${
                  alertCounts.unread > 0 ? 'text-amber-700' : 'text-slate-900'
                }`}
              >
                {alertCounts.unread}
              </p>
            </div>
            <div className="border border-slate-200 rounded-lg px-3 py-2">
              <p className="text-[11px] text-slate-500">Risolti</p>
              <p className="text-base font-semibold font-mono tabular-nums text-slate-700">
                {alertCounts.resolved}
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
          {(
            [
              { id: 'ALL_ACTIVE', label: `Tutti attivi (${alertCounts.active})` },
              { id: 'UNREAD', label: `Non letti (${alertCounts.unread})` },
              { id: 'CRITICAL', label: `Solo critici (${alertCounts.critical})` },
              { id: 'RESOLVED', label: `Storico risolti (${alertCounts.resolved})` },
            ] as const
          ).map((f) => {
            const active = alertFilter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setAlertFilter(f.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                  active
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>

        {filteredAlerts.length === 0 ? (
          <div className="border border-dashed border-slate-200 rounded-lg p-6 text-center space-y-1.5">
            <div className="flex justify-center">
              <CheckCircle2 className="w-5 h-5 text-emerald-700" />
            </div>
            <p className="text-sm font-medium text-slate-900">
              {alertFilter === 'RESOLVED'
                ? 'Nessun allarme risolto nello storico'
                : 'Nessun allarme attivo per questo filtro'}
            </p>
            <p className="text-xs text-slate-500">
              {summary.openPositions.length === 0
                ? 'Registra la prima operazione virtuale o aggiorna notizie e macro per attivare il monitoraggio continuo sulle posizioni.'
                : 'Tutte le soglie di stop loss, regole di rischio e impatti ad alta priorità risultano sotto controllo.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredAlerts.map((alert) => (
              <div
                key={alert.id}
                className={`py-4 first:pt-0 last:pb-0 space-y-2 ${
                  alert.acknowledged && alert.active ? 'opacity-80' : ''
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <SeverityBadge severity={alert.severity} />
                    <span className="text-slate-300" aria-hidden="true">
                      ·
                    </span>
                    <span className="font-medium text-slate-700">
                      {ALERT_CATEGORY_LABELS[alert.category]}
                    </span>
                    {!alert.active && (
                      <>
                        <span className="text-slate-300" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-[11px] font-medium text-emerald-700">
                          Condizione rientrata
                        </span>
                      </>
                    )}
                    {alert.acknowledged && alert.acknowledgedAtIso && (
                      <>
                        <span className="text-slate-300" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                          Letto {formatDateTimeIt(alert.acknowledgedAtIso)}
                        </span>
                      </>
                    )}
                  </div>

                  <p className="text-[11px] font-mono tabular-nums text-slate-500">
                    Rilevato: {formatDateTimeIt(alert.firstDetectedAtIso)} · Ultimo contr.:{' '}
                    {formatDateTimeIt(alert.lastSeenAtIso)}
                  </p>
                </div>

                <h3 className="text-sm font-semibold text-slate-900">{alert.title}</h3>
                <p className="text-xs text-slate-700 leading-relaxed">{alert.detail}</p>

                <div className="pt-1 flex flex-wrap items-center gap-3">
                  {alert.relatedTicker && (
                    <button
                      type="button"
                      onClick={() => onAnalyzeTicker(alert.relatedTicker)}
                      className="px-2.5 py-1.5 text-xs font-mono font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 transition-colors"
                    >
                      Analizza {alert.relatedTicker}
                    </button>
                  )}

                  {alert.active && (
                    <button
                      type="button"
                      onClick={() => handleToggleAcknowledge(alert)}
                      disabled={acknowledgingId === alert.id}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-60 transition-colors"
                    >
                      {acknowledgingId === alert.id
                        ? 'Aggiornamento...'
                        : alert.acknowledged
                          ? 'Segna come non letto'
                          : 'Segna come letto'}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Sezione 2: Quadro Macroeconomico e Geopolitico */}
      <section
        aria-label="Quadro macroeconomico attuale"
        className="bg-white border border-slate-200 rounded-xl p-5 space-y-5"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Globe2 className="w-4 h-4 text-teal-700 shrink-0" />
              <h2 className="text-sm font-semibold text-slate-900">
                Quadro macroeconomico e geopolitico
              </h2>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Proxy reali di mercato (VIX, Treasury 10Y, EUR/USD, Oro, Brent, Euro Stoxx 50)
              integrati da sintesi macro con Google Search grounding. Aggiornamento esclusivamente
              su richiesta manuale.
            </p>
            {macroContext?.fetchedAtIso && (
              <p className="text-[11px] font-mono tabular-nums text-slate-500">
                Ultimo aggiornamento macro: {formatDateTimeIt(macroContext.fetchedAtIso)} · Fonte:{' '}
                {macroContext.provider === 'GEMINI_SEARCH'
                  ? 'Market + Gemini Search'
                  : 'Solo indicatori di mercato'}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onAskAssistant && (
              <button
                type="button"
                onClick={() =>
                  onAskAssistant(
                    'Spiegami come il motore interpreta il regime macro attuale, le esposizioni settoriali/valutarie look-through e perché sono scattati (o non scattati) gli allarmi sul portafoglio.'
                  )
                }
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-medium text-teal-800 bg-teal-50/70 border border-teal-200 rounded-lg hover:bg-teal-50 transition-colors whitespace-nowrap min-h-[42px]"
              >
                <Bot className="w-3.5 h-3.5 text-teal-700" />
                <span>Spiega macro e allarmi</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleManualMacroSync}
              disabled={syncingMacro}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 min-h-[42px]"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingMacro ? 'animate-spin' : ''}`} />
              <span>{syncingMacro ? 'Aggiorno quadro macro...' : 'Aggiorna quadro macro'}</span>
            </button>
          </div>
        </div>

        {macroSyncError && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-3.5 flex items-start gap-2.5 text-xs text-red-900">
            <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
            <p>
              {macroSyncError} Resta visualizzato l’ultimo quadro macro salvato su Firestore.
            </p>
          </div>
        )}

        {(macroSyncWarning || macroContext?.warning) && (
          <div className="bg-amber-50 border border-amber-200 rounded-lg p-3.5 flex items-start gap-2.5 text-xs text-amber-900">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <p>{macroSyncWarning || macroContext?.warning}</p>
          </div>
        )}

        {!macroContext ? (
          <div className="border border-dashed border-slate-200 rounded-lg p-6 text-center space-y-2">
            <p className="text-sm font-medium text-slate-900">
              Quadro macroeconomico non ancora caricato
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Premi &ldquo;Aggiorna quadro macro&rdquo; oppure usa il pulsante &ldquo;Aggiorna&rdquo; in
              alto per rilevare gli indicatori globali e l’analisi BCE/Fed.
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Live Macro Proxy Strip */}
            {macroContext.indicators.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                {macroContext.indicators.map((ind) => {
                  const isUp = ind.changePct >= 0;
                  return (
                    <div
                      key={ind.symbol}
                      className="border border-slate-200 rounded-lg p-3 space-y-1"
                    >
                      <p className="text-[11px] font-medium text-slate-600 truncate">
                        {ind.label}
                      </p>
                      <p className="text-sm font-semibold font-mono tabular-nums text-slate-900">
                        {formatNumber(ind.value, ind.symbol === 'EURUSD=X' ? 4 : 2)}{' '}
                        <span className="text-[11px] font-normal text-slate-500">{ind.unit}</span>
                      </p>
                      <p
                        className={`text-[11px] font-mono tabular-nums font-medium ${
                          isUp ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {formatPct(ind.changePct)}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Regime Summary */}
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-teal-700 shrink-0" />
                  <span className="text-xs font-semibold text-slate-900">
                    Regime stimato: {MACRO_REGIME_LABELS[macroContext.regimeLabel]}
                  </span>
                </div>
                <GeopoliticalIndicator risk={macroContext.geopoliticalRisk} />
              </div>
              {macroContext.regimeSummary && (
                <p className="text-xs text-slate-700 leading-relaxed">
                  {macroContext.regimeSummary}
                </p>
              )}
            </div>

            {/* Policy & Inflation & Geopolitics */}
            {(macroContext.ecbStance ||
              macroContext.fedStance ||
              macroContext.inflationOutlook ||
              macroContext.geopoliticalSummary) && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {macroContext.ecbStance && (
                  <div className="border border-slate-200 rounded-lg p-4 space-y-1">
                    <h3 className="text-xs font-semibold text-slate-900">
                      Banca Centrale Europea (BCE)
                    </h3>
                    <p className="text-xs text-slate-700 leading-relaxed">
                      {macroContext.ecbStance}
                    </p>
                  </div>
                )}
                {macroContext.fedStance && (
                  <div className="border border-slate-200 rounded-lg p-4 space-y-1">
                    <h3 className="text-xs font-semibold text-slate-900">Federal Reserve (Fed)</h3>
                    <p className="text-xs text-slate-700 leading-relaxed">
                      {macroContext.fedStance}
                    </p>
                  </div>
                )}
                {macroContext.inflationOutlook && (
                  <div className="border border-slate-200 rounded-lg p-4 space-y-1">
                    <h3 className="text-xs font-semibold text-slate-900">
                      Inflazione e Crescita
                    </h3>
                    <p className="text-xs text-slate-700 leading-relaxed">
                      {macroContext.inflationOutlook}
                    </p>
                  </div>
                )}
                {macroContext.geopoliticalSummary && (
                  <div className="border border-slate-200 rounded-lg p-4 space-y-1">
                    <h3 className="text-xs font-semibold text-slate-900">
                      Fattori Geopolitici e Dazi
                    </h3>
                    <p className="text-xs text-slate-700 leading-relaxed">
                      {macroContext.geopoliticalSummary}
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Asset Class Outlook */}
            {(macroContext.equityOutlook ||
              macroContext.bondOutlook ||
              macroContext.fxCommoditiesOutlook) && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {macroContext.equityOutlook && (
                  <div className="border border-slate-200 rounded-lg p-4 space-y-1">
                    <h3 className="text-xs font-semibold text-slate-900">Azionario USA / EU</h3>
                    <p className="text-xs text-slate-700 leading-relaxed">
                      {macroContext.equityOutlook}
                    </p>
                  </div>
                )}
                {macroContext.bondOutlook && (
                  <div className="border border-slate-200 rounded-lg p-4 space-y-1">
                    <h3 className="text-xs font-semibold text-slate-900">
                      Obbligazioni e BTP
                    </h3>
                    <p className="text-xs text-slate-700 leading-relaxed">
                      {macroContext.bondOutlook}
                    </p>
                  </div>
                )}
                {macroContext.fxCommoditiesOutlook && (
                  <div className="border border-slate-200 rounded-lg p-4 space-y-1">
                    <h3 className="text-xs font-semibold text-slate-900">
                      EUR/USD e Materie Prime
                    </h3>
                    <p className="text-xs text-slate-700 leading-relaxed">
                      {macroContext.fxCommoditiesOutlook}
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Key Drivers & Verified Sources */}
            {(macroContext.keyDrivers.length > 0 || macroContext.sources.length > 0) && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">
                {macroContext.keyDrivers.length > 0 && (
                  <div className="border border-slate-200 rounded-lg p-4 space-y-2">
                    <h3 className="text-xs font-semibold text-slate-900">
                      Driver principali del momento
                    </h3>
                    <ul className="space-y-1.5 text-xs text-slate-700 list-disc pl-4">
                      {macroContext.keyDrivers.map((d, idx) => (
                        <li key={idx}>{d}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {macroContext.sources.length > 0 && (
                  <div className="border border-slate-200 rounded-lg p-4 space-y-2">
                    <h3 className="text-xs font-semibold text-slate-900">
                      Fonti verificate ({macroContext.sources.length})
                    </h3>
                    <ul className="space-y-1 text-xs">
                      {macroContext.sources.slice(0, 6).map((src) => (
                        <li key={src.url} className="truncate">
                          <a
                            href={src.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-teal-700 hover:text-teal-800 hover:underline max-w-full truncate"
                          >
                            <ExternalLink className="w-3 h-3 shrink-0" />
                            <span className="truncate">{src.title}</span>
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Sezione 3: Esposizione Reale + Collegamento Notizie-Portafoglio */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section
          aria-label="Esposizione valutaria e settoriale look-through"
          className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-5"
        >
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-slate-700 shrink-0" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Esposizione valutaria e settoriale
              </h2>
              <p className="text-xs text-slate-500">
                Calcolata sulle posizioni aperte includendo la scomposizione settoriale degli ETF
              </p>
            </div>
          </div>

          {summary.openPositions.length === 0 ? (
            <p className="text-xs text-slate-500">
              Nessuna posizione aperta nel portafoglio virtuale.
            </p>
          ) : (
            <>
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800">Valute di quotazione</span>
                  <span className="font-mono tabular-nums text-slate-500">
                    Extra-EUR: {formatNumber(exposures.nonEurInvestedPct, 1)}%
                  </span>
                </div>
                <div className="space-y-2">
                  {exposures.currencyExposures.map((bucket) => (
                    <div key={bucket.label} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono font-medium text-slate-800">
                          {bucket.label}
                        </span>
                        <span className="font-mono tabular-nums text-slate-700">
                          {formatEur(bucket.valueEur)} ({formatNumber(bucket.weightPct, 1)}%)
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-slate-800"
                          style={{ width: `${Math.min(100, Math.max(2, bucket.weightPct))}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5 pt-2 border-t border-slate-100">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800">
                    Settori (look-through ETF)
                  </span>
                  <span className="font-mono tabular-nums text-slate-500">
                    Limite: {settings.maxSectorPct}%
                  </span>
                </div>
                <div className="space-y-2">
                  {exposures.sectorExposures.slice(0, 8).map((sec) => (
                    <div key={sec.label} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-slate-800 truncate flex items-center gap-1.5">
                          {sec.exceedsLimit && (
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                          )}
                          <span className="truncate">{sec.label}</span>
                        </span>
                        <span
                          className={`font-mono tabular-nums shrink-0 ${
                            sec.exceedsLimit ? 'text-amber-700 font-semibold' : 'text-slate-700'
                          }`}
                        >
                          {formatNumber(sec.weightPct, 1)}%
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full ${
                            sec.exceedsLimit ? 'bg-amber-600' : 'bg-teal-700'
                          }`}
                          style={{ width: `${Math.min(100, Math.max(2, sec.weightPct))}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </section>

        <section
          aria-label="Notizie collegate al portafoglio"
          className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Newspaper className="w-4 h-4 text-slate-700 shrink-0" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Notizie collegate a posizioni e watchlist
                </h2>
                <p className="text-xs text-slate-500">
                  Collegamento automatico per ticker, prime partecipazioni degli ETF, settori e
                  sensibilità tassi/valuta
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenNews}
              className="text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap shrink-0"
            >
              Tutte le notizie
            </button>
          </div>

          {linkedNewsList.length === 0 ? (
            <div className="border border-dashed border-slate-200 rounded-lg p-6 text-center space-y-1.5">
              <p className="text-xs font-medium text-slate-800">
                Nessuna notizia attualmente collegata alle tue posizioni o watchlist
              </p>
              <p className="text-xs text-slate-500">
                Aggiorna le notizie ed eventi oppure aggiungi prodotti al portafoglio o alla
                watchlist per visualizzare i collegamenti diretti e settoriali.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {linkedNewsList.map(({ item, link }) => {
                const dirClass =
                  link.direction === 'FAVOREVOLE'
                    ? 'text-emerald-700'
                    : link.direction === 'ATTENZIONE'
                      ? 'text-red-700'
                      : 'text-slate-600';
                const dirLabel =
                  link.direction === 'FAVOREVOLE'
                    ? 'Favorevole'
                    : link.direction === 'ATTENZIONE'
                      ? 'Attenzione'
                      : 'Neutrale';

                return (
                  <div key={item.id} className="py-3.5 first:pt-0 last:pb-0 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <div className="flex items-center gap-2">
                        <span className={`font-semibold ${dirClass}`}>
                          Impatto {dirLabel}
                        </span>
                        <span className="text-slate-300" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-slate-700 font-medium">{link.summaryReason}</span>
                      </div>
                      <span className="font-mono tabular-nums text-slate-500">
                        {formatDateIt(item.publishedDate)}
                      </span>
                    </div>

                    <p className="text-xs font-semibold text-slate-900 leading-snug">
                      {item.title}
                    </p>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {item.interpretation || item.summary}
                    </p>

                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      {link.matchedPositions.map((mp) => (
                        <button
                          key={mp.ticker}
                          type="button"
                          onClick={() => onAnalyzeTicker(mp.ticker)}
                          className={`px-2 py-0.5 text-[11px] font-mono rounded border transition-colors ${
                            mp.inPortfolio
                              ? 'bg-teal-50 border-teal-300 text-teal-800 hover:bg-teal-100 font-medium'
                              : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          {mp.ticker}
                          {mp.inPortfolio ? ` (${formatNumber(mp.weightPct, 1)}%)` : ''}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
