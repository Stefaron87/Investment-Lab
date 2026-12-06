import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowDown,
  ArrowDownRight,
  ArrowUp,
  ArrowUpRight,
  Bot,
  Briefcase,
  Check,
  CheckCircle2,
  Coins,
  Columns2,
  Compass,
  Download,
  Eye,
  EyeOff,
  FileBarChart2,
  Globe2,
  GripVertical,
  Info,
  Maximize2,
  Plus,
  RotateCcw,
  ShieldAlert,
  SlidersHorizontal,
} from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  DASHBOARD_PRESET_LABELS,
  DASHBOARD_WIDGET_MAP,
  getDashboardPresetWidgets,
  moveVisibleWidgetStep,
  reorderWidgetsById,
  sanitizeDashboardWidgets,
} from '../lib/dashboardLayout';
import {
  formatDateIt,
  formatDateTimeIt,
  formatEur,
  formatNumber,
  formatPct,
  getSixMonthTrialStatus,
  normalizeSymbolKey,
  sortTransactionsChronologically,
} from '../lib/portfolioEngine';
import { saveDashboardLayout } from '../services/firestoreDashboard';
import { extractCachedFxRates } from '../services/marketRefreshService';
import {
  ALERT_CATEGORY_LABELS,
  ASSET_TYPE_SHORT,
  CatalogProduct,
  DashboardLayoutConfig,
  DashboardPresetId,
  DashboardWidgetConfig,
  DashboardWidgetId,
  MACRO_REGIME_LABELS,
  MacroContext,
  MarketConfig,
  MarketEventItem,
  MarketHistorySeries,
  MarketNewsItem,
  MarketOperatorSnapshot,
  MarketQuote,
  PortfolioAlertRecord,
  PortfolioId,
  PortfolioMigrationSummary,
  PortfolioRegistryRecord,
  PortfolioReportRecord,
  PortfolioSettings,
  PortfolioSummary,
  REPORT_TYPE_LABELS,
  REPORT_VERDICT_LABELS,
  STRATEGY_ACTION_LABELS,
  StrategyChangeSummary,
  StrategySuggestionDraft,
  Transaction,
} from '../types/portfolio';
import {
  buildGlobalCombinedCurve,
  CryptoHighImpactAlert,
} from '../lib/cryptoEngine';
import {
  CRYPTO_CYCLE_LABELS,
  CRYPTO_NEWS_TOPIC_LABELS,
  CryptoHistorySeries,
  CryptoMarketPulse,
  CryptoNewsTopic,
  CryptoPortfolioSettings,
  CryptoPortfolioSummary,
  CryptoQuote,
  CryptoStrategySuggestion,
  CryptoTransaction,
} from '../types/crypto';
import { PerformanceCharts } from './PerformanceCharts';

interface OverviewViewProps {
  userId: string;
  settings: PortfolioSettings;
  summary: PortfolioSummary;
  cryptoSummary: CryptoPortfolioSummary;
  cryptoSettings?: CryptoPortfolioSettings;
  cryptoTransactions?: CryptoTransaction[];
  cryptoHistory?: CryptoHistorySeries[];
  cryptoQuotes?: CryptoQuote[];
  cryptoPulse: CryptoMarketPulse | null;
  cryptoHighImpactAlerts?: CryptoHighImpactAlert[];
  portfoliosRegistry?: Partial<Record<PortfolioId, PortfolioRegistryRecord>>;
  migrationSummary?: PortfolioMigrationSummary | null;
  transactions: Transaction[];
  catalog: CatalogProduct[];
  marketQuotes: MarketQuote[];
  marketHistory: MarketHistorySeries[];
  marketNews: MarketNewsItem[];
  marketEvents: MarketEventItem[];
  marketConfig: MarketConfig | null;
  macroContext: MacroContext | null;
  alerts: PortfolioAlertRecord[];
  topSuggestions: StrategySuggestionDraft[];
  cryptoSuggestions?: CryptoStrategySuggestion[];
  strategyDiff: StrategyChangeSummary;
  operatorHoldings: MarketOperatorSnapshot[];
  savedReports: PortfolioReportRecord[];
  dashboardLayout: DashboardLayoutConfig | null;
  onOpenNewTrade: () => void;
  onExportTitoliExcel?: () => void;
  onExportCryptoExcel?: () => void;
  onNavigate: (
    tab:
      | 'overview'
      | 'portfolio'
      | 'crypto'
      | 'crypto_strategy'
      | 'crypto_backtest'
      | 'crypto_analysis'
      | 'crypto_news'
      | 'crypto_macro'
      | 'crypto_reports'
      | 'crypto_catalog'
      | 'crypto_transactions'
      | 'strategy'
      | 'backtest'
      | 'analysis'
      | 'news'
      | 'macro'
      | 'reports'
      | 'catalog'
      | 'transactions'
      | 'settings'
  ) => void;
  onAskAssistant?: (prompt?: string) => void;
}

const BENCHMARK_DISPLAY = [
  { ticker: '^GSPC', label: 'S&P 500 Index (USD)' },
  { ticker: 'CSSPX.MI', label: 'S&P 500 UCITS EUR' },
  { ticker: 'SWDA.MI', label: 'MSCI World UCITS EUR' },
];

export const OverviewView: React.FC<OverviewViewProps> = ({
  userId,
  settings,
  summary,
  cryptoSummary,
  cryptoSettings,
  cryptoTransactions = [],
  cryptoHistory = [],
  cryptoQuotes = [],
  cryptoPulse,
  cryptoHighImpactAlerts = [],
  portfoliosRegistry,
  migrationSummary,
  transactions,
  catalog,
  marketQuotes,
  marketHistory,
  marketNews,
  marketEvents,
  marketConfig,
  macroContext,
  alerts,
  topSuggestions,
  cryptoSuggestions = [],
  strategyDiff,
  operatorHoldings,
  savedReports,
  dashboardLayout,
  onOpenNewTrade,
  onExportTitoliExcel,
  onExportCryptoExcel,
  onNavigate,
  onAskAssistant,
}) => {
  const [editMode, setEditMode] = useState(false);
  const [globalCurvePeriod, setGlobalCurvePeriod] = useState<'1M' | '3M' | 'ALL'>('3M');
  const [globalCurveMode, setGlobalCurveMode] = useState<'EUR' | 'BASE100'>('BASE100');
  const [presetName, setPresetName] = useState<DashboardPresetId>('DEFAULT');
  const [widgets, setWidgets] = useState<DashboardWidgetConfig[]>(() =>
    getDashboardPresetWidgets('DEFAULT')
  );
  const [draggedId, setDraggedId] = useState<DashboardWidgetId | null>(null);
  const [dragOverId, setDragOverId] = useState<DashboardWidgetId | null>(null);
  const [savingLayout, setSavingLayout] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [layoutError, setLayoutError] = useState('');

  useEffect(() => {
    if (dashboardLayout) {
      setPresetName(dashboardLayout.presetName);
      if (
        dashboardLayout.presetName !== 'CUSTOM' &&
        !dashboardLayout.widgets.some((w) => w.id === 'GLOBAL_PORTFOLIO')
      ) {
        setWidgets(getDashboardPresetWidgets(dashboardLayout.presetName));
      } else {
        setWidgets(sanitizeDashboardWidgets(dashboardLayout.widgets));
      }
    } else {
      setPresetName('DEFAULT');
      setWidgets(getDashboardPresetWidgets('DEFAULT'));
    }
  }, [dashboardLayout]);

  const persistWidgets = async (
    nextPreset: DashboardPresetId,
    nextWidgets: DashboardWidgetConfig[]
  ) => {
    setPresetName(nextPreset);
    setWidgets(nextWidgets);
    setSavingLayout(true);
    setLayoutError('');
    try {
      await saveDashboardLayout(userId, {
        presetName: nextPreset,
        widgets: nextWidgets,
      });
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 2500);
    } catch (err) {
      setLayoutError(
        err instanceof Error ? err.message : 'Errore nel salvataggio del layout su Firestore.'
      );
    } finally {
      setSavingLayout(false);
    }
  };

  const handleApplyPreset = (preset: Exclude<DashboardPresetId, 'CUSTOM'>) => {
    const next = getDashboardPresetWidgets(preset);
    void persistWidgets(preset, next);
  };

  const handleResetDefault = () => {
    const next = getDashboardPresetWidgets('DEFAULT');
    void persistWidgets('DEFAULT', next);
  };

  const handleToggleSpan = (widgetId: DashboardWidgetId) => {
    const next = widgets.map((w) =>
      w.id === widgetId
        ? { ...w, span: (w.span === 'FULL' ? 'HALF' : 'FULL') as 'FULL' | 'HALF' }
        : w
    );
    void persistWidgets('CUSTOM', next);
  };

  const handleToggleVisibility = (widgetId: DashboardWidgetId) => {
    const visibleCount = widgets.filter((w) => w.visible).length;
    const target = widgets.find((w) => w.id === widgetId);
    if (target?.visible && visibleCount <= 1) {
      setLayoutError('Deve rimanere visibile almeno un widget nella dashboard.');
      return;
    }
    const next = widgets.map((w) =>
      w.id === widgetId ? { ...w, visible: !w.visible } : w
    );
    void persistWidgets('CUSTOM', next);
  };

  const handleMoveStep = (widgetId: DashboardWidgetId, direction: -1 | 1) => {
    const next = moveVisibleWidgetStep(widgets, widgetId, direction);
    if (next !== widgets) {
      void persistWidgets('CUSTOM', next);
    }
  };

  const handleDropOnWidget = (targetId: DashboardWidgetId) => {
    if (!draggedId || draggedId === targetId) {
      setDraggedId(null);
      setDragOverId(null);
      return;
    }
    const next = reorderWidgetsById(widgets, draggedId, targetId);
    setDraggedId(null);
    setDragOverId(null);
    void persistWidgets('CUSTOM', next);
  };

  const recentTransactions = useMemo(
    () => [...sortTransactionsChronologically(transactions)].reverse().slice(0, 5),
    [transactions]
  );

  const quoteBySymbol = useMemo(() => {
    const map = new Map<string, MarketQuote>();
    for (const q of marketQuotes) {
      map.set(normalizeSymbolKey(q.symbolKey), q);
    }
    return map;
  }, [marketQuotes]);

  const fxRates = useMemo(() => extractCachedFxRates(marketQuotes), [marketQuotes]);
  const pnlPositive = summary.totalPnlEur >= 0;

  const topNewsPreview = useMemo(() => {
    const high = marketNews.filter((n) => n.impactLevel === 'ALTO');
    const source = high.length >= 2 ? high : marketNews;
    return source.slice(0, 3);
  }, [marketNews]);

  const upcomingEventsPreview = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    return marketEvents.filter((e) => e.eventDate >= today).slice(0, 3);
  }, [marketEvents]);

  const unreadActiveAlerts = useMemo(
    () => alerts.filter((a) => a.active && !a.acknowledged),
    [alerts]
  );

  const testProgress = useMemo(
    () => getSixMonthTrialStatus(transactions, settings),
    [transactions, settings]
  );

  const latestReport = useMemo(() => {
    if (savedReports.length === 0) return null;
    return [...savedReports].sort((a, b) => b.createdAtMs - a.createdAtMs)[0];
  }, [savedReports]);

  const operatorSummary = useMemo(() => {
    const ok = operatorHoldings.filter((o) => o.coverageStatus === 'OK').length;
    const limited = operatorHoldings.filter((o) => o.coverageStatus === 'LIMITED').length;
    const latestFetch = operatorHoldings.reduce(
      (max, item) => (item.fetchedAtMs > max ? item.fetchedAtMs : max),
      0
    );
    return {
      totalCached: operatorHoldings.length,
      ok,
      limited,
      latestIso: latestFetch > 0 ? new Date(latestFetch).toISOString() : '',
    };
  }, [operatorHoldings]);

  const globalMetrics = useMemo(() => {
    const initialTotal = settings.initialCapital + cryptoSummary.initialCapital;
    const totalValue = summary.totalPortfolioValueEur + cryptoSummary.totalPortfolioValueEur;
    const totalCash = summary.cashEur + cryptoSummary.cashEur;
    const totalInvested = summary.investedValueEur + cryptoSummary.investedValueEur;
    const totalPnl = summary.totalPnlEur + cryptoSummary.totalPnlEur;
    const totalPnlPct = initialTotal > 0 ? (totalPnl / initialTotal) * 100 : 0;
    const totalCashPct = totalValue > 0 ? (totalCash / totalValue) * 100 : 100;
    const tradWeightPct = totalValue > 0 ? (summary.totalPortfolioValueEur / totalValue) * 100 : 50;
    const cryptoWeightPct = totalValue > 0 ? (cryptoSummary.totalPortfolioValueEur / totalValue) * 100 : 50;
    return {
      initialTotal,
      totalValue,
      totalCash,
      totalInvested,
      totalPnl,
      totalPnlPct,
      totalCashPct,
      tradWeightPct,
      cryptoWeightPct,
      totalOpenPositions: summary.openPositions.length + cryptoSummary.openPositions.length,
    };
  }, [settings.initialCapital, summary, cryptoSummary]);

  const globalCurve = useMemo(() => {
    if (!cryptoSettings) return [];
    return buildGlobalCombinedCurve({
      titoliSettings: settings,
      titoliTransactions: transactions,
      marketHistory,
      marketQuotes,
      cryptoSettings,
      cryptoTransactions,
      cryptoHistory,
      cryptoQuotes,
      period: globalCurvePeriod,
    });
  }, [
    settings,
    transactions,
    marketHistory,
    marketQuotes,
    cryptoSettings,
    cryptoTransactions,
    cryptoHistory,
    cryptoQuotes,
    globalCurvePeriod,
  ]);

  const visibleWidgets = useMemo(() => widgets.filter((w) => w.visible), [widgets]);
  const hiddenWidgets = useMemo(() => widgets.filter((w) => !w.visible), [widgets]);

  const renderWidgetBody = (widget: DashboardWidgetConfig) => {
    const isHalf = widget.span === 'HALF';

    switch (widget.id) {
      case 'GLOBAL_PORTFOLIO': {
        const globalUp = globalMetrics.totalPnl >= 0;
        const tradUp = summary.totalPnlEur >= 0;
        const cryptoUp = cryptoSummary.totalPnlEur >= 0;
        const verifiedSummary =
          migrationSummary || portfoliosRegistry?.titoli?.migrationSummary || null;
        return (
          <section
            aria-label="Risultato globale combinato Titoli e Criptovalute"
            className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-slate-500">
                  Risultato Globale (Portafogli Separati: Titoli {formatEur(settings.initialCapital)} + Crypto{' '}
                  {formatEur(cryptoSummary.initialCapital)})
                </p>
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mt-1">
                  <span className="text-2xl sm:text-3xl font-semibold font-mono tabular-nums text-slate-900">
                    {formatEur(globalMetrics.totalValue)}
                  </span>
                  <span
                    className={`inline-flex items-center gap-0.5 text-sm font-mono tabular-nums font-semibold ${
                      globalUp ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {globalUp ? (
                      <ArrowUpRight className="w-4 h-4" />
                    ) : (
                      <ArrowDownRight className="w-4 h-4" />
                    )}
                    {formatEur(globalMetrics.totalPnl, true)} ({formatPct(globalMetrics.totalPnlPct)})
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:flex sm:items-center gap-4 text-xs border-t sm:border-t-0 pt-3 sm:pt-0 border-slate-100">
                <div>
                  <p className="text-slate-500">Liquidità combinata</p>
                  <p className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                    {formatEur(globalMetrics.totalCash)} ({formatNumber(globalMetrics.totalCashPct, 1)}%)
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Capitale investito</p>
                  <p className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                    {formatEur(globalMetrics.totalInvested)} ({globalMetrics.totalOpenPositions} pos.)
                  </p>
                </div>
              </div>
            </div>

            {/* Ripartizione visiva tra i due comparti separati */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500">
                <span>Titoli {formatNumber(globalMetrics.tradWeightPct, 1)}%</span>
                <span>Crypto {formatNumber(globalMetrics.cryptoWeightPct, 1)}%</span>
              </div>
              <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden flex">
                <div
                  className="h-full bg-indigo-700 transition-all duration-300"
                  style={{ width: `${Math.max(2, Math.min(98, globalMetrics.tradWeightPct))}%` }}
                />
                <div
                  className="h-full bg-amber-500 transition-all duration-300"
                  style={{ width: `${Math.max(2, Math.min(98, globalMetrics.cryptoWeightPct))}%` }}
                />
              </div>
            </div>

            {/* Dettaglio affiancato dei due conti virtuali separati */}
            <div className={`grid grid-cols-1 ${isHalf ? '' : 'md:grid-cols-2'} gap-3`}>
              <div className="border border-slate-200 rounded-lg p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Briefcase className="w-4 h-4 text-indigo-700 shrink-0" />
                    <span className="text-xs font-semibold text-slate-900 truncate">
                      Portafoglio Titoli (ETF, Azioni, Bond)
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('portfolio')}
                    className="text-xs font-medium text-indigo-700 hover:underline whitespace-nowrap shrink-0"
                  >
                    Apri Titoli
                  </button>
                </div>

                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-lg font-semibold font-mono tabular-nums text-slate-900">
                    {formatEur(summary.totalPortfolioValueEur)}
                  </span>
                  <span
                    className={`text-xs font-mono tabular-nums font-medium ${
                      tradUp ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {formatEur(summary.totalPnlEur, true)} ({formatPct(summary.totalPnlPct)})
                  </span>
                </div>

                <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                  Cash {formatEur(summary.cashEur)} ({formatNumber(summary.cashPct, 1)}%) ·{' '}
                  {summary.openPositions.length} pos. · Base {formatEur(settings.initialCapital)}
                </p>
              </div>

              <div className="border border-amber-200 bg-amber-50/30 rounded-lg p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Coins className="w-4 h-4 text-amber-600 shrink-0" />
                    <span className="text-xs font-semibold text-slate-900 truncate">
                      Portafoglio Criptovalute (Conto 24/7 Separato)
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('crypto')}
                    className="text-xs font-medium text-amber-700 hover:underline whitespace-nowrap shrink-0"
                  >
                    Apri Crypto
                  </button>
                </div>

                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-lg font-semibold font-mono tabular-nums text-slate-900">
                    {formatEur(cryptoSummary.totalPortfolioValueEur)}
                  </span>
                  <span
                    className={`text-xs font-mono tabular-nums font-medium ${
                      cryptoUp ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {formatEur(cryptoSummary.totalPnlEur, true)} (
                    {formatPct(cryptoSummary.totalPnlPct)})
                  </span>
                </div>

                <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                  Liquidità {formatEur(cryptoSummary.totalLiquidityEur)} (
                  {formatNumber(cryptoSummary.liquidityPct, 1)}%) ·{' '}
                  {cryptoSummary.openPositions.length} pos.
                  {cryptoPulse
                    ? ` · F&G ${cryptoPulse.fearGreedValue} (${CRYPTO_CYCLE_LABELS[cryptoPulse.cycleRegime]})`
                    : ` · Base ${formatEur(cryptoSummary.initialCapital)}`}
                </p>
              </div>
            </div>

            {globalCurve.length >= 2 && (
              <div className="pt-3 border-t border-slate-100 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-slate-900">
                      Andamento Storico Combinato (Titoli + Crypto vs Globale)
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Ricostruzione giornaliera separata dei due conti virtuali in EUR
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg text-[11px]">
                      {(['1M', '3M', 'ALL'] as const).map((p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => setGlobalCurvePeriod(p)}
                          className={`px-2 py-1 rounded-md font-medium transition-colors ${
                            globalCurvePeriod === p
                              ? 'bg-white text-slate-900 shadow-sm'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {p === 'ALL' ? 'Tutto' : p}
                        </button>
                      ))}
                    </div>
                    <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg text-[11px]">
                      <button
                        type="button"
                        onClick={() => setGlobalCurveMode('BASE100')}
                        className={`px-2 py-1 rounded-md font-medium transition-colors ${
                          globalCurveMode === 'BASE100'
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Base 100
                      </button>
                      <button
                        type="button"
                        onClick={() => setGlobalCurveMode('EUR')}
                        className={`px-2 py-1 rounded-md font-medium transition-colors ${
                          globalCurveMode === 'EUR'
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Valore EUR
                      </button>
                    </div>
                  </div>
                </div>

                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={globalCurve}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="dateLabel" tick={{ fontSize: 11 }} minTickGap={24} />
                      <YAxis tick={{ fontSize: 11 }} domain={['auto', 'auto']} />
                      <Tooltip
                        formatter={(val, name) => {
                          const num = typeof val === 'number' ? val : Number(val);
                          const label = name ? String(name) : '';
                          if (!Number.isFinite(num)) return ['N/D', label];
                          return globalCurveMode === 'EUR'
                            ? [formatEur(num), label]
                            : [num.toFixed(2), label];
                        }}
                      />
                      <Legend />
                      <Line
                        type="monotone"
                        dataKey={globalCurveMode === 'EUR' ? 'globalEur' : 'globalBase100'}
                        name="Globale"
                        stroke="#0f766e"
                        strokeWidth={2.2}
                        dot={false}
                      />
                      <Line
                        type="monotone"
                        dataKey={globalCurveMode === 'EUR' ? 'titoliEur' : 'titoliBase100'}
                        name="Titoli"
                        stroke="#4f46e5"
                        strokeWidth={1.6}
                        dot={false}
                      />
                      <Line
                        type="monotone"
                        dataKey={globalCurveMode === 'EUR' ? 'cryptoEur' : 'cryptoBase100'}
                        name="Crypto"
                        stroke="#d97706"
                        strokeWidth={1.6}
                        dot={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-slate-500">
              <div className="flex flex-wrap items-center gap-2">
                {verifiedSummary ? (
                  <>
                    <span className="inline-flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                      <span>
                        Conti isolati attivi · {verifiedSummary.totalExistingDocs} doc su{' '}
                        <span className="font-mono">titoli</span>
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => onNavigate('settings')}
                      className="text-teal-700 hover:underline font-medium shrink-0"
                    >
                      Dettaglio
                    </button>
                  </>
                ) : (
                  <span>Nessun trasferimento di liquidità tra Titoli e Crypto</span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {onExportTitoliExcel && (
                  <button
                    type="button"
                    onClick={onExportTitoliExcel}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-indigo-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
                  >
                    <Download className="w-3 h-3" />
                    <span>Excel Titoli</span>
                  </button>
                )}
                {onExportCryptoExcel && (
                  <button
                    type="button"
                    onClick={onExportCryptoExcel}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-amber-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
                  >
                    <Download className="w-3 h-3" />
                    <span>Excel Crypto</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onNavigate('reports')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
                >
                  <FileBarChart2 className="w-3 h-3" />
                  <span>Report Titoli &amp; Crypto</span>
                </button>
              </div>
            </div>
          </section>
        );
      }

      case 'KPI_STRIP':
        return (
          <section aria-label="Indicatori principali portafoglio">
            <div
              className={`grid grid-cols-1 ${
                isHalf ? 'sm:grid-cols-2' : 'sm:grid-cols-2 xl:grid-cols-4'
              } gap-4`}
            >
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
                <p className="text-xs font-medium text-slate-500">Valore Portafoglio</p>
                <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900">
                  {formatEur(summary.totalPortfolioValueEur)}
                </p>
                <p className="text-xs text-slate-500 tabular-nums">
                  {marketConfig?.lastRefreshIso
                    ? `Agg. ${formatDateTimeIt(marketConfig.lastRefreshIso)}`
                    : testProgress.startDate
                      ? `Dal ${formatDateIt(testProgress.startDate)}`
                      : 'In attesa del 1° acquisto'}
                </p>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
                <p className="text-xs font-medium text-slate-500">Liquidità Residua</p>
                <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900">
                  {formatEur(summary.cashEur)}
                </p>
                <p className="text-xs text-slate-500 tabular-nums">
                  {formatNumber(summary.cashPct, 1)}% del totale · Min. {settings.minCashPct}%
                </p>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
                <p className="text-xs font-medium text-slate-500">P&amp;L Totale (netto comm.)</p>
                <div className="flex items-baseline gap-2">
                  <p
                    className={`text-2xl font-semibold font-mono tabular-nums ${
                      pnlPositive ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {formatEur(summary.totalPnlEur, true)}
                  </p>
                  <span
                    className={`inline-flex items-center gap-0.5 text-xs font-mono tabular-nums font-medium ${
                      pnlPositive ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {pnlPositive ? (
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    ) : (
                      <ArrowDownRight className="w-3.5 h-3.5" />
                    )}
                    {formatPct(summary.totalPnlPct)}
                  </span>
                </div>
                <p className="text-xs text-slate-500 tabular-nums">
                  {summary.dailyPnlEur !== null
                    ? `Oggi: ${formatEur(summary.dailyPnlEur, true)}`
                    : `Commissioni: ${formatEur(summary.totalCommissionsEur)}`}
                </p>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
                <p className="text-xs font-medium text-slate-500">Posizioni Aperte</p>
                <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900">
                  {summary.openPositions.length}
                </p>
                <p className="text-xs text-slate-500 tabular-nums">
                  Investito {formatEur(summary.investedValueEur)} · Obiettivo min.{' '}
                  {settings.minPositions}
                </p>
              </div>
            </div>
          </section>
        );

      case 'ALERTS':
        return (
          <section
            aria-label="Allarmi attivi di portafoglio"
            className={`bg-white border rounded-xl p-5 space-y-3 ${
              unreadActiveAlerts.length > 0 || cryptoHighImpactAlerts.length > 0
                ? 'border-amber-300'
                : 'border-slate-200'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {unreadActiveAlerts.length > 0 || cryptoHighImpactAlerts.length > 0 ? (
                  <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                )}
                <h2 className="text-sm font-semibold text-slate-900">
                  {unreadActiveAlerts.length > 0
                    ? `Allarmi attivi da verificare (${unreadActiveAlerts.length})`
                    : cryptoHighImpactAlerts.length > 0
                      ? `Allarmi portafoglio · ${cryptoHighImpactAlerts.length} eventi cripto ad alto impatto`
                      : 'Allarmi di portafoglio'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('macro')}
                className="text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap self-start sm:self-auto"
              >
                Gestisci in Macro &amp; Allarmi
              </button>
            </div>

            {unreadActiveAlerts.length === 0 && cryptoHighImpactAlerts.length === 0 ? (
              <p className="text-xs text-slate-600">
                Nessun allarme attivo da verificare al momento. Tutte le soglie di stop loss e gli
                avvisi di portafoglio risultano sotto controllo.
              </p>
            ) : (
              <div className="space-y-3">
                {unreadActiveAlerts.length > 0 && (
                  <div className="divide-y divide-slate-100">
                    {unreadActiveAlerts.slice(0, 4).map((alert) => (
                      <div key={alert.id} className="py-2.5 first:pt-0 last:pb-0 flex items-start gap-3">
                        {alert.severity === 'CRITICO' ? (
                          <AlertOctagon className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                        ) : alert.severity === 'ATTENZIONE' ? (
                          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                        ) : (
                          <Info className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                            <span className="font-medium text-slate-600">
                              {ALERT_CATEGORY_LABELS[alert.category]}
                            </span>
                            <span className="font-mono tabular-nums text-slate-500">
                              Rilevato: {formatDateTimeIt(alert.firstDetectedAtIso)}
                            </span>
                          </div>
                          <p className="text-xs font-semibold text-slate-900">{alert.title}</p>
                          <p className="text-xs text-slate-600 line-clamp-2">{alert.detail}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {cryptoHighImpactAlerts.length > 0 && (
                  <div className="pt-2.5 border-t border-amber-100 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-amber-900">
                        Eventi Cripto ad Alto Impatto ({cryptoHighImpactAlerts.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => onNavigate('crypto_macro')}
                        className="text-xs font-medium text-amber-700 hover:underline"
                      >
                        Apri Macro &amp; Allarmi Crypto
                      </button>
                    </div>
                    <div className="divide-y divide-amber-100/70">
                      {cryptoHighImpactAlerts.slice(0, 3).map((ca) => (
                        <div key={ca.id} className="py-2 first:pt-0 last:pb-0 space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                            <span className="font-mono text-amber-800 font-semibold">
                              {CRYPTO_NEWS_TOPIC_LABELS[ca.topicLabel as CryptoNewsTopic] ||
                                ca.topicLabel}{' '}
                              · {ca.sourceName} · {formatDateIt(ca.publishedDate)}
                            </span>
                            {ca.isUnconfirmed && (
                              <span className="font-semibold text-amber-700">
                                Indiscrezione non confermata
                              </span>
                            )}
                          </div>
                          <p className="text-xs font-semibold text-slate-900">{ca.title}</p>
                          <p className="text-xs text-slate-600">
                            {ca.impactSummary}
                            {ca.exposedPositions.length > 0 && (
                              <span className="font-mono font-semibold text-amber-800 ml-1.5">
                                [Posizioni esposte: {ca.exposedPositions.join(', ')}]
                              </span>
                            )}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>
        );

      case 'BENCHMARKS':
        return (
          <section
            aria-label="Benchmark e cambi EUR"
            className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">
                Benchmark di riferimento e cambi EUR
              </h2>
              <p className="text-xs text-slate-500 font-mono tabular-nums">
                {fxRates.USD
                  ? `1 USD = ${formatNumber(fxRates.USD, 4)} €`
                  : 'Cambio USD/EUR in attesa'}
                {fxRates.GBP ? ` · 1 GBP = ${formatNumber(fxRates.GBP, 4)} €` : ''}
                {fxRates.CHF ? ` · 1 CHF = ${formatNumber(fxRates.CHF, 4)} €` : ''}
              </p>
            </div>

            <div
              className={`grid grid-cols-1 ${isHalf ? '' : 'sm:grid-cols-3'} gap-3 pt-1`}
            >
              {BENCHMARK_DISPLAY.map((b) => {
                const q = quoteBySymbol.get(normalizeSymbolKey(b.ticker));
                const isUp = (q?.changePct || 0) >= 0;
                return (
                  <div
                    key={b.ticker}
                    className="border border-slate-200 rounded-lg p-3.5 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-700 truncate">
                        {b.label}
                      </span>
                      <span className="text-[11px] font-mono text-slate-400">{b.ticker}</span>
                    </div>
                    {q && q.price > 0 ? (
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-base font-semibold font-mono tabular-nums text-slate-900">
                          {b.ticker === '^GSPC'
                            ? formatNumber(q.price, 2)
                            : formatEur(q.priceEur)}
                        </span>
                        <span
                          className={`text-xs font-mono tabular-nums font-medium ${
                            isUp ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {formatPct(q.changePct)}
                        </span>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-400">In attesa aggiornamento</p>
                    )}
                    {q && (
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        {q.isDelayed ? 'Ritardato / chiusura' : 'Mercato aperto'} ·{' '}
                        {formatDateTimeIt(q.fetchedAtIso)}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            {macroContext && (
              <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
                  <Globe2 className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                  <span className="font-medium text-slate-800">
                    Quadro macro: {MACRO_REGIME_LABELS[macroContext.regimeLabel]}
                  </span>
                  <span className="text-slate-400" aria-hidden="true">
                    ·
                  </span>
                  <span
                    className={`shrink-0 font-medium ${
                      macroContext.geopoliticalRisk === 'ELEVATO'
                        ? 'text-red-700'
                        : macroContext.geopoliticalRisk === 'MODERATO'
                          ? 'text-amber-700'
                          : 'text-emerald-700'
                    }`}
                  >
                    Rischio geo {macroContext.geopoliticalRisk.toLowerCase()}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('macro')}
                  className="text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap self-start sm:self-auto"
                >
                  Apri contesto macro
                </button>
              </div>
            )}
          </section>
        );

      case 'STRATEGY':
        return (
          <section
            aria-label="Sintesi strategie separate Titoli e Crypto"
            className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 overflow-hidden"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Compass className="w-4 h-4 text-teal-700 shrink-0" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Strategie operative separate (Titoli vs Crypto)
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-3 shrink-0 self-start sm:self-auto">
                {onAskAssistant && (
                  <button
                    type="button"
                    onClick={() =>
                      onAskAssistant(
                        'Spiegami perché il motore Strategia Titoli e il motore Strategia Crypto propongono questi suggerimenti prioritari.'
                      )
                    }
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
                  >
                    <Bot className="w-3.5 h-3.5 text-teal-700" />
                    <span>Chiedi perché</span>
                  </button>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Cosa è cambiato dall&rsquo;ultima apertura (Titoli)
              </p>
              <ul className="space-y-1 text-xs text-slate-700">
                {strategyDiff.bullets.slice(0, 3).map((b, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="text-indigo-700 font-mono font-bold">&bull;</span>
                    <span>{b}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className={`grid grid-cols-1 ${isHalf ? '' : 'lg:grid-cols-2'} gap-4 min-w-0`}>
              {/* Strategia Titoli */}
              <div className="p-3.5 rounded-lg bg-slate-50/70 border border-slate-200 space-y-2.5 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Briefcase className="w-3.5 h-3.5 text-indigo-700 shrink-0" />
                    <p className="text-xs font-semibold text-indigo-900 truncate">
                      Strategia Titoli ({topSuggestions.length})
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('strategy')}
                    className="text-xs font-medium text-indigo-700 hover:text-indigo-800 whitespace-nowrap shrink-0"
                  >
                    Apri Titoli &rarr;
                  </button>
                </div>
                {topSuggestions.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Nessun suggerimento operativo pendente su Titoli.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200/70">
                    {topSuggestions.slice(0, 3).map((sug) => {
                      const isSellSide = sug.action === 'SELL' || sug.action === 'REDUCE';
                      return (
                        <div
                          key={sug.suggestionKey}
                          className="py-2 first:pt-0 last:pb-0 flex items-start justify-between gap-3 text-xs min-w-0"
                        >
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span
                                className={`font-semibold whitespace-nowrap ${
                                  isSellSide ? 'text-red-700' : 'text-teal-700'
                                }`}
                              >
                                {STRATEGY_ACTION_LABELS[sug.action]}
                              </span>
                              <span className="font-mono font-semibold text-slate-900 whitespace-nowrap">
                                {sug.ticker}
                              </span>
                            </div>
                            <p className="text-slate-500 truncate">{sug.productName}</p>
                          </div>
                          <div className="text-right shrink-0 font-mono tabular-nums space-y-0.5">
                            <p className="font-semibold text-slate-900 whitespace-nowrap">
                              {formatEur(sug.suggestedAmountEur)}
                            </p>
                            <p className="text-[11px] text-slate-400 whitespace-nowrap">
                              {sug.compositeScore}/100
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Strategia Crypto */}
              <div className="p-3.5 rounded-lg bg-slate-50/70 border border-slate-200 space-y-2.5 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Coins className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <p className="text-xs font-semibold text-amber-900 truncate">
                      Strategia Crypto ({cryptoSuggestions.length})
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('crypto_strategy')}
                    className="text-xs font-medium text-amber-700 hover:text-amber-800 whitespace-nowrap shrink-0"
                  >
                    Apri Crypto &rarr;
                  </button>
                </div>
                {cryptoSuggestions.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Nessun suggerimento operativo pendente su Crypto.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200/70">
                    {cryptoSuggestions.slice(0, 3).map((sug) => {
                      const isSellSide = sug.action === 'SELL' || sug.action === 'REDUCE';
                      return (
                        <div
                          key={sug.suggestionKey}
                          className="py-2 first:pt-0 last:pb-0 flex items-start justify-between gap-3 text-xs min-w-0"
                        >
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span
                                className={`font-semibold whitespace-nowrap ${
                                  isSellSide ? 'text-red-700' : 'text-teal-700'
                                }`}
                              >
                                {sug.action === 'BUY'
                                  ? 'Acquisto'
                                  : sug.action === 'INCREASE'
                                    ? 'Incremento'
                                    : sug.action === 'REDUCE'
                                      ? 'Riduci'
                                      : 'Vendi tutto'}
                              </span>
                              <span className="font-mono font-semibold text-slate-900 whitespace-nowrap">
                                {sug.baseCode}
                              </span>
                            </div>
                            <p className="text-slate-500 truncate">{sug.assetName}</p>
                          </div>
                          <div className="text-right shrink-0 font-mono tabular-nums space-y-0.5">
                            <p className="font-semibold text-slate-900 whitespace-nowrap">
                              {formatEur(sug.suggestedAmountEur)}
                            </p>
                            <p className="text-[11px] text-slate-400 whitespace-nowrap">
                              {sug.compositeScore}/100
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </section>
        );

      case 'RISK_RULES':
        return (
          <section
            aria-label="Verifiche regole di rischio"
            className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 h-full"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">Verifiche regole di rischio</h2>
              <span
                className={`text-xs font-medium tabular-nums ${
                  summary.warnings.length > 0 ? 'text-amber-700' : 'text-emerald-700'
                }`}
              >
                {summary.warnings.length > 0
                  ? `${summary.warnings.length} segnalazioni`
                  : 'Tutte conformi'}
              </span>
            </div>
            {summary.warnings.length === 0 ? (
              <div className="space-y-1.5 text-xs text-slate-600">
                <p>
                  Nessuna violazione rilevata sui limiti di rischio configurati: concentrazione per
                  singolo titolo ({settings.maxSingleStockPct}%), settore ({settings.maxSectorPct}
                  %), liquidità minima ({settings.minCashPct}%) ed esposizione ETF broad.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('settings')}
                  className="text-xs font-medium text-teal-700 hover:text-teal-800"
                >
                  Verifica soglie in Impostazioni
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {summary.warnings.map((w) => (
                  <div key={w.id} className="py-2.5 first:pt-0 last:pb-0 flex items-start gap-3">
                    {w.severity === 'warning' ? (
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    ) : (
                      <Info className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-slate-900">{w.title}</p>
                      <p className="text-xs text-slate-600 mt-0.5">{w.detail}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        );

      case 'OPERATORS_REPORTS':
        return (
          <section
            aria-label="Operatori 13F e stato valutazione a 6 mesi"
            className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 h-full"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <FileBarChart2 className="w-4 h-4 text-teal-700 shrink-0" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Operatori 13F &amp; Valutazione 6 Mesi
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('reports')}
                className="text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap"
              >
                Apri Report &amp; 13F
              </button>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-600">
                  {testProgress.hasStarted && testProgress.startDate
                    ? `Test 6 mesi (dal ${formatDateIt(testProgress.startDate)})`
                    : 'Test 6 mesi (parte dal 1° acquisto)'}
                </span>
                <span className="font-mono tabular-nums font-semibold text-slate-900 shrink-0">
                  {testProgress.elapsedDays} / {testProgress.targetDays} gg ({testProgress.progressPct}%)
                </span>
              </div>
              <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-teal-700 transition-all duration-300"
                  style={{ width: `${testProgress.progressPct}%` }}
                />
              </div>
              {!testProgress.hasStarted && (
                <p className="text-[11px] text-slate-500">
                  In attesa della prima operazione di acquisto per avviare il conteggio dei 180 giorni.
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-1">
              <div className="border border-slate-200 rounded-lg p-3 space-y-1">
                <p className="text-[11px] font-medium text-slate-500">Ultimo report archiviato</p>
                {latestReport ? (
                  <>
                    <p className="font-semibold text-slate-900 truncate">{latestReport.title}</p>
                    <p className="font-mono tabular-nums text-slate-600">
                      {REPORT_TYPE_LABELS[latestReport.reportType]} ·{' '}
                      {formatPct(latestReport.netReturnPct)}
                    </p>
                    <p className="text-[11px] font-medium text-teal-700">
                      Esito: {REPORT_VERDICT_LABELS[latestReport.verdictStatus]}
                    </p>
                  </>
                ) : (
                  <p className="text-slate-500">
                    Nessun report salvato finora. Genera il primo report settimanale o mensile.
                  </p>
                )}
              </div>

              <div className="border border-slate-200 rounded-lg p-3 space-y-1">
                <p className="text-[11px] font-medium text-slate-500">Copertura 13F &amp; Insider</p>
                <p className="font-mono tabular-nums font-semibold text-slate-900">
                  {operatorSummary.totalCached} titoli in cache
                </p>
                <p className="text-slate-600 tabular-nums">
                  {operatorSummary.ok} completi · {operatorSummary.limited} parziali
                </p>
                <p className="text-[11px] text-slate-500 tabular-nums">
                  {operatorSummary.latestIso
                    ? `Agg. ${formatDateTimeIt(operatorSummary.latestIso)}`
                    : 'Aggiorna su richiesta nella scheda dedicata'}
                </p>
              </div>
            </div>
          </section>
        );

      case 'PERFORMANCE_CHARTS':
        return (
          <PerformanceCharts
            settings={settings}
            summary={summary}
            transactions={transactions}
            catalog={catalog}
            marketQuotes={marketQuotes}
            marketHistory={marketHistory}
            compact={isHalf}
          />
        );

      case 'OPEN_POSITIONS':
        return (
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 h-full">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Riepilogo posizioni aperte</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Valutazione aggiornata alle quotazioni di mercato in euro
                </p>
              </div>
              <div className="flex items-center gap-4 shrink-0">
                <button
                  type="button"
                  onClick={() => onNavigate('catalog')}
                  className="text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
                >
                  Catalogo
                </button>
                {summary.openPositions.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onNavigate('portfolio')}
                    className="text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap"
                  >
                    Vedi tutte
                  </button>
                )}
              </div>
            </div>

            {summary.openPositions.length === 0 ? (
              <div className="border border-dashed border-slate-200 rounded-lg p-6 text-center space-y-3">
                <p className="text-sm font-medium text-slate-900">
                  Nessuna posizione aperta nel portafoglio virtuale
                </p>
                <p className="text-xs text-slate-600 max-w-md mx-auto leading-relaxed">
                  Hai a disposizione{' '}
                  <span className="font-mono font-medium text-slate-900">
                    {formatEur(summary.cashEur)}
                  </span>{' '}
                  di liquidità virtuale. Scegli un prodotto dal Catalogo o registra manualmente la
                  prima operazione.
                </p>
                <button
                  type="button"
                  onClick={onOpenNewTrade}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors min-h-[40px]"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Registra prima operazione</span>
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {summary.openPositions.slice(0, 5).map((pos) => {
                  const isPosUp = pos.unrealizedPnlEur >= 0;
                  return (
                    <div
                      key={pos.symbolKey}
                      className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 truncate">
                          {pos.productName}
                        </p>
                        <p className="text-xs text-slate-500 font-mono tabular-nums">
                          {pos.ticker} · {ASSET_TYPE_SHORT[pos.assetType]} ·{' '}
                          {formatNumber(pos.quantity, 4)} quote · Peso{' '}
                          {formatNumber(pos.weightPct, 1)}%
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-sm font-mono tabular-nums font-medium text-slate-900">
                          {formatEur(pos.marketValueEur)}
                        </p>
                        <p
                          className={`text-xs font-mono tabular-nums ${
                            isPosUp ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {formatEur(pos.unrealizedPnlEur, true)} (
                          {formatPct(pos.unrealizedPnlPct)})
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        );

      case 'RECENT_TRANSACTIONS':
        return (
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 h-full">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Ultime operazioni</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Movimenti registrati sul conto virtuale
                </p>
              </div>
              {transactions.length > 0 && (
                <button
                  type="button"
                  onClick={() => onNavigate('transactions')}
                  className="text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap"
                >
                  Storico completo ({transactions.length})
                </button>
              )}
            </div>

            {recentTransactions.length === 0 ? (
              <div className="border border-dashed border-slate-200 rounded-lg p-6 text-center">
                <p className="text-xs text-slate-500">Nessuna operazione registrata finora.</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {recentTransactions.map((tx) => (
                  <div
                    key={tx.id}
                    className="py-2.5 first:pt-0 last:pb-0 flex items-start justify-between gap-3 text-xs min-w-0"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span
                          className={`font-medium whitespace-nowrap ${
                            tx.type === 'BUY' ? 'text-teal-700' : 'text-red-700'
                          }`}
                        >
                          {tx.type === 'BUY' ? 'Acquisto' : 'Vendita'}
                        </span>
                        <span className="font-mono font-semibold text-slate-900 whitespace-nowrap">
                          {tx.ticker}
                        </span>
                      </div>
                      <p className="text-slate-500 truncate">
                        {formatDateIt(tx.date)} · {formatNumber(tx.quantity, 4)} quote
                      </p>
                    </div>
                    <span className="font-mono tabular-nums font-semibold text-slate-900 shrink-0 whitespace-nowrap">
                      {formatEur(tx.quantity * tx.price * tx.fxRateToEur)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        );

      case 'NEWS_EVENTS':
        return (
          <section
            aria-label="Sintesi notizie ed eventi di mercato"
            className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Notizie chiave e prossimi appuntamenti
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Sintesi macro, geopolitica e calendario economico raccolti con ricerca live
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('news')}
                className="text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap shrink-0"
              >
                Apri Notizie ed Eventi
              </button>
            </div>

            {topNewsPreview.length === 0 && upcomingEventsPreview.length === 0 ? (
              <p className="text-xs text-slate-500">
                Nessuna notizia o evento ancora in cache. Avvia un aggiornamento dati oppure apri
                Notizie &amp; Eventi.
              </p>
            ) : (
              <div className={`grid grid-cols-1 ${isHalf ? '' : 'lg:grid-cols-2'} gap-5`}>
                <div className="space-y-2.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Notizie in evidenza
                  </p>
                  {topNewsPreview.length === 0 ? (
                    <p className="text-xs text-slate-500">Nessuna notizia in cache.</p>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {topNewsPreview.map((item) => (
                        <div key={item.id} className="py-2 first:pt-0 last:pb-0 space-y-0.5">
                          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 font-mono">
                            <span>{item.sourceName}</span>
                            <span>{formatDateIt(item.publishedDate)}</span>
                          </div>
                          <p className="text-xs font-medium text-slate-900 line-clamp-2">
                            {item.title}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-2.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Prossimi eventi in calendario
                  </p>
                  {upcomingEventsPreview.length === 0 ? (
                    <p className="text-xs text-slate-500">Nessun evento futuro in cache.</p>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {upcomingEventsPreview.map((ev) => (
                        <div key={ev.id} className="py-2 first:pt-0 last:pb-0 space-y-0.5">
                          <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                            <span className="text-slate-700 font-medium">
                              {formatDateIt(ev.eventDate)} · {ev.region}
                            </span>
                            <span
                              className={
                                ev.importance === 'ALTO'
                                  ? 'text-red-700 font-semibold'
                                  : 'text-slate-500'
                              }
                            >
                              {ev.importance}
                            </span>
                          </div>
                          <p className="text-xs font-medium text-slate-900 line-clamp-1">
                            {ev.title}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>
        );
    }
  };

  return (
    <div className="space-y-5">
      {/* Barra personalizzazione dashboard */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <span className="font-medium text-slate-700">
            Layout: {DASHBOARD_PRESET_LABELS[presetName]}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">
            {visibleWidgets.length} di {widgets.length} widget visibili
          </span>
          {savingLayout && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-teal-700 font-medium">Salvataggio...</span>
            </>
          )}
          {!savingLayout && savedNotice && (
            <>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                <Check className="w-3.5 h-3.5" />
                <span>Salvato su Firestore</span>
              </span>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {editMode && (
            <button
              type="button"
              onClick={handleResetDefault}
              disabled={savingLayout}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 min-h-[38px]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Ripristina predefinito</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setEditMode((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[38px] ${
              editMode
                ? 'bg-slate-900 text-white hover:bg-slate-800'
                : 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-50'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>{editMode ? 'Fine modifica' : 'Personalizza dashboard'}</span>
          </button>
        </div>
      </div>

      {layoutError && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
          {layoutError}
        </div>
      )}

      {/* Pannello controlli modifica layout (visibile solo in Edit Mode) */}
      {editMode && (
        <section
          aria-label="Controlli personalizzazione dashboard"
          className="bg-white border border-teal-200 rounded-xl p-4 space-y-4"
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Modalità personalizzazione attiva
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Trascina i widget per riordinarli oppure usa i pulsanti Su / Giù, cambia
                l&rsquo;ampiezza (1 o 2 colonne) e scegli quali riquadri mostrare. Ogni modifica si
                salva automaticamente.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              {(['DEFAULT', 'OPERATIVE', 'ANALYST'] as const).map((presetKey) => (
                <button
                  key={presetKey}
                  type="button"
                  onClick={() => handleApplyPreset(presetKey)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                    presetName === presetKey
                      ? 'bg-teal-50 text-teal-800 border-teal-300'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {DASHBOARD_PRESET_LABELS[presetKey]}
                </button>
              ))}
            </div>
          </div>

          {hiddenWidgets.length > 0 && (
            <div className="pt-3 border-t border-slate-100 space-y-2">
              <p className="text-xs font-medium text-slate-700">
                Widget nascosti ({hiddenWidgets.length}) — clicca per ripristinarli:
              </p>
              <div className="flex flex-wrap gap-2">
                {hiddenWidgets.map((hw) => {
                  const meta = DASHBOARD_WIDGET_MAP[hw.id];
                  return (
                    <button
                      key={hw.id}
                      type="button"
                      onClick={() => handleToggleVisibility(hw.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-teal-50 hover:border-teal-300 hover:text-teal-800 transition-colors"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>{meta.title}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      {cryptoHighImpactAlerts.length > 0 && (
        <section
          aria-label="Allarmi cripto ad alto impatto"
          className="bg-amber-50/90 border border-amber-300 rounded-xl p-4 space-y-2.5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
              <h2 className="text-xs sm:text-sm font-semibold text-amber-950">
                Allarmi Notizie Cripto ad Alto Impatto ({cryptoHighImpactAlerts.length})
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('crypto_news')}
              className="text-xs font-semibold text-amber-800 hover:text-amber-950 underline self-start sm:self-auto"
            >
              Vai a Notizie &amp; Eventi Crypto
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {cryptoHighImpactAlerts.slice(0, 2).map((ca) => (
              <div
                key={ca.id}
                className="bg-white border border-amber-200 rounded-lg p-3 space-y-1 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] font-mono">
                  <span className="text-slate-600">
                    {ca.sourceName} · {formatDateIt(ca.publishedDate)}
                  </span>
                  <span
                    className={`font-semibold ${
                      ca.sentiment === 'NEGATIVO'
                        ? 'text-red-700'
                        : ca.sentiment === 'POSITIVO'
                          ? 'text-emerald-700'
                          : 'text-slate-700'
                    }`}
                  >
                    {ca.isUnconfirmed ? 'INDISCREZIONE' : ca.sentiment}
                  </span>
                </div>
                <p className="font-semibold text-slate-900 line-clamp-1">{ca.title}</p>
                <p className="text-slate-600 line-clamp-2">{ca.impactSummary}</p>
                {(ca.exposedPositions.length > 0 || ca.exposedCatalog.length > 0) && (
                  <p className="text-[11px] font-mono text-amber-800">
                    {ca.exposedPositions.length > 0
                      ? `Posizioni esposte: ${ca.exposedPositions.join(', ')}`
                      : `Catalogo interessato: ${ca.exposedCatalog.join(', ')}`}
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Griglia 2 colonne personalizzabile */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {visibleWidgets.map((widget, index) => {
          const meta = DASHBOARD_WIDGET_MAP[widget.id];
          const isFull = widget.span === 'FULL';
          const isDragging = draggedId === widget.id;
          const isDropTarget = dragOverId === widget.id && draggedId !== widget.id;

          return (
            <div
              key={widget.id}
              draggable={editMode}
              onDragStart={(e) => {
                if (!editMode) return;
                setDraggedId(widget.id);
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', widget.id);
              }}
              onDragOver={(e) => {
                if (!editMode) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (dragOverId !== widget.id) {
                  setDragOverId(widget.id);
                }
              }}
              onDragLeave={() => {
                if (dragOverId === widget.id) {
                  setDragOverId(null);
                }
              }}
              onDrop={(e) => {
                if (!editMode) return;
                e.preventDefault();
                handleDropOnWidget(widget.id);
              }}
              onDragEnd={() => {
                setDraggedId(null);
                setDragOverId(null);
              }}
              className={`min-w-0 ${isFull ? 'lg:col-span-2' : 'lg:col-span-1'} ${
                editMode
                  ? `rounded-xl p-2 border border-dashed transition-all ${
                      isDropTarget
                        ? 'border-teal-600 bg-teal-50/40 ring-2 ring-teal-500/40'
                        : isDragging
                          ? 'border-slate-400 opacity-60 bg-slate-50'
                          : 'border-slate-300 bg-slate-50/60 cursor-grab active:cursor-grabbing'
                    }`
                  : ''
              }`}
            >
              {editMode && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-2 pb-2 mb-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <GripVertical className="w-4 h-4 text-slate-400 shrink-0" />
                    <span className="text-xs font-semibold text-slate-800 truncate">
                      {meta.title}
                    </span>
                    <span className="text-[11px] font-mono text-slate-400 hidden sm:inline">
                      ({isFull ? '2 col.' : '1 col.'})
                    </span>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleMoveStep(widget.id, -1)}
                      disabled={index === 0}
                      title="Sposta prima"
                      aria-label={`Sposta prima ${meta.title}`}
                      className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-white rounded-md border border-transparent hover:border-slate-200 disabled:opacity-30 transition-colors"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveStep(widget.id, 1)}
                      disabled={index === visibleWidgets.length - 1}
                      title="Sposta dopo"
                      aria-label={`Sposta dopo ${meta.title}`}
                      className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-white rounded-md border border-transparent hover:border-slate-200 disabled:opacity-30 transition-colors"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleSpan(widget.id)}
                      title={isFull ? 'Riduci a 1 colonna' : 'Espandi a 2 colonne'}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 transition-colors whitespace-nowrap"
                    >
                      {isFull ? (
                        <Columns2 className="w-3 h-3" />
                      ) : (
                        <Maximize2 className="w-3 h-3" />
                      )}
                      <span>{isFull ? '1 col.' : '2 col.'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleVisibility(widget.id)}
                      title="Nascondi widget"
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:text-red-700 hover:border-red-200 hover:bg-red-50 transition-colors whitespace-nowrap"
                    >
                      <EyeOff className="w-3 h-3" />
                      <span className="hidden sm:inline">Nascondi</span>
                    </button>
                  </div>
                </div>
              )}

              {renderWidgetBody(widget)}
            </div>
          );
        })}
      </div>
    </div>
  );
};
