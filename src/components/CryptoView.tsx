import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Bot,
  Calendar,
  CheckCircle2,
  Clock,
  Coins,
  Compass,
  Database,
  Download,
  ExternalLink,
  FlaskConical,
  History,
  LineChart as LineChartIcon,
  Newspaper,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  ShieldAlert,
  Sparkles,
  Square,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  buildCryptoPortfolioCurve,
  CryptoHighImpactAlert,
  formatCryptoQuantity,
  formatCryptoSupply,
  formatCryptoUnitPriceEur,
  generateCryptoStrategySuggestions,
  getCryptoAssetRiskLevel,
  normalizeCryptoBaseCode,
  normalizeCryptoSymbol,
  runCryptoBacktest,
} from '../lib/cryptoEngine';
import {
  formatDateIt,
  formatDateTimeIt,
  formatEur,
  formatNumber,
  formatPct,
  getTodayIsoDate,
} from '../lib/portfolioEngine';
import {
  CryptoHistoryBackfillProgress,
  fetchTopCryptoCandidatesApi,
  getCryptoMissingHistoryAssets,
  INITIAL_CRYPTO_BACKFILL_PROGRESS,
  searchCryptoCandidatesApi,
} from '../services/cryptoRefreshService';
import { INITIAL_CRYPTO_CATALOG } from '../data/initialCryptoCatalog';
import {
  CRYPTO_CATEGORY_LABELS,
  CRYPTO_CYCLE_LABELS,
  CRYPTO_NEWS_CATEGORY_LABELS,
  CRYPTO_NEWS_HORIZON_LABELS,
  CRYPTO_NEWS_RELIABILITY_LABELS,
  CRYPTO_NEWS_TOPIC_LABELS,
  CRYPTO_NEWS_TYPE_LABELS,
  CRYPTO_PROVIDER_LABELS,
  CRYPTO_RISK_LEVEL_LABELS,
  CRYPTO_SELECTABLE_CATEGORIES,
  CRYPTO_TIER_LABELS,
  CryptoAsset,
  CryptoAssetInput,
  CryptoBacktestHorizon,
  CryptoBacktestMode,
  CryptoBacktestRebalance,
  CryptoCategory,
  CryptoDataProviderPreference,
  CryptoHistorySeries,
  CryptoMarketPulse,
  CryptoNewsCategory,
  CryptoNewsItem,
  CryptoNewsMetaConfig,
  CryptoNewsReliability,
  CryptoNewsTopic,
  CryptoOpenPosition,
  CryptoPortfolioSettings,
  CryptoPortfolioSummary,
  CryptoPrefillTrade,
  CryptoProviderHealthStatus,
  CryptoQuote,
  CryptoRiskLevel,
  CryptoRiskProfile,
  CryptoRiskTier,
  CryptoRssSourceConfig,
  CryptoRssSourceHealthStatus,
  CryptoSearchCandidate,
  CryptoStrategySuggestion,
  CryptoStrategySuggestionRecord,
  CryptoTechnicalAnalysis,
  CryptoTransaction,
  DEFAULT_CRYPTO_RSS_SOURCES,
  DEFAULT_GEMINI_DAILY_LIMIT,
  GeminiQuotaRecord,
} from '../types/crypto';
import {
  EVENT_TYPE_LABELS,
  MacroContext,
  MarketEventItem,
  PORTFOLIO_DESCRIPTORS,
  PortfolioSettings,
  RefreshProgressState,
} from '../types/portfolio';
import { ResetTargetScope, UnifiedResetOptions } from '../services/firestoreReset';
import { CryptoMacroAlertsView } from './CryptoMacroAlertsView';
import { CryptoTransactionsView } from './CryptoTransactionsView';
import { CryptoTreemap } from './CryptoTreemap';
import { ResetExperimentCard } from './ResetExperimentCard';

export type CryptoSubTab =
  | 'portfolio'
  | 'strategy'
  | 'backtest'
  | 'analysis'
  | 'news'
  | 'macro'
  | 'catalog'
  | 'transactions'
  | 'settings';

interface CryptoViewProps {
  controlledSubTab?: CryptoSubTab;
  onSubTabChange?: (tab: CryptoSubTab) => void;
  onOpenTitoliStrategy?: () => void;
  settings: CryptoPortfolioSettings;
  titoliSettings: PortfolioSettings;
  summary: CryptoPortfolioSummary;
  catalog: CryptoAsset[];
  transactions: CryptoTransaction[];
  quotes: CryptoQuote[];
  historySeries: CryptoHistorySeries[];
  pulse: CryptoMarketPulse | null;
  macroContext?: MacroContext | null;
  marketEvents?: MarketEventItem[];
  news: CryptoNewsItem[];
  newsMeta?: CryptoNewsMetaConfig | null;
  geminiQuota?: GeminiQuotaRecord | null;
  newsBaselineMs?: number;
  highImpactAlerts?: CryptoHighImpactAlert[];
  newsSyncing?: boolean;
  newsSyncNotice?: string;
  technicalBySymbol: Record<string, CryptoTechnicalAnalysis>;
  strategyRecords: CryptoStrategySuggestionRecord[];
  refreshProgress: RefreshProgressState;
  backfillProgress?: CryptoHistoryBackfillProgress;
  onRefreshCrypto: () => void;
  onBackfillMissingHistories?: () => void;
  onStopBackfillMissingHistories?: () => void;
  onSyncCryptoNews?: (useAi: boolean) => Promise<void>;
  onUpdateNewsSources?: (sources: CryptoRssSourceConfig[]) => Promise<void>;
  onOpenTrade: (prefill?: CryptoPrefillTrade | null) => void;
  onApplySuggestion: (sug: CryptoStrategySuggestion) => void;
  onIgnoreSuggestion: (sug: CryptoStrategySuggestion, note: string) => Promise<void>;
  onRestoreSuggestion: (record: CryptoStrategySuggestionRecord) => Promise<void>;
  onEditTransaction: (tx: CryptoTransaction) => void;
  onDeleteTransaction: (txId: string) => Promise<void>;
  onUpdateSettings: (
    updates: Omit<CryptoPortfolioSettings, 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onToggleCatalogFlag: (
    assetId: string,
    updates: Partial<
      Pick<CryptoAsset, 'active' | 'inWatchlist' | 'category' | 'riskLevel' | 'riskTier'>
    >
  ) => Promise<void>;
  onUpsertCatalogAsset: (input: CryptoAssetInput) => Promise<void>;
  onBatchUpsertCatalogAssets?: (inputs: CryptoAssetInput[]) => Promise<number>;
  onSyncBuiltInCatalog?: () => Promise<number>;
  onActivateAllCatalogAssets?: () => Promise<number>;
  onDeleteCatalogAsset?: (assetId: string) => Promise<void>;
  onRefreshSingleCrypto?: (
    asset: Pick<CryptoAsset, 'symbol' | 'baseCode' | 'coingeckoId'>
  ) => Promise<{ okQuote: boolean; okHistory: boolean; warnings: string[] }>;
  onDownloadBackup: (target: ResetTargetScope) => void;
  onResetUnified: (options: Omit<UnifiedResetOptions, 'userId'>) => Promise<void>;
  onExportExcel?: () => void;
  onAskAssistant?: (prompt?: string) => void;
}

const SUB_TABS: Array<{ id: CryptoSubTab; label: string }> = [
  { id: 'portfolio', label: 'Portafoglio' },
  { id: 'strategy', label: 'Strategia' },
  { id: 'backtest', label: 'Backtest' },
  { id: 'analysis', label: 'Analisi' },
  { id: 'news', label: 'Notizie & Eventi' },
  { id: 'macro', label: 'Macro & Allarmi' },
  { id: 'catalog', label: 'Catalogo Crypto' },
  { id: 'transactions', label: 'Operazioni Crypto' },
  { id: 'settings', label: 'Regole Conto' },
];

export const CryptoView: React.FC<CryptoViewProps> = ({
  settings,
  titoliSettings,
  summary,
  catalog,
  transactions,
  quotes,
  historySeries,
  pulse,
  macroContext = null,
  marketEvents = [],
  news,
  newsMeta = null,
  geminiQuota = null,
  newsBaselineMs = 0,
  highImpactAlerts = [],
  newsSyncing = false,
  newsSyncNotice = '',
  technicalBySymbol,
  strategyRecords,
  refreshProgress,
  backfillProgress = INITIAL_CRYPTO_BACKFILL_PROGRESS,
  onRefreshCrypto,
  onBackfillMissingHistories,
  onStopBackfillMissingHistories,
  onSyncCryptoNews,
  onUpdateNewsSources,
  onOpenTrade,
  onApplySuggestion,
  onIgnoreSuggestion,
  onRestoreSuggestion,
  onEditTransaction,
  onDeleteTransaction,
  onUpdateSettings,
  onToggleCatalogFlag,
  onUpsertCatalogAsset,
  onBatchUpsertCatalogAssets,
  onSyncBuiltInCatalog,
  onActivateAllCatalogAssets,
  onDeleteCatalogAsset,
  onRefreshSingleCrypto,
  onDownloadBackup,
  onResetUnified,
  onExportExcel,
  onAskAssistant,
  controlledSubTab,
  onSubTabChange,
  onOpenTitoliStrategy,
}) => {
  const [internalSubTab, setInternalSubTab] = useState<CryptoSubTab>('portfolio');
  const subTab = controlledSubTab ?? internalSubTab;
  const setSubTab = (next: CryptoSubTab) => {
    setInternalSubTab(next);
    onSubTabChange?.(next);
  };
  const [selectedSymbol, setSelectedSymbol] = useState<string>('BTC-EUR');

  // Backtest state
  const [btMode, setBtMode] = useState<CryptoBacktestMode>('REBALANCE_HOLD');
  const [btHorizon, setBtHorizon] = useState<CryptoBacktestHorizon>('1Y');
  const [btRebalance, setBtRebalance] = useState<CryptoBacktestRebalance>('MONTHLY');
  const [btStopLoss, setBtStopLoss] = useState(18);
  const [btMinCash, setBtMinCash] = useState(15);
  const [btChartMode, setBtChartMode] = useState<'BASE100' | 'EUR' | 'DRAWDOWN'>('BASE100');
  const [btAddSymbol, setBtAddSymbol] = useState<string>('');
  const [btAllocs, setBtAllocs] = useState<Array<{ symbol: string; weightPct: number }>>([
    { symbol: 'BTC-EUR', weightPct: 45 },
    { symbol: 'ETH-EUR', weightPct: 30 },
    { symbol: 'SOL-EUR', weightPct: 15 },
    { symbol: 'LINK-EUR', weightPct: 10 },
  ]);

  // News & Events filters & custom RSS form
  const [newsCoinFilter, setNewsCoinFilter] = useState<string>('ALL');
  const [newsTopicFilter, setNewsTopicFilter] = useState<CryptoNewsTopic | 'ALL'>('ALL');
  const [newsCategoryFilter, setNewsCategoryFilter] = useState<CryptoNewsCategory | 'ALL'>('ALL');
  const [newsSentimentFilter, setNewsSentimentFilter] = useState<
    'ALL' | 'POSITIVO' | 'NEUTRALE' | 'NEGATIVO'
  >('ALL');
  const [newsPeriodFilter, setNewsPeriodFilter] = useState<'ALL' | '24H' | '7D' | '30D'>('ALL');
  const [newsScopeFilter, setNewsScopeFilter] = useState<'ALL' | 'CONFIRMED' | 'HELD'>('ALL');
  const [cryptoEventFilter, setCryptoEventFilter] = useState<'ALL' | 'MACRO' | 'CRYPTO' | 'HIGH'>('ALL');
  const [includeRecentPastEvents, setIncludeRecentPastEvents] = useState(false);
  const [customFeedName, setCustomFeedName] = useState('');
  const [customFeedUrl, setCustomFeedUrl] = useState('');
  const [customFeedReliability, setCustomFeedReliability] =
    useState<CryptoNewsReliability>('MEDIA');
  const [customFeedError, setCustomFeedError] = useState('');
  const [savingSources, setSavingSources] = useState(false);

  // Strategy & Analysis controls
  const [strategyFilter, setStrategyFilter] = useState<'ALL' | 'BUY_SIDE' | 'SELL_SIDE'>('ALL');
  const [universeSearch, setUniverseSearch] = useState('');
  const [showBollingerOnChart, setShowBollingerOnChart] = useState(true);
  const [showSmaOnChart, setShowSmaOnChart] = useState(true);
  const [analysisTimeframe, setAnalysisTimeframe] = useState<'1M' | '3M' | '6M' | '1Y'>('6M');
  const [analysisSearch, setAnalysisSearch] = useState('');
  const [analysisTableFilter, setAnalysisTableFilter] = useState<'ALL' | 'WITH_HISTORY' | 'ACTIVE' | 'MISSING'>('ALL');
  const [analysisTableCat, setAnalysisTableCat] = useState<'ALL' | CryptoCategory>('ALL');
  const [refreshingSingleSym, setRefreshingSingleSym] = useState<string | null>(null);
  const [singleAnalysisWarnings, setSingleAnalysisWarnings] = useState<string[]>([]);
  const autoFetchedAnalysisRef = useRef<Set<string>>(new Set());

  // Search & filter crypto catalog
  const [catalogCategoryFilter, setCatalogCategoryFilter] = useState<
    'ALL' | 'WATCHLIST' | CryptoCategory
  >('ALL');
  const [catalogOnlyActive, setCatalogOnlyActive] = useState(false);
  const [catalogRiskFilter, setCatalogRiskFilter] = useState<'ALL' | CryptoRiskLevel>('ALL');
  const [catalogLocalSearch, setCatalogLocalSearch] = useState('');
  const [addCategory, setAddCategory] = useState<CryptoCategory>('ALT');
  const [addRiskLevel, setAddRiskLevel] = useState<CryptoRiskLevel>('ALTO');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchResults, setSearchResults] = useState<CryptoSearchCandidate[]>([]);
  const [searchError, setSearchError] = useState('');
  const [addingCode, setAddingCode] = useState('');

  // Top market-cap discovery + manual coin addition
  const [topLoading, setTopLoading] = useState(false);
  const [topResults, setTopResults] = useState<CryptoSearchCandidate[]>([]);
  const [topError, setTopError] = useState('');
  const [importingTop, setImportingTop] = useState(false);
  const [topImportNotice, setTopImportNotice] = useState('');
  const [showManualAdd, setShowManualAdd] = useState(false);
  const [manualSymbol, setManualSymbol] = useState('');
  const [manualName, setManualName] = useState('');
  const [manualCoingeckoId, setManualCoingeckoId] = useState('');
  const [manualCategory, setManualCategory] = useState<CryptoCategory>('ALT');
  const [manualRiskLevel, setManualRiskLevel] = useState<CryptoRiskLevel>('ALTO');
  const [manualActive, setManualActive] = useState(true);
  const [manualWatchlist, setManualWatchlist] = useState(false);
  const [manualNote, setManualNote] = useState('');
  const [manualError, setManualError] = useState('');
  const [manualSaving, setManualSaving] = useState(false);
  const [confirmDeleteAssetId, setConfirmDeleteAssetId] = useState<string | null>(null);
  const [deletingAssetId, setDeletingAssetId] = useState<string | null>(null);
  const [syncingBuiltIn, setSyncingBuiltIn] = useState(false);
  const [activatingAll, setActivatingAll] = useState(false);
  const [builtInSyncNotice, setBuiltInSyncNotice] = useState('');

  // Settings form state
  const [formInitialCap, setFormInitialCap] = useState(String(settings.initialCapital));
  const [formFeePct, setFormFeePct] = useState(String(settings.tradingFeePct));
  const [formMaxAsset, setFormMaxAsset] = useState(String(settings.maxSingleAssetPct));
  const [formMinCore, setFormMinCore] = useState(String(settings.minBtcEthCorePct));
  const [formMinCash, setFormMinCash] = useState(String(settings.minStableCashPct));
  const [formStopLoss, setFormStopLoss] = useState(String(settings.defaultStopLossPct));
  const [formTakeProfit, setFormTakeProfit] = useState(String(settings.defaultTakeProfitPct));
  const [formMinPos, setFormMinPos] = useState(String(settings.minPositions));
  const [formProvider, setFormProvider] = useState<CryptoDataProviderPreference>(
    settings.preferredProvider || 'AUTO'
  );
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsMsg, setSettingsMsg] = useState('');
  const [ignoringKey, setIgnoringKey] = useState<string | null>(null);
  const [ignoreNote, setIgnoreNote] = useState('');
  const [busySugKey, setBusySugKey] = useState<string | null>(null);
  const [historyFilter, setHistoryFilter] = useState<'ALL' | 'APPLIED' | 'IGNORED'>('ALL');

  useEffect(() => {
    setFormInitialCap(String(settings.initialCapital));
    setFormFeePct(String(settings.tradingFeePct));
    setFormMaxAsset(String(settings.maxSingleAssetPct));
    setFormMinCore(String(settings.minBtcEthCorePct));
    setFormMinCash(String(settings.minStableCashPct));
    setFormStopLoss(String(settings.defaultStopLossPct));
    setFormTakeProfit(String(settings.defaultTakeProfitPct));
    setFormMinPos(String(settings.minPositions));
    setFormProvider(settings.preferredProvider || 'AUTO');
  }, [settings]);

  const quoteBySym = useMemo(() => {
    const m = new Map<string, CryptoQuote>();
    for (const q of quotes) m.set(normalizeCryptoSymbol(q.symbolKey), q);
    return m;
  }, [quotes]);

  const latestQuoteMeta = useMemo(() => {
    let latest: CryptoQuote | null = null;
    for (const q of quotes) {
      if (!latest || q.fetchedAtMs > latest.fetchedAtMs) {
        latest = q;
      }
    }
    return latest;
  }, [quotes]);

  const normalizeCatalogGroupCategory = (cat: CryptoCategory): CryptoCategory => {
    if (cat === 'LAYER1') return 'SMART_CONTRACT';
    if (cat === 'LAYER2' || cat === 'DEFI' || cat === 'AI_DATA') return 'INFRA';
    return cat;
  };

  const catalogStats = useMemo(() => {
    const activeCount = catalog.filter((a) => a.active).length;
    const watchlistCount = catalog.filter((a) => a.inWatchlist).length;
    const liveQuotesCount = catalog.filter((a) => {
      const q = quoteBySym.get(normalizeCryptoSymbol(a.symbol));
      return Boolean(q && q.priceEur > 0);
    }).length;
    const categoriesCount = new Set(
      catalog.map((a) => normalizeCatalogGroupCategory(a.category))
    ).size;
    return { activeCount, watchlistCount, liveQuotesCount, categoriesCount };
  }, [catalog, quoteBySym]);

  const missingBuiltInCatalogCount = useMemo(() => {
    const existingSymbols = new Set(catalog.map((a) => normalizeCryptoSymbol(a.symbol)));
    const existingBases = new Set(catalog.map((a) => normalizeCryptoBaseCode(a.baseCode)));
    return INITIAL_CRYPTO_CATALOG.filter((item) => {
      const sym = normalizeCryptoSymbol(item.symbol);
      const base = normalizeCryptoBaseCode(item.baseCode);
      return !existingSymbols.has(sym) && !existingBases.has(base);
    }).length;
  }, [catalog]);

  const missingHistoryAssets = useMemo(
    () => getCryptoMissingHistoryAssets(catalog, historySeries, summary.openPositions),
    [catalog, historySeries, summary.openPositions]
  );

  const backfillPct =
    backfillProgress.totalCount > 0
      ? Math.min(
          100,
          Math.round((backfillProgress.completedCount / backfillProgress.totalCount) * 100)
        )
      : 0;

  const filteredCatalog = useMemo(() => {
    const q = catalogLocalSearch.trim().toLowerCase();
    return catalog.filter((a) => {
      if (catalogOnlyActive && !a.active) return false;
      if (catalogCategoryFilter === 'WATCHLIST' && !a.inWatchlist) return false;
      if (
        catalogCategoryFilter !== 'ALL' &&
        catalogCategoryFilter !== 'WATCHLIST' &&
        normalizeCatalogGroupCategory(a.category) !== catalogCategoryFilter
      ) {
        return false;
      }
      if (catalogRiskFilter !== 'ALL' && getCryptoAssetRiskLevel(a) !== catalogRiskFilter) {
        return false;
      }
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.baseCode.toLowerCase().includes(q) ||
        a.symbol.toLowerCase().includes(q) ||
        a.coingeckoId.toLowerCase().includes(q) ||
        CRYPTO_CATEGORY_LABELS[a.category].toLowerCase().includes(q)
      );
    });
  }, [
    catalog,
    catalogCategoryFilter,
    catalogOnlyActive,
    catalogRiskFilter,
    catalogLocalSearch,
  ]);

  const strategyOutput = useMemo(
    () =>
      generateCryptoStrategySuggestions({
        settings,
        summary,
        catalog,
        quotes,
        technicalBySymbol,
        pulse,
        news,
        riskProfile: settings.riskProfile,
        existingRecords: strategyRecords,
      }),
    [settings, summary, catalog, quotes, technicalBySymbol, pulse, news, strategyRecords]
  );

  const completedHistory = useMemo(
    () =>
      strategyRecords
        .filter((r) => {
          if (r.status === 'PENDING') return false;
          if (historyFilter === 'ALL') return true;
          return r.status === historyFilter;
        })
        .sort((a, b) => (b.decidedAtMs || b.createdAtMs) - (a.decidedAtMs || a.createdAtMs)),
    [strategyRecords, historyFilter]
  );

  const curveData = useMemo(
    () =>
      buildCryptoPortfolioCurve({
        settings,
        transactions,
        historySeries,
        quotes,
      }),
    [settings, transactions, historySeries, quotes]
  );

  const selectedSymNormalized = normalizeCryptoSymbol(selectedSymbol);
  const selectedTech = technicalBySymbol[selectedSymNormalized];
  const selectedAsset = useMemo(
    () => catalog.find((c) => normalizeCryptoSymbol(c.symbol) === selectedSymNormalized) || null,
    [catalog, selectedSymNormalized]
  );
  const selectedQuote = quoteBySym.get(selectedSymNormalized) || null;
  const selectedHistorySeries = useMemo(
    () => historySeries.find((h) => normalizeCryptoSymbol(h.symbolKey) === selectedSymNormalized) || null,
    [historySeries, selectedSymNormalized]
  );
  const selectedChartSeries = useMemo(() => {
    if (!selectedTech) return [];
    const maxBars =
      analysisTimeframe === '1M'
        ? 30
        : analysisTimeframe === '3M'
          ? 90
          : analysisTimeframe === '6M'
            ? 180
            : 365;
    return selectedTech.series.slice(-maxBars);
  }, [selectedTech, analysisTimeframe]);

  const analysisSelectableAssets = useMemo(() => {
    const posSet = new Set(summary.openPositions.map((p) => normalizeCryptoSymbol(p.symbolKey)));
    const q = analysisSearch.trim().toLowerCase();
    const list = catalog.filter((c) => {
      if (!q) return true;
      return (
        c.baseCode.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        c.symbol.toLowerCase().includes(q) ||
        c.coingeckoId.toLowerCase().includes(q)
      );
    });
    return {
      positions: list.filter((c) => posSet.has(normalizeCryptoSymbol(c.symbol))),
      watchlist: list.filter((c) => !posSet.has(normalizeCryptoSymbol(c.symbol)) && c.inWatchlist),
      activeRest: list.filter(
        (c) => !posSet.has(normalizeCryptoSymbol(c.symbol)) && !c.inWatchlist && c.active
      ),
      extendedCatalog: list.filter(
        (c) => !posSet.has(normalizeCryptoSymbol(c.symbol)) && !c.inWatchlist && !c.active
      ),
    };
  }, [catalog, summary.openPositions, analysisSearch]);

  const analysisScreeningRows = useMemo(() => {
    const q = analysisSearch.trim().toLowerCase();
    return catalog
      .filter((asset) => {
        const sym = normalizeCryptoSymbol(asset.symbol);
        const tech = technicalBySymbol[sym];
        const hasHistory = Boolean(tech && tech.barsCount >= 15);
        if (analysisTableFilter === 'WITH_HISTORY' && !hasHistory) return false;
        if (analysisTableFilter === 'ACTIVE' && !asset.active) return false;
        if (analysisTableFilter === 'MISSING' && hasHistory) return false;
        if (
          analysisTableCat !== 'ALL' &&
          normalizeCatalogGroupCategory(asset.category) !== analysisTableCat
        ) {
          return false;
        }
        if (!q) return true;
        return (
          asset.baseCode.toLowerCase().includes(q) ||
          asset.name.toLowerCase().includes(q) ||
          asset.symbol.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const symA = normalizeCryptoSymbol(a.symbol);
        const symB = normalizeCryptoSymbol(b.symbol);
        const aHeld = summary.openPositions.some((p) => p.symbolKey === symA) ? 1 : 0;
        const bHeld = summary.openPositions.some((p) => p.symbolKey === symB) ? 1 : 0;
        if (aHeld !== bHeld) return bHeld - aHeld;
        const aScore = technicalBySymbol[symA]?.technicalScore ?? -1;
        const bScore = technicalBySymbol[symB]?.technicalScore ?? -1;
        if (aScore !== bScore) return bScore - aScore;
        return a.baseCode.localeCompare(b.baseCode);
      });
  }, [catalog, technicalBySymbol, analysisSearch, analysisTableFilter, analysisTableCat, summary.openPositions]);

  // Auto-load 365d history once when opening a newly added crypto missing historical bars in Analisi
  useEffect(() => {
    if (subTab !== 'analysis' || !selectedAsset || !onRefreshSingleCrypto) return;
    const sym = normalizeCryptoSymbol(selectedAsset.symbol);
    const hasBars = (selectedHistorySeries?.bars.length || 0) >= 15;
    if (hasBars) return;
    if (autoFetchedAnalysisRef.current.has(sym) || refreshingSingleSym) return;
    autoFetchedAnalysisRef.current.add(sym);
    setRefreshingSingleSym(sym);
    setSingleAnalysisWarnings([]);
    void onRefreshSingleCrypto(selectedAsset)
      .then((res) => {
        if (res.warnings.length > 0) {
          setSingleAnalysisWarnings(res.warnings);
        }
      })
      .catch(() => {})
      .finally(() => {
        setRefreshingSingleSym((cur) => (cur === sym ? null : cur));
      });
  }, [subTab, selectedAsset, selectedHistorySeries, onRefreshSingleCrypto, refreshingSingleSym]);

  const filteredSuggestions = useMemo(() => {
    if (strategyFilter === 'BUY_SIDE') {
      return strategyOutput.suggestions.filter((s) => s.action === 'BUY' || s.action === 'INCREASE');
    }
    if (strategyFilter === 'SELL_SIDE') {
      return strategyOutput.suggestions.filter(
        (s) => s.action === 'SELL' || s.action === 'REDUCE'
      );
    }
    return strategyOutput.suggestions;
  }, [strategyOutput.suggestions, strategyFilter]);

  const filteredUniverse = useMemo(() => {
    const q = universeSearch.trim().toLowerCase();
    if (!q) return strategyOutput.candidates;
    return strategyOutput.candidates.filter(
      (c) =>
        c.baseCode.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        CRYPTO_CATEGORY_LABELS[c.category].toLowerCase().includes(q)
    );
  }, [strategyOutput.candidates, universeSearch]);

  const activeProfileWeights =
    settings.riskProfile === 'PRUDENTE'
      ? { tech: 25, cycle: 30, structure: 30, news: 15 }
      : settings.riskProfile === 'DINAMICO'
        ? { tech: 40, cycle: 25, structure: 15, news: 20 }
        : { tech: 33, cycle: 27, structure: 23, news: 17 };

  const backtestResult = useMemo(
    () =>
      runCryptoBacktest({
        config: {
          mode: btMode,
          horizon: btHorizon,
          rebalance: btRebalance,
          initialCapital: settings.initialCapital,
          minCashPct: btMinCash,
          feePct: settings.tradingFeePct,
          stopLossPct: btStopLoss,
          allocations: btAllocs,
        },
        historySeries,
      }),
    [btMode, btHorizon, btRebalance, settings.initialCapital, btMinCash, settings.tradingFeePct, btStopLoss, btAllocs, historySeries]
  );

  const heldBaseCodes = useMemo(
    () => new Set(summary.openPositions.map((p) => normalizeCryptoBaseCode(p.baseCode))),
    [summary.openPositions]
  );

  const newsCoinOptions = useMemo(() => {
    const set = new Set<string>();
    for (const a of catalog) {
      if (a.baseCode) set.add(normalizeCryptoBaseCode(a.baseCode));
    }
    for (const n of news) {
      for (const rel of n.relatedAssets || []) {
        const code = normalizeCryptoBaseCode(rel);
        if (code) set.add(code);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [catalog, news]);

  const effectiveRssSources = useMemo(
    () =>
      newsMeta?.sources && newsMeta.sources.length > 0
        ? newsMeta.sources
        : DEFAULT_CRYPTO_RSS_SOURCES,
    [newsMeta?.sources]
  );

  const rssStatusById = useMemo(() => {
    const map = new Map<string, (typeof newsMeta extends null | undefined ? never : NonNullable<CryptoNewsMetaConfig['sourceStatuses']>[number])>();
    for (const st of newsMeta?.sourceStatuses || []) {
      map.set(st.sourceId, st);
    }
    return map;
  }, [newsMeta?.sourceStatuses]);

  const effectiveSinceMs = newsBaselineMs || newsMeta?.previousOpenedAtMs || 0;

  const newSinceLastOpenStats = useMemo(() => {
    const recent = news.filter((n) => {
      if (effectiveSinceMs <= 0) return true;
      const ts = n.publishedAtMs || n.fetchedAtMs || 0;
      return ts > effectiveSinceMs;
    });
    const highImpact = recent.filter((n) => n.impactLevel === 'ALTO').length;
    const heldImpacted = new Set<string>();
    for (const item of recent) {
      for (const rel of item.relatedAssets || []) {
        const code = normalizeCryptoBaseCode(rel);
        if (heldBaseCodes.has(code)) heldImpacted.add(code);
      }
    }
    return {
      count: recent.length,
      highImpact,
      heldImpacted: Array.from(heldImpacted),
    };
  }, [news, effectiveSinceMs, heldBaseCodes]);

  const filteredNews = useMemo(() => {
    const now = Date.now();
    const periodMs =
      newsPeriodFilter === '24H'
        ? 24 * 60 * 60 * 1000
        : newsPeriodFilter === '7D'
          ? 7 * 24 * 60 * 60 * 1000
          : newsPeriodFilter === '30D'
            ? 30 * 24 * 60 * 60 * 1000
            : 0;

    return news.filter((n) => {
      if (newsCategoryFilter !== 'ALL' && n.category !== newsCategoryFilter) return false;
      if (newsTopicFilter !== 'ALL' && (n.topicTag || 'MERCATO') !== newsTopicFilter) return false;
      if (newsSentimentFilter !== 'ALL' && n.sentiment !== newsSentimentFilter) return false;
      if (newsCoinFilter !== 'ALL') {
        const rels = (n.relatedAssets || []).map(normalizeCryptoBaseCode);
        if (!rels.includes(newsCoinFilter)) return false;
      }
      if (periodMs > 0) {
        const ts =
          n.publishedAtMs ||
          Date.parse(`${n.publishedDate}T12:00:00Z`) ||
          n.fetchedAtMs ||
          0;
        if (ts > 0 && now - ts > periodMs) return false;
      }
      if (newsScopeFilter === 'CONFIRMED' && (n.isUnconfirmed || n.newsType === 'INDISCREZIONE')) {
        return false;
      }
      if (newsScopeFilter === 'HELD') {
        const rels = (n.relatedAssets || []).map(normalizeCryptoBaseCode);
        if (!rels.some((c) => heldBaseCodes.has(c))) return false;
      }
      return true;
    });
  }, [
    news,
    newsCategoryFilter,
    newsTopicFilter,
    newsSentimentFilter,
    newsCoinFilter,
    newsPeriodFilter,
    newsScopeFilter,
    heldBaseCodes,
  ]);

  const todayIso = getTodayIsoDate();

  const cryptoCalendarEvents = useMemo(() => {
    const pastCutoffMs = Date.parse(`${todayIso}T00:00:00Z`) - (includeRecentPastEvents ? 7 : 0) * 86400000;
    const macroList = marketEvents
      .filter((ev) => {
        if (!ev.eventDate) return false;
        const ts = Date.parse(`${ev.eventDate}T00:00:00Z`);
        if (Number.isFinite(ts) && ts < pastCutoffMs) return false;
        return (
          ev.eventType === 'BANCA_CENTRALE' ||
          ev.eventType === 'MACRO' ||
          ev.importance === 'ALTO'
        );
      })
      .map((ev) => ({
        id: `macro_${ev.id}`,
        kind: 'MACRO' as const,
        date: ev.eventDate,
        title: ev.title,
        subtitle: `${EVENT_TYPE_LABELS[ev.eventType]} · ${ev.region}`,
        importance: ev.importance,
        description: ev.description,
        sourceName: ev.sourceName,
        sourceUrl: ev.sourceUrl,
        relatedAssets: [] as string[],
      }));

    const cryptoCatalysts = news
      .filter((n) => {
        const isCatalyst =
          n.impactLevel === 'ALTO' ||
          n.topicTag === 'ETF_FLUSSI' ||
          n.topicTag === 'REGOLAMENTAZIONE_MICA' ||
          n.topicTag === 'UPGRADE_HALVING' ||
          n.topicTag === 'TOKEN_UNLOCK' ||
          n.topicTag === 'HACK_EXPLOIT' ||
          n.topicTag === 'STABLECOIN_PEG' ||
          n.topicTag === 'FED_BCE_LIQUIDITA';
        if (!isCatalyst) return false;
        const ts = Date.parse(`${n.publishedDate}T00:00:00Z`);
        const sevenDaysAgoMs = Date.parse(`${todayIso}T00:00:00Z`) - 7 * 86400000;
        return !Number.isFinite(ts) || ts >= sevenDaysAgoMs;
      })
      .slice(0, 12)
      .map((n) => ({
        id: `cat_${n.id}`,
        kind: 'CRYPTO' as const,
        date: n.publishedDate,
        title: n.title,
        subtitle:
          (n.topicTag && CRYPTO_NEWS_TOPIC_LABELS[n.topicTag]) ||
          CRYPTO_NEWS_CATEGORY_LABELS[n.category],
        importance: n.impactLevel,
        description: n.portfolioImpactNote || n.interpretation || n.summary,
        sourceName: n.sourceName,
        sourceUrl: n.sourceUrl,
        relatedAssets: n.relatedAssets || [],
      }));

    return [...macroList, ...cryptoCatalysts]
      .filter((ev) => {
        if (cryptoEventFilter === 'MACRO') return ev.kind === 'MACRO';
        if (cryptoEventFilter === 'CRYPTO') return ev.kind === 'CRYPTO';
        if (cryptoEventFilter === 'HIGH') return ev.importance === 'ALTO';
        return true;
      })
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [marketEvents, news, todayIso, includeRecentPastEvents, cryptoEventFilter]);

  const handleToggleRssSource = async (sourceId: string) => {
    if (!onUpdateNewsSources || savingSources) return;
    setSavingSources(true);
    try {
      const next = effectiveRssSources.map((s) =>
        s.id === sourceId ? { ...s, enabled: !s.enabled } : s
      );
      await onUpdateNewsSources(next);
    } finally {
      setSavingSources(false);
    }
  };

  const handleAddCustomRssSource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpdateNewsSources || savingSources) return;
    setCustomFeedError('');
    const name = customFeedName.trim();
    const rawUrl = customFeedUrl.trim();
    if (name.length < 2) {
      setCustomFeedError('Inserisci il nome della fonte (almeno 2 caratteri).');
      return;
    }
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      setCustomFeedError('URL feed RSS non valido.');
      return;
    }
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
      setCustomFeedError('Sono ammessi solo feed pubblici HTTPS senza credenziali.');
      return;
    }
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host.endsWith('.local') || /^\d+\.\d+\.\d+\.\d+$/.test(host)) {
      setCustomFeedError('Indirizzo locale o IP diretto non consentito.');
      return;
    }
    if (effectiveRssSources.some((s) => s.url === parsed.toString())) {
      setCustomFeedError('Questo feed RSS è già presente in elenco.');
      return;
    }

    setSavingSources(true);
    try {
      const next: CryptoRssSourceConfig[] = [
        ...effectiveRssSources,
        {
          id: `custom_${Date.now().toString(36)}`,
          name: name.slice(0, 60),
          url: parsed.toString().slice(0, 300),
          kind: 'CUSTOM',
          defaultReliability: customFeedReliability,
          enabled: true,
          custom: true,
        },
      ];
      await onUpdateNewsSources(next);
      setCustomFeedName('');
      setCustomFeedUrl('');
    } catch (err) {
      setCustomFeedError(err instanceof Error ? err.message : 'Errore salvataggio fonte.');
    } finally {
      setSavingSources(false);
    }
  };

  const handleDeleteCustomRssSource = async (sourceId: string) => {
    if (!onUpdateNewsSources || savingSources) return;
    setSavingSources(true);
    try {
      const next = effectiveRssSources.filter((s) => s.id !== sourceId || !s.custom);
      await onUpdateNewsSources(next);
    } finally {
      setSavingSources(false);
    }
  };

  const rssHealthLabel = (status: CryptoRssSourceHealthStatus | undefined) => {
    if (status === 'OK') return 'OK';
    if (status === 'TIMEOUT') return 'Timeout';
    if (status === 'BLOCKED') return 'Bloccata';
    if (status === 'ERROR') return 'Errore';
    if (status === 'SKIPPED') return 'Disattiva / Saltata';
    return 'In attesa';
  };

  const rssHealthClass = (status: CryptoRssSourceHealthStatus | undefined) => {
    if (status === 'OK') return 'text-emerald-700 font-semibold';
    if (status === 'SKIPPED' || !status) return 'text-slate-500';
    if (status === 'TIMEOUT') return 'text-amber-700 font-semibold';
    return 'text-red-700 font-semibold';
  };

  const pnlPositive = summary.totalPnlEur >= 0;

  const handleConfirmIgnoreSuggestion = async (sug: CryptoStrategySuggestion) => {
    setBusySugKey(sug.suggestionKey);
    try {
      await onIgnoreSuggestion(sug, ignoreNote);
      setIgnoringKey(null);
      setIgnoreNote('');
    } finally {
      setBusySugKey(null);
    }
  };

  const handleRestoreSuggestionRecord = async (rec: CryptoStrategySuggestionRecord) => {
    setBusySugKey(rec.id);
    try {
      await onRestoreSuggestion(rec);
    } finally {
      setBusySugKey(null);
    }
  };

  const handlePositionTrade = (pos: CryptoOpenPosition, type: 'BUY' | 'SELL') => {
    onOpenTrade({
      type,
      symbol: pos.symbolKey,
      baseCode: pos.baseCode,
      assetName: pos.assetName,
      category: pos.category,
      priceEur: pos.currentPriceEur,
      quantity: type === 'SELL' ? pos.quantity : undefined,
    });
  };

  const handleAnalyzeSymbol = (sym: string) => {
    setSingleAnalysisWarnings([]);
    setSelectedSymbol(normalizeCryptoSymbol(sym));
    setSubTab('analysis');
  };

  const handleTriggerSingleCryptoAnalysis = async (asset: CryptoAsset) => {
    if (!onRefreshSingleCrypto || refreshingSingleSym) return;
    const sym = normalizeCryptoSymbol(asset.symbol);
    autoFetchedAnalysisRef.current.add(sym);
    setRefreshingSingleSym(sym);
    setSingleAnalysisWarnings([]);
    try {
      const res = await onRefreshSingleCrypto(asset);
      if (res.warnings.length > 0) {
        setSingleAnalysisWarnings(res.warnings);
      }
    } catch (err) {
      setSingleAnalysisWarnings([
        err instanceof Error ? err.message : `Errore aggiornamento analisi per ${asset.baseCode}.`,
      ]);
    } finally {
      setRefreshingSingleSym(null);
    }
  };

  const handleSearchCrypto = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setSearchLoading(true);
    setSearchError('');
    try {
      const list = await searchCryptoCandidatesApi(searchQuery);
      setSearchResults(list);
      if (list.length === 0) setSearchError('Nessuna criptovaluta trovata.');
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Errore ricerca.');
    } finally {
      setSearchLoading(false);
    }
  };

  const handleAddCandidate = async (
    cand: CryptoSearchCandidate,
    overrideOptions?: {
      category?: CryptoCategory;
      riskLevel?: CryptoRiskLevel;
      active?: boolean;
      inWatchlist?: boolean;
    }
  ) => {
    setAddingCode(cand.baseCode);
    try {
      const stableCodes = new Set([
        'USDC',
        'USDT',
        'EURC',
        'DAI',
        'FDUSD',
        'TUSD',
        'PYUSD',
        'USDE',
        'USDS',
        'EURI',
      ]);
      const inferredCategory: CryptoCategory =
        overrideOptions?.category ||
        (stableCodes.has(cand.baseCode) ? 'STABLECOIN' : addCategory);
      const inferredRiskLevel: CryptoRiskLevel =
        overrideOptions?.riskLevel ||
        (inferredCategory === 'STABLECOIN' ? 'BASSO' : addRiskLevel);
      const tier: CryptoRiskTier =
        inferredCategory === 'STABLECOIN' || cand.baseCode === 'BTC' || cand.baseCode === 'ETH'
          ? 'CORE'
          : cand.marketCapRank && cand.marketCapRank <= 25
            ? 'GROWTH'
            : inferredRiskLevel === 'MOLTO_ALTO'
              ? 'HIGH_BETA'
              : 'GROWTH';
      await onUpsertCatalogAsset({
        symbol: cand.symbol,
        baseCode: cand.baseCode,
        coingeckoId: cand.coingeckoId,
        name: cand.name,
        category: inferredCategory,
        riskTier: tier,
        riskLevel: inferredCategory === 'STABLECOIN' ? 'BASSO' : inferredRiskLevel,
        active: overrideOptions?.active ?? true,
        inWatchlist: overrideOptions?.inWatchlist ?? true,
        note: `Aggiunto da ricerca live (${cand.provider}${cand.marketCapRank ? `, Rank #${cand.marketCapRank}` : ''}).`,
      });
    } finally {
      setAddingCode('');
    }
  };

  const handleLoadTopCrypto = async () => {
    setTopLoading(true);
    setTopError('');
    setTopImportNotice('');
    try {
      const list = await fetchTopCryptoCandidatesApi(80, 1);
      setTopResults(list);
      if (list.length === 0) {
        setTopError('Nessuna criptovaluta restituita al momento dai provider live.');
      }
    } catch (err) {
      setTopError(err instanceof Error ? err.message : 'Errore caricamento classifica Top Market Cap.');
    } finally {
      setTopLoading(false);
    }
  };

  const buildInputFromTopCandidate = (cand: CryptoSearchCandidate): CryptoAssetInput => {
    const stableCodes = new Set([
      'USDC',
      'USDT',
      'EURC',
      'DAI',
      'FDUSD',
      'TUSD',
      'PYUSD',
      'USDE',
      'USDS',
      'EURI',
    ]);
    const smartContractCodes = new Set([
      'ETH',
      'SOL',
      'BNB',
      'ADA',
      'AVAX',
      'SUI',
      'TON',
      'TRX',
      'NEAR',
      'APT',
      'SEI',
      'INJ',
      'ALGO',
      'HBAR',
      'HYPE',
      'ICP',
      'VET',
      'EGLD',
      'FTM',
      'XTZ',
      'FLOW',
      'IOTA',
      'KAVA',
      'CORE',
      'CFX',
      'CKB',
      'ROSE',
      'MINA',
      'MOVE',
    ]);
    const reserveCodes = new Set([
      'BTC',
      'XRP',
      'LTC',
      'BCH',
      'XLM',
      'XMR',
      'KAS',
      'ETC',
      'ZEC',
      'DASH',
      'XDC',
      'BSV',
    ]);
    const infraCodes = new Set([
      'LINK',
      'DOT',
      'POL',
      'ATOM',
      'ARB',
      'OP',
      'AAVE',
      'UNI',
      'TAO',
      'RENDER',
      'FET',
      'WLD',
      'TIA',
      'STX',
      'FIL',
      'GRT',
      'MKR',
      'LDO',
      'ONDO',
      'ENA',
      'RUNE',
      'JUP',
      'STRK',
      'ZK',
      'ZRO',
      'EIGEN',
      'ETHFI',
      'ENS',
      'COMP',
      'SNX',
      'DYDX',
      'GMX',
      '1INCH',
      'SUSHI',
      'CVX',
      'CAKE',
      'RAY',
      'ORCA',
      'AERO',
      'W',
      'PYTH',
      'CRV',
      'AR',
      'AKT',
      'HNT',
      'IOTX',
      'THETA',
      'QNT',
      'GLM',
      'ANKR',
    ]);

    const category: CryptoCategory = stableCodes.has(cand.baseCode)
      ? 'STABLECOIN'
      : reserveCodes.has(cand.baseCode)
        ? 'RISERVA_VALORE'
        : smartContractCodes.has(cand.baseCode)
          ? 'SMART_CONTRACT'
          : infraCodes.has(cand.baseCode)
            ? 'INFRA'
            : 'ALT';
    const isStable = category === 'STABLECOIN';
    const rank = cand.marketCapRank ?? 999;
    const riskTier: CryptoRiskTier =
      isStable || cand.baseCode === 'BTC' || cand.baseCode === 'ETH'
        ? 'CORE'
        : rank <= 30
          ? 'GROWTH'
          : 'HIGH_BETA';
    const riskLevel: CryptoRiskLevel = isStable
      ? 'BASSO'
      : rank <= 20
        ? 'ALTO'
        : 'MOLTO_ALTO';

    return {
      symbol: cand.symbol,
      baseCode: cand.baseCode,
      coingeckoId: cand.coingeckoId,
      name: cand.name,
      category,
      riskTier,
      riskLevel,
      active: false,
      inWatchlist: false,
      note: `Importato da classifica Market Cap (${cand.provider}${cand.marketCapRank ? `, Rank #${cand.marketCapRank}` : ''}).`,
    };
  };

  const handleImportAllMissingTop = async () => {
    const existingCodes = new Set(catalog.map((a) => normalizeCryptoBaseCode(a.baseCode)));
    const missing = topResults.filter((cand) => !existingCodes.has(cand.baseCode));
    if (missing.length === 0) {
      setTopImportNotice('Tutte le monete in classifica sono già presenti nel tuo catalogo.');
      return;
    }
    setImportingTop(true);
    setTopError('');
    setTopImportNotice('');
    try {
      const inputs = missing.map(buildInputFromTopCandidate);
      let added = 0;
      if (onBatchUpsertCatalogAssets) {
        added = await onBatchUpsertCatalogAssets(inputs);
      } else {
        for (const item of inputs) {
          await onUpsertCatalogAsset(item);
          added++;
        }
      }
      setTopImportNotice(
        `Aggiunte ${added} nuove monete al catalogo (impostate come Disattive così puoi attivare solo quelle desiderate).`
      );
    } catch (err) {
      setTopError(err instanceof Error ? err.message : 'Errore importazione massiva.');
    } finally {
      setImportingTop(false);
    }
  };

  const handleSyncBuiltInCatalogClick = async () => {
    if (!onSyncBuiltInCatalog || syncingBuiltIn) return;
    setSyncingBuiltIn(true);
    setBuiltInSyncNotice('');
    try {
      const added = await onSyncBuiltInCatalog();
      setBuiltInSyncNotice(
        added > 0
          ? `Aggiunte ${added} nuove criptovalute dal catalogo esteso (${INITIAL_CRYPTO_CATALOG.length} totali).`
          : 'Tutte le criptovalute precaricate sono già presenti nel tuo catalogo.'
      );
    } catch (err) {
      setBuiltInSyncNotice(
        err instanceof Error ? err.message : 'Errore sincronizzazione catalogo base.'
      );
    } finally {
      setSyncingBuiltIn(false);
    }
  };

  const handleActivateAllCatalogClick = async () => {
    if (!onActivateAllCatalogAssets || activatingAll) return;
    setActivatingAll(true);
    setBuiltInSyncNotice('');
    try {
      const updated = await onActivateAllCatalogAssets();
      setBuiltInSyncNotice(
        updated > 0
          ? `Attivate ${updated} criptovalute: ora tutte le monete in catalogo partecipano a strategia e aggiornamenti storici.`
          : 'Tutte le criptovalute del catalogo risultano già attive.'
      );
    } catch (err) {
      setBuiltInSyncNotice(
        err instanceof Error ? err.message : 'Errore attivazione massiva catalogo.'
      );
    } finally {
      setActivatingAll(false);
    }
  };

  const handleManualAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setManualError('');
    const cleanBase = normalizeCryptoBaseCode(manualSymbol.trim().toUpperCase());
    if (!cleanBase || !/^[A-Z0-9]{1,16}$/.test(cleanBase)) {
      setManualError('Inserisci un ticker valido (es. JUP, AR, WLD o JUP-EUR).');
      return;
    }
    const cleanName = manualName.trim() || cleanBase;
    if (cleanName.length < 2) {
      setManualError('Inserisci un nome valido (almeno 2 caratteri).');
      return;
    }
    setManualSaving(true);
    try {
      const sym = `${cleanBase}-EUR`;
      const tier: CryptoRiskTier =
        manualCategory === 'STABLECOIN' || cleanBase === 'BTC' || cleanBase === 'ETH'
          ? 'CORE'
          : manualRiskLevel === 'MOLTO_ALTO'
            ? 'HIGH_BETA'
            : 'GROWTH';
      await onUpsertCatalogAsset({
        symbol: sym,
        baseCode: cleanBase,
        coingeckoId: manualCoingeckoId.trim().toLowerCase(),
        name: cleanName.slice(0, 120),
        category: manualCategory,
        riskTier: tier,
        riskLevel: manualCategory === 'STABLECOIN' ? 'BASSO' : manualRiskLevel,
        active: manualActive,
        inWatchlist: manualWatchlist,
        note: manualNote.trim() || 'Aggiunto manualmente al catalogo cripto.',
      });
      setManualSymbol('');
      setManualName('');
      setManualCoingeckoId('');
      setManualNote('');
      setShowManualAdd(false);
    } catch (err) {
      setManualError(err instanceof Error ? err.message : 'Errore salvataggio moneta.');
    } finally {
      setManualSaving(false);
    }
  };

  const handleConfirmDeleteAsset = async (assetId: string) => {
    if (!onDeleteCatalogAsset) return;
    setDeletingAssetId(assetId);
    try {
      await onDeleteCatalogAsset(assetId);
      setConfirmDeleteAssetId(null);
    } finally {
      setDeletingAssetId(null);
    }
  };

  const handleChangeProfile = async (next: CryptoRiskProfile) => {
    const { ownerId: _o, createdAt: _c, updatedAt: _u, ...rest } = settings;
    await onUpdateSettings({ ...rest, riskProfile: next });
  };

  const handleChangeProviderPref = async (next: CryptoDataProviderPreference) => {
    setFormProvider(next);
    const { ownerId: _o, createdAt: _c, updatedAt: _u, ...rest } = settings;
    await onUpdateSettings({ ...rest, preferredProvider: next });
  };

  const handleSaveSettingsForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setSettingsMsg('');
    try {
      const parsedCap = parseFloat(formInitialCap.replace(',', '.'));
      const parsedFee = parseFloat(formFeePct.replace(',', '.'));
      const parsedMaxAsset = parseFloat(formMaxAsset.replace(',', '.'));
      const parsedMinCore = parseFloat(formMinCore.replace(',', '.'));
      const parsedMinCash = parseFloat(formMinCash.replace(',', '.'));
      const parsedStopLoss = parseFloat(formStopLoss.replace(',', '.'));
      const parsedTakeProfit = parseFloat(formTakeProfit.replace(',', '.'));
      const parsedMinPos = parseInt(formMinPos, 10);

      await onUpdateSettings({
        initialCapital: Number.isFinite(parsedCap) ? Math.max(0, parsedCap) : 100000,
        startDate: settings.startDate,
        tradingFeePct: Number.isFinite(parsedFee)
          ? Math.max(0, Math.min(10, parsedFee))
          : 0.4,
        maxSingleAssetPct: Number.isFinite(parsedMaxAsset)
          ? Math.max(5, Math.min(100, parsedMaxAsset))
          : 35,
        minBtcEthCorePct: Number.isFinite(parsedMinCore)
          ? Math.max(0, Math.min(100, parsedMinCore))
          : 50,
        minStableCashPct: Number.isFinite(parsedMinCash)
          ? Math.max(0, Math.min(100, parsedMinCash))
          : 15,
        defaultStopLossPct: Number.isFinite(parsedStopLoss)
          ? Math.max(1, Math.min(100, parsedStopLoss))
          : 18,
        defaultTakeProfitPct: Number.isFinite(parsedTakeProfit)
          ? Math.max(5, Math.min(500, parsedTakeProfit))
          : 35,
        minPositions: Number.isFinite(parsedMinPos) ? Math.max(1, parsedMinPos) : 4,
        riskProfile: settings.riskProfile,
        preferredProvider: formProvider,
      });
      setSettingsMsg('Regole e fonte dati del conto cripto salvate su Firestore.');
    } catch (err) {
      setSettingsMsg(err instanceof Error ? err.message : 'Errore salvataggio.');
    } finally {
      setSavingSettings(false);
    }
  };

  const providerBadgeClass = (status: CryptoProviderHealthStatus) => {
    if (status === 'OK') return 'text-emerald-700';
    if (status === 'SKIPPED') return 'text-slate-500';
    return 'text-amber-700';
  };

  const providerStatusLabel = (status: CryptoProviderHealthStatus) => {
    if (status === 'OK') return 'Attiva';
    if (status === 'RATE_LIMIT') return 'Limite richieste';
    if (status === 'GEO_BLOCKED') return 'IP bloccato';
    if (status === 'TIMEOUT') return 'Timeout';
    if (status === 'SKIPPED') return 'Non necessaria';
    return 'Errore';
  };

  return (
    <div className="space-y-5">
      {/* Header & Top Action Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Coins className="w-4 h-4 text-amber-600 shrink-0" />
              <h2 className="text-base font-semibold text-slate-900">
                {PORTFOLIO_DESCRIPTORS.crypto.name}
              </h2>
              <span className="text-xs text-slate-500">·</span>
              <span className="text-xs font-mono text-amber-700 font-semibold">
                ID: crypto · {formatEur(settings.initialCapital)}
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Mercato 24/7 in EUR ·{' '}
              {latestQuoteMeta?.fetchedAtIso
                ? `Ultimo prezzo: ${formatDateTimeIt(latestQuoteMeta.fetchedAtIso)} (${latestQuoteMeta.provider})`
                : 'Premi "Aggiorna Cripto" per scaricare quotazioni e storico 24/7'}{' '}
              — conto separato dal portafoglio titoli.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onAskAssistant && (
              <button
                type="button"
                onClick={() =>
                  onAskAssistant(
                    'Analizza la situazione attuale del portafoglio Crypto: liquidità EUR + stablecoin, quota Core BTC+ETH, esposizione al rischio e suggerimenti attivi.'
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-teal-800 bg-teal-50/70 border border-teal-200 rounded-lg hover:bg-teal-50 transition-colors"
              >
                <Bot className="w-3.5 h-3.5" />
                <span>Chiedi ai motori</span>
              </button>
            )}
            {onExportExcel && (
              <button
                type="button"
                onClick={onExportExcel}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Esporta Excel</span>
              </button>
            )}
            <button
              type="button"
              onClick={onRefreshCrypto}
              disabled={refreshProgress.running || backfillProgress.running}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-60 transition-colors"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${refreshProgress.running ? 'animate-spin' : ''}`}
              />
              <span>{refreshProgress.running ? 'Aggiorno cripto...' : 'Aggiorna Cripto'}</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenTrade(null)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-amber-600 rounded-lg hover:bg-amber-700 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Nuova operazione cripto</span>
            </button>
          </div>
        </div>

        {refreshProgress.running && (
          <div className="space-y-1 pt-1">
            <div className="flex justify-between text-xs text-slate-600">
              <span className="truncate">{refreshProgress.label}</span>
              <span className="font-mono tabular-nums">{refreshProgress.pct}%</span>
            </div>
            <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-amber-600 transition-all duration-300"
                style={{ width: `${refreshProgress.pct}%` }}
              />
            </div>
          </div>
        )}

        {backfillProgress.running && (
          <div className="space-y-1.5 pt-1 bg-indigo-50/70 border border-indigo-200 rounded-lg p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-indigo-950">
              <span className="flex items-center gap-1.5 truncate font-medium">
                {backfillProgress.cooldownSeconds > 0 ? (
                  <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5 text-indigo-600 animate-spin shrink-0" />
                )}
                <span className="truncate">{backfillProgress.label}</span>
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <span className="font-mono tabular-nums text-[11px] font-semibold">
                  {backfillProgress.completedCount}/{backfillProgress.totalCount} ({backfillPct}%)
                </span>
                {onStopBackfillMissingHistories && (
                  <button
                    type="button"
                    onClick={onStopBackfillMissingHistories}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-red-700 bg-white border border-red-200 rounded hover:bg-red-50"
                  >
                    <Square className="w-2.5 h-2.5 fill-current" />
                    <span>Ferma</span>
                  </button>
                )}
              </div>
            </div>
            <div className="w-full h-1.5 bg-indigo-100 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${
                  backfillProgress.cooldownSeconds > 0 ? 'bg-amber-500' : 'bg-indigo-600'
                }`}
                style={{ width: `${backfillPct}%` }}
              />
            </div>
          </div>
        )}

        {!refreshProgress.running && refreshProgress.errors.length > 0 && (
          <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{refreshProgress.errors.slice(0, 2).join(' · ')}</span>
          </div>
        )}

        {/* Sub-navigation tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pt-1 border-t border-slate-100">
          {SUB_TABS.map((tab) => {
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className={`px-3 py-2 text-xs font-medium rounded-lg whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-amber-600 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* High-impact Crypto Alerts visible at opening on Portfolio & News */}
      {highImpactAlerts.length > 0 && (subTab === 'portfolio' || subTab === 'news') && (
        <section
          aria-label="Allarmi cripto ad alto impatto"
          className="bg-amber-50/90 border border-amber-300 rounded-xl p-4 space-y-2.5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
              <h3 className="text-xs sm:text-sm font-semibold text-amber-950">
                Allarmi Notizie Cripto ad Alto Impatto ({highImpactAlerts.length})
              </h3>
            </div>
            {subTab !== 'news' && (
              <button
                type="button"
                onClick={() => setSubTab('news')}
                className="text-xs font-semibold text-amber-800 hover:underline self-start sm:self-auto"
              >
                Apri tutte in Notizie crypto
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {highImpactAlerts.slice(0, 4).map((ca) => (
              <div
                key={ca.id}
                className="bg-white border border-amber-200 rounded-lg p-3 space-y-1 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] font-mono">
                  <span className="text-slate-600">
                    {CRYPTO_NEWS_TOPIC_LABELS[ca.topicLabel as CryptoNewsTopic] || ca.topicLabel} ·{' '}
                    {ca.sourceName} · {formatDateIt(ca.publishedDate)}
                  </span>
                  <span
                    className={`font-semibold ${
                      ca.isUnconfirmed
                        ? 'text-amber-700'
                        : ca.sentiment === 'NEGATIVO'
                          ? 'text-red-700'
                          : ca.sentiment === 'POSITIVO'
                            ? 'text-emerald-700'
                            : 'text-slate-700'
                    }`}
                  >
                    {ca.isUnconfirmed ? 'Indiscrezione' : ca.sentiment}
                  </span>
                </div>
                <p className="font-semibold text-slate-900">{ca.title}</p>
                <p className="text-slate-600">{ca.impactSummary}</p>
                {(ca.exposedPositions.length > 0 || ca.exposedCatalog.length > 0) && (
                  <p className="text-[11px] font-mono text-amber-800">
                    {ca.exposedPositions.length > 0
                      ? `Posizioni esposte: ${ca.exposedPositions.join(', ')}`
                      : `Monete catalogo: ${ca.exposedCatalog.join(', ')}`}
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* KPI Strip + Cycle Pulse always visible on Portfolio & Strategy */}
      {(subTab === 'portfolio' || subTab === 'strategy') && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
              <p className="text-xs font-medium text-slate-500">Valore Portafoglio Cripto</p>
              <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900">
                {formatEur(summary.totalPortfolioValueEur)}
              </p>
              <p className="text-xs text-slate-500 tabular-nums">
                Capitale dedicato {formatEur(settings.initialCapital)} · {summary.openPositions.length}{' '}
                asset
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
              <p className="text-xs font-medium text-slate-500">Liquidità Cripto (EUR + Stable)</p>
              <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900">
                {formatEur(summary.totalLiquidityEur)}
              </p>
              <p className="text-xs text-slate-500 tabular-nums">
                {formatNumber(summary.liquidityPct, 1)}% del conto · EUR {formatEur(summary.cashEur)}
                {summary.stablecoinsEur > 0 ? ` · Stable ${formatEur(summary.stablecoinsEur)}` : ''} · Min.{' '}
                {settings.minStableCashPct}%
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
              <p className="text-xs font-medium text-slate-500">P&amp;L Cripto (netto fee)</p>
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
                  ? `24h: ${formatEur(summary.dailyPnlEur, true)}`
                  : `Fee pagate: ${formatEur(summary.totalFeesEur)}`}
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
              <p className="text-xs font-medium text-slate-500">Struttura Core vs Altcoin</p>
              <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900">
                {summary.investedValueEur > 0
                  ? `${formatNumber(summary.btcEthCorePct, 1)}% Core`
                  : '100% EUR'}
              </p>
              <p className="text-xs text-slate-500 tabular-nums">
                {summary.investedValueEur > 0
                  ? `BTC+ETH ${formatNumber(summary.btcEthCorePct, 0)}% · Alt ${formatNumber(summary.altcoinPct, 0)}%`
                  : `Target min. BTC+ETH: ${settings.minBtcEthCorePct}%`}
              </p>
            </div>
          </div>

          {/* Global Crypto Cycle Pulse */}
          <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-teal-700 shrink-0" />
                <h3 className="text-sm font-semibold text-slate-900">
                  Sentiment, Fear &amp; Greed e Dominance BTC
                </h3>
              </div>
              <span className="text-[11px] font-mono text-slate-500">
                {pulse?.updatedAtIso
                  ? `Agg. ${formatDateTimeIt(pulse.updatedAtIso)} · ${pulse.provider}`
                  : 'Premi "Aggiorna Cripto" per sincronizzare'}
              </span>
            </div>

            {pulse ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs font-mono tabular-nums">
                  <div className="p-3 border border-slate-200 rounded-lg space-y-0.5">
                    <p className="font-sans text-[11px] text-slate-500">Fear &amp; Greed</p>
                    <p
                      className={`text-base font-semibold ${
                        pulse.fearGreedValue <= 30
                          ? 'text-amber-700'
                          : pulse.fearGreedValue >= 75
                            ? 'text-red-700'
                            : 'text-emerald-700'
                      }`}
                    >
                      {pulse.fearGreedValue}/100 · {pulse.fearGreedLabel}
                    </p>
                  </div>
                  <div className="p-3 border border-slate-200 rounded-lg space-y-0.5">
                    <p className="font-sans text-[11px] text-slate-500">Dominance BTC / ETH</p>
                    <p className="text-base font-semibold text-slate-900">
                      {pulse.btcDominancePct > 0
                        ? `${pulse.btcDominancePct.toFixed(1)}% / ${pulse.ethDominancePct.toFixed(1)}%`
                        : 'Non disponibile'}
                    </p>
                  </div>
                  <div className="p-3 border border-slate-200 rounded-lg space-y-0.5">
                    <p className="font-sans text-[11px] text-slate-500">Cap. Totale Mercato (24h)</p>
                    <p
                      className={`text-base font-semibold ${
                        pulse.marketCapChange24hPct >= 0 ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {pulse.totalMarketCapEur > 0
                        ? `${(pulse.totalMarketCapEur / 1e12).toFixed(2)} T€ (${formatPct(pulse.marketCapChange24hPct)})`
                        : formatPct(pulse.marketCapChange24hPct)}
                    </p>
                  </div>
                  <div className="p-3 border border-slate-200 rounded-lg space-y-0.5">
                    <p className="font-sans text-[11px] text-slate-500">Regime Ciclo Cripto</p>
                    <p className="font-sans text-sm font-semibold text-slate-900">
                      {CRYPTO_CYCLE_LABELS[pulse.cycleRegime]}
                    </p>
                  </div>
                </div>

                {/* Correlations & Free On-Chain BTC Metrics */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs font-mono tabular-nums">
                  <div className="p-3 bg-slate-50/70 border border-slate-200 rounded-lg space-y-0.5">
                    <p className="font-sans text-[11px] text-slate-500">Correlazione BTC 30gg</p>
                    <p className="text-xs sm:text-sm font-semibold text-slate-900">
                      Nasdaq:{' '}
                      {pulse.corrNasdaq30d !== null && pulse.corrNasdaq30d !== undefined
                        ? pulse.corrNasdaq30d.toFixed(2)
                        : 'Non disp.'}{' '}
                      · S&amp;P:{' '}
                      {pulse.corrSp50030d !== null && pulse.corrSp50030d !== undefined
                        ? pulse.corrSp50030d.toFixed(2)
                        : 'Non disp.'}
                    </p>
                  </div>
                  <div className="p-3 bg-slate-50/70 border border-slate-200 rounded-lg space-y-0.5">
                    <p className="font-sans text-[11px] text-slate-500">Hash Rate Bitcoin (on-chain)</p>
                    <p className="text-xs sm:text-sm font-semibold text-slate-900">
                      {pulse.btcHashRateEhS !== null && pulse.btcHashRateEhS !== undefined
                        ? `${formatNumber(pulse.btcHashRateEhS, 1)} EH/s`
                        : 'Non disponibile'}
                    </p>
                  </div>
                  <div className="p-3 bg-slate-50/70 border border-slate-200 rounded-lg space-y-0.5">
                    <p className="font-sans text-[11px] text-slate-500">Indirizzi Attivi BTC 24h</p>
                    <p className="text-xs sm:text-sm font-semibold text-slate-900">
                      {pulse.btcActiveAddresses24h !== null &&
                      pulse.btcActiveAddresses24h !== undefined
                        ? new Intl.NumberFormat('it-IT').format(pulse.btcActiveAddresses24h)
                        : 'Non disponibile'}
                    </p>
                  </div>
                  <div className="p-3 bg-slate-50/70 border border-slate-200 rounded-lg space-y-0.5">
                    <p className="font-sans text-[11px] text-slate-500">Flussi sugli Exchange</p>
                    <p className="font-sans text-xs font-medium text-slate-600">
                      {pulse.exchangeFlowsStatus || 'Non disponibile'}
                    </p>
                  </div>
                </div>

                <p className="text-xs text-slate-600 leading-relaxed">{pulse.summary}</p>
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Nessun dato Fear &amp; Greed, dominance o correlazione in cache. Clicca{' '}
                <strong className="text-slate-800">Aggiorna Cripto</strong> per scaricare prezzi
                live 24/7, serie storiche 365gg, correlazioni Nasdaq/S&amp;P e sentiment.
              </p>
            )}
          </section>
        </>
      )}

      {/* SUBTAB 1: PORTFOLIO & HEATMAP */}
      {subTab === 'portfolio' && (
        <div className="space-y-5">
          {summary.warnings.length > 0 && (
            <section className="bg-white border border-amber-300 rounded-xl p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-800">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>Segnalazioni regole di rischio cripto ({summary.warnings.length})</span>
              </div>
              <div className="divide-y divide-slate-100 text-xs">
                {summary.warnings.map((w) => (
                  <div key={w.id} className="py-2 first:pt-0 last:pb-0">
                    <p className="font-medium text-slate-900">{w.title}</p>
                    <p className="text-slate-600 mt-0.5">{w.detail}</p>
                  </div>
                ))}
              </div>
            </section>
          )}

          <CryptoTreemap
            positions={summary.openPositions}
            totalPortfolioValueEur={summary.totalPortfolioValueEur}
            onTradeOnPosition={handlePositionTrade}
            onAnalyzeSymbol={handleAnalyzeSymbol}
          />

          {/* Portfolio Curve vs BTC-EUR */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Andamento Portafoglio Cripto vs Bitcoin (Base 100)
                </h3>
                <p className="text-xs text-slate-500">
                  Ricostruzione giornaliera EUR sulle operazioni del conto cripto dedicato
                </p>
              </div>
            </div>

            {curveData.length < 2 ? (
              <div className="p-6 text-center border border-dashed border-slate-200 rounded-lg text-xs text-slate-500">
                Registra almeno una operazione o scarica lo storico 365gg con &ldquo;Aggiorna Cripto&rdquo;
                per visualizzare il confronto contro BTC-EUR.
              </div>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={curveData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="dateLabel" tick={{ fontSize: 11 }} minTickGap={24} />
                    <YAxis tick={{ fontSize: 11 }} domain={['auto', 'auto']} />
                    <Tooltip />
                    <Legend />
                    <Line
                      type="monotone"
                      dataKey="portfolioBase100"
                      name="Portafoglio Cripto (Base 100)"
                      stroke="#0f766e"
                      strokeWidth={2}
                      dot={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="btcBase100"
                      name="Bitcoin BTC-EUR (Base 100)"
                      stroke="#f59e0b"
                      strokeWidth={1.75}
                      dot={false}
                      connectNulls
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>

          {/* Open Positions Table */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Posizioni Cripto Aperte</h3>
                <p className="text-xs text-slate-500">
                  Controvalore in EUR, prezzo medio di carico e variazione 24h
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenTrade(null)}
                className="text-xs font-medium text-teal-700 hover:text-teal-800 self-start sm:self-auto"
              >
                + Registra acquisto o vendita
              </button>
            </div>

            {summary.openPositions.length === 0 ? (
              <div className="p-8 text-center space-y-3">
                <p className="text-sm font-medium text-slate-900">
                  Nessuna criptovaluta ancora in portafoglio
                </p>
                <p className="text-xs text-slate-600 max-w-md mx-auto">
                  Il conto cripto dispone di{' '}
                  <strong className="font-mono">{formatEur(summary.cashEur)}</strong> di
                  liquidità iniziale separata. Aggiorna i prezzi live o consulta il tab{' '}
                  <strong>Strategia &amp; Segnali</strong> per la prima allocazione.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setSubTab('strategy')}
                    className="px-3.5 py-2 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100"
                  >
                    Vedi suggerimenti Strategia
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenTrade(null)}
                    className="px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
                  >
                    Compra prima criptovaluta
                  </button>
                </div>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="px-4 py-3 font-medium">Asset</th>
                      <th className="px-4 py-3 font-medium text-right">Quantità</th>
                      <th className="px-4 py-3 font-medium text-right">Prezzo medio</th>
                      <th className="px-4 py-3 font-medium text-right">Prezzo live</th>
                      <th className="px-4 py-3 font-medium text-right">24h</th>
                      <th className="px-4 py-3 font-medium text-right">Controvalore</th>
                      <th className="px-4 py-3 font-medium text-right">P&amp;L</th>
                      <th className="px-4 py-3 font-medium text-right">Azioni</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                    {summary.openPositions.map((pos) => {
                      const pnlUp = pos.unrealizedPnlEur >= 0;
                      const dayUp = (pos.change24hPct || 0) >= 0;
                      return (
                        <tr key={pos.symbolKey} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 font-sans">
                            <p className="font-semibold text-slate-900">
                              {pos.baseCode} · {pos.assetName}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {pos.category === 'STABLECOIN'
                                ? 'Stablecoin (Liquidità)'
                                : CRYPTO_TIER_LABELS[pos.riskTier]}{' '}
                              · Peso {pos.weightPct.toFixed(1)}%
                            </p>
                          </td>
                          <td className="px-4 py-3 text-right text-slate-800">
                            {formatCryptoQuantity(pos.quantity)}
                          </td>
                          <td className="px-4 py-3 text-right text-slate-600">
                            {formatCryptoUnitPriceEur(pos.avgCostEur)}
                          </td>
                          <td className="px-4 py-3 text-right text-slate-900 font-medium">
                            <div>{formatCryptoUnitPriceEur(pos.currentPriceEur)}</div>
                            <div className="text-[10px] font-normal text-slate-500">
                              {pos.fetchedAtIso ? `${formatDateTimeIt(pos.fetchedAtIso)} · ${pos.provider}` : pos.provider}
                            </div>
                          </td>
                          <td
                            className={`px-4 py-3 text-right font-medium ${
                              pos.change24hPct === null
                                ? 'text-slate-400'
                                : dayUp
                                  ? 'text-emerald-700'
                                  : 'text-red-700'
                            }`}
                          >
                            {pos.change24hPct === null ? 'N/D' : formatPct(pos.change24hPct)}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold text-slate-900">
                            {formatEur(pos.marketValueEur)}
                          </td>
                          <td
                            className={`px-4 py-3 text-right font-semibold ${
                              pnlUp ? 'text-emerald-700' : 'text-red-700'
                            }`}
                          >
                            <div>{formatEur(pos.unrealizedPnlEur, true)}</div>
                            <div className="text-[11px] font-normal">
                              {formatPct(pos.unrealizedPnlPct)}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right font-sans">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleAnalyzeSymbol(pos.symbolKey)}
                                className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded"
                              >
                                Analisi
                              </button>
                              <button
                                type="button"
                                onClick={() => handlePositionTrade(pos, 'BUY')}
                                className="px-2 py-1 text-[11px] font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 rounded"
                              >
                                +
                              </button>
                              <button
                                type="button"
                                onClick={() => handlePositionTrade(pos, 'SELL')}
                                className="px-2 py-1 text-[11px] font-medium text-red-800 bg-red-50 hover:bg-red-100 rounded"
                              >
                                −
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* SUBTAB 2: STRATEGY ENGINE */}
      {subTab === 'strategy' && (
        <div className="space-y-5">
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <Compass className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold text-slate-900">
                      Crypto · Strategia dedicata (4 Pilastri)
                    </h3>
                    <span className="text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md">
                      Solo Portafoglio Crypto (separata da Titoli)
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Combina Trend 365gg, Ciclo Fear &amp; Greed / BTC Dominance, Struttura e
                    Liquidità, e Notizie Cripto (escluse leve/derivati). Genera anche segnali di
                    riduzione e vendita totale su stop-loss, hack, eccesso peso, liquidità o
                    deterioramento tecnico.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                {onOpenTitoliStrategy && (
                  <button
                    type="button"
                    onClick={onOpenTitoliStrategy}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-indigo-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
                  >
                    <span>Vai a Strategia Titoli</span>
                  </button>
                )}
                {onAskAssistant && (
                  <button
                    type="button"
                    onClick={() =>
                      onAskAssistant(
                        `Spiegami perché il motore Strategia Cripto ha generato i punteggi e le proposte attuali con profilo ${settings.riskProfile} e Fear & Greed ${pulse?.fearGreedValue ?? 'N/D'}.`
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-teal-800 bg-teal-50/70 border border-teal-200 rounded-lg hover:bg-teal-50 transition-colors"
                  >
                    <Bot className="w-3.5 h-3.5" />
                    <span>Spiega criteri</span>
                  </button>
                )}
                <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {(['PRUDENTE', 'BILANCIATO', 'DINAMICO'] as const).map((prof) => (
                    <button
                      key={prof}
                      type="button"
                      onClick={() => handleChangeProfile(prof)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        settings.riskProfile === prof
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {prof.charAt(0) + prof.slice(1).toLowerCase()}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Profile Weights & Portfolio Risk Compliance Summary */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs bg-slate-50 border border-slate-200 rounded-lg p-3">
              <div>
                <p className="text-[11px] text-slate-500">
                  Pesi Profilo ({settings.riskProfile})
                </p>
                <p className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
                  Tec {activeProfileWeights.tech}% · Cic {activeProfileWeights.cycle}% · Str{' '}
                  {activeProfileWeights.structure}% · Not {activeProfileWeights.news}%
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Liquidità Cripto (EUR + Stable)</p>
                <p
                  className={`font-mono font-semibold mt-0.5 tabular-nums ${
                    summary.liquidityPct >= settings.minStableCashPct
                      ? 'text-emerald-700'
                      : 'text-amber-700'
                  }`}
                >
                  {formatNumber(summary.liquidityPct, 1)}% (min. {settings.minStableCashPct}%) ·{' '}
                  {formatEur(summary.totalLiquidityEur)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Quota Core BTC + ETH</p>
                <p
                  className={`font-mono font-semibold mt-0.5 tabular-nums ${
                    summary.investedValueEur === 0 ||
                    summary.btcEthCorePct >= settings.minBtcEthCorePct
                      ? 'text-emerald-700'
                      : 'text-amber-700'
                  }`}
                >
                  {summary.investedValueEur > 0
                    ? `${formatNumber(summary.btcEthCorePct, 1)}%`
                    : '0%'}{' '}
                  (target min. {settings.minBtcEthCorePct}%)
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Soglie Gestione Rischio</p>
                <p className="font-mono text-slate-800 mt-0.5 tabular-nums">
                  Max {settings.maxSingleAssetPct}%/coin · SL -{settings.defaultStopLossPct}% · TP +
                  {settings.defaultTakeProfitPct}%
                </p>
              </div>
            </div>

            {/* Filter active suggestions */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
              <p className="text-xs font-medium text-slate-700">
                Proposte operative attive ({filteredSuggestions.length})
              </p>
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {(
                  [
                    { id: 'ALL', label: `Tutte (${strategyOutput.suggestions.length})` },
                    { id: 'BUY_SIDE', label: 'Acquisti' },
                    { id: 'SELL_SIDE', label: 'Riduzioni / Difesa' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStrategyFilter(tab.id)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      strategyFilter === tab.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredSuggestions.length === 0 ? (
              <div className="p-4 border border-dashed border-slate-200 rounded-lg text-xs text-slate-500">
                Nessuna operazione prioritaria per il filtro selezionato. Aggiorna le quotazioni
                cripto se i prezzi mancano, verifica le soglie in Regole Conto o ripristina
                eventuali segnali ignorati nello storico qui sotto.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredSuggestions.map((sug) => {
                  const isSell = sug.action === 'SELL' || sug.action === 'REDUCE';
                  const isIgnoring = ignoringKey === sug.suggestionKey;
                  const isBusy = busySugKey === sug.suggestionKey;
                  return (
                    <div
                      key={sug.suggestionKey}
                      className="py-4 first:pt-0 last:pb-0 space-y-3"
                    >
                      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                        <div className="space-y-2 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                            <span
                              className={`font-semibold ${
                                isSell ? 'text-red-700' : 'text-teal-700'
                              }`}
                            >
                              {sug.action === 'BUY'
                                ? 'Nuovo Acquisto'
                                : sug.action === 'INCREASE'
                                  ? 'Accumulo / Incremento'
                                  : sug.action === 'REDUCE'
                                    ? 'Riduci / Alleggerisci'
                                    : 'Vendita totale (Uscita)'}
                            </span>
                            <span className="font-mono font-bold text-slate-900">
                              {sug.baseCode}
                            </span>
                            <span className="text-slate-600">{sug.assetName}</span>
                            <span className="text-slate-400">·</span>
                            <span className="font-mono tabular-nums text-slate-700">
                              Score {sug.compositeScore}/100 · Confidenza {sug.confidence}
                            </span>
                          </div>
                          <p className="text-xs text-slate-700 leading-relaxed">{sug.rationale}</p>

                          {/* Visual 4-Pillar Score Bars */}
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-0.5 text-[11px] font-mono tabular-nums">
                            {[
                              { label: 'Tecnico', val: sug.pillars.technical },
                              { label: 'Ciclo / F&G', val: sug.pillars.cycleSentiment },
                              { label: 'Struttura', val: sug.pillars.riskStructure },
                              { label: 'Notizie', val: sug.pillars.newsCatalyst },
                            ].map((p) => (
                              <div key={p.label} className="space-y-1">
                                <div className="flex justify-between text-slate-600">
                                  <span className="font-sans">{p.label}</span>
                                  <span className="font-semibold text-slate-900">{p.val}</span>
                                </div>
                                <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                                  <div
                                    className={`h-full ${
                                      p.val >= 65
                                        ? 'bg-teal-600'
                                        : p.val >= 45
                                          ? 'bg-slate-500'
                                          : 'bg-amber-600'
                                    }`}
                                    style={{ width: `${Math.max(4, Math.min(100, p.val))}%` }}
                                  />
                                </div>
                              </div>
                            ))}
                          </div>

                          {sug.riskNote && (
                            <p className="text-[11px] text-amber-800">{sug.riskNote}</p>
                          )}
                        </div>

                        <div className="text-left lg:text-right font-mono tabular-nums text-xs shrink-0">
                          <p className="font-semibold text-slate-900">
                            {formatEur(sug.suggestedAmountEur)}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {formatCryptoQuantity(sug.suggestedQuantity)} {sug.baseCode} · fee ~
                            {formatEur(sug.estimatedFeeEur)}
                          </p>
                          <p className="text-[11px] text-slate-400">
                            Prezzo rif. {formatCryptoUnitPriceEur(sug.suggestedPriceEur)}
                          </p>
                        </div>
                      </div>

                      {isIgnoring ? (
                        <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
                          <label className="block text-xs font-medium text-slate-700">
                            Motivo dell&rsquo;esclusione (facoltativo, utile per valutare il segnale a
                            posteriori)
                          </label>
                          <input
                            type="text"
                            maxLength={250}
                            value={ignoreNote}
                            onChange={(e) => setIgnoreNote(e.target.value)}
                            placeholder="Es. Volatilità troppo elevata o preferisco attendere ritracciamento..."
                            className="w-full min-w-0 max-w-full box-border px-3 py-2 text-base sm:text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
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
                              onClick={() => void handleConfirmIgnoreSuggestion(sug)}
                              className="px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60"
                            >
                              {isBusy ? 'Salvataggio...' : 'Conferma Ignora'}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => handleAnalyzeSymbol(sug.symbol)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                          >
                            <LineChartIcon className="w-3.5 h-3.5" />
                            <span>Analisi 365g</span>
                          </button>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                setIgnoringKey(sug.suggestionKey);
                                setIgnoreNote('');
                              }}
                              className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 min-h-[38px]"
                            >
                              Ignora
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => onApplySuggestion(sug)}
                              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 min-h-[38px]"
                            >
                              Applica al portafoglio
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Storico decisioni Cripto (Applicati vs Ignorati) e confronto ex-post */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <History className="w-4 h-4 text-teal-700 shrink-0" />
                  <h3 className="text-sm font-semibold text-slate-900">
                    Storico suggerimenti Cripto (Applicati &amp; Ignorati)
                  </h3>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Confronta il prezzo live 24/7 con la quotazione EUR al momento della decisione.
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
                Nessun suggerimento cripto ancora applicato o ignorato. Le tue decisioni verranno
                archiviate qui.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 font-medium">
                      <th className="py-2.5 pr-3 whitespace-nowrap">Data decisione</th>
                      <th className="py-2.5 pr-3">Asset</th>
                      <th className="py-2.5 pr-3">Azione</th>
                      <th className="py-2.5 pr-3 whitespace-nowrap">Esito scelta</th>
                      <th className="py-2.5 pr-3 text-right whitespace-nowrap">Quantità</th>
                      <th className="py-2.5 pr-3 text-right whitespace-nowrap">Prezzo segnale</th>
                      <th className="py-2.5 pr-3 text-right whitespace-nowrap">Totale EUR</th>
                      <th className="py-2.5 pr-3 text-right whitespace-nowrap">Prezzo attuale</th>
                      <th className="py-2.5 pr-3 text-right whitespace-nowrap">Var. dal segnale</th>
                      <th className="py-2.5 text-right">Azioni</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {completedHistory.map((rec) => {
                      const sym = normalizeCryptoSymbol(rec.symbol);
                      const liveQuote = quoteBySym.get(sym);
                      const livePrice = liveQuote?.priceEur || 0;
                      const deltaPct =
                        rec.suggestedPriceEur > 0 && livePrice > 0
                          ? ((livePrice - rec.suggestedPriceEur) / rec.suggestedPriceEur) * 100
                          : null;
                      const isSell = rec.action === 'SELL' || rec.action === 'REDUCE';

                      return (
                        <tr key={rec.id} className="align-top">
                          <td className="py-3 pr-3 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                            {rec.decidedAtIso ? formatDateTimeIt(rec.decidedAtIso) : '—'}
                          </td>
                          <td className="py-3 pr-3">
                            <p className="font-mono font-semibold text-slate-900">{rec.baseCode}</p>
                            <p className="text-[11px] text-slate-500 line-clamp-1 max-w-[180px]">
                              {rec.assetName}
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
                                isSell ? 'text-red-700 font-medium' : 'text-teal-700 font-medium'
                              }
                            >
                              {rec.action === 'BUY'
                                ? 'Nuovo Acquisto'
                                : rec.action === 'INCREASE'
                                  ? 'Incremento'
                                  : rec.action === 'REDUCE'
                                    ? 'Riduci'
                                    : 'Stop-Loss'}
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
                            {formatCryptoQuantity(rec.suggestedQuantity)}
                          </td>
                          <td className="py-3 pr-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                            {formatCryptoUnitPriceEur(rec.suggestedPriceEur)}
                          </td>
                          <td className="py-3 pr-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                            {formatEur(rec.suggestedAmountEur)}
                          </td>
                          <td className="py-3 pr-3 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                            {livePrice > 0 ? formatCryptoUnitPriceEur(livePrice) : '—'}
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
                                disabled={busySugKey === rec.id}
                                onClick={() => void handleRestoreSuggestionRecord(rec)}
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

          {/* Ranked Universe Table */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Classifica Universo Cripto Monitorato ({filteredUniverse.length})
                </h3>
                <p className="text-xs text-slate-500">
                  Solo monete attive nel catalogo (escluse stablecoin e strumenti a leva)
                </p>
              </div>
              <div className="w-full sm:w-64 min-w-0">
                <input
                  type="search"
                  placeholder="Cerca BTC, Solana, infrastruttura..."
                  value={universeSearch}
                  onChange={(e) => setUniverseSearch(e.target.value)}
                  className="w-full min-w-0 max-w-full box-border px-3 py-2 text-base sm:text-xs border border-slate-300 rounded-lg bg-white"
                />
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-medium">Asset</th>
                    <th className="px-4 py-3 font-medium text-right">Prezzo EUR</th>
                    <th className="px-4 py-3 font-medium text-right">Score</th>
                    <th className="px-4 py-3 font-medium text-right">Tec / Cic / Str / Not</th>
                    <th className="px-4 py-3 font-medium">Motivazione principale</th>
                    <th className="px-4 py-3 font-medium text-right">Peso</th>
                    <th className="px-4 py-3 font-medium text-right">Azioni</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                  {filteredUniverse.map((c) => (
                    <tr key={c.symbolKey} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 font-sans">
                        <button
                          type="button"
                          onClick={() => handleAnalyzeSymbol(c.symbolKey)}
                          className="text-left hover:underline"
                        >
                          <span className="font-semibold text-slate-900">{c.baseCode}</span>{' '}
                          <span className="text-slate-600">{c.name}</span>
                        </button>
                        <p className="text-[11px] text-slate-500">
                          {CRYPTO_TIER_LABELS[c.riskTier]} · Rischio{' '}
                          {c.riskLevel ? CRYPTO_RISK_LEVEL_LABELS[c.riskLevel] : 'N/D'}
                        </p>
                      </td>
                      <td className="px-4 py-2.5 text-right text-slate-900 whitespace-nowrap">
                        {c.currentPriceEur > 0 ? formatCryptoUnitPriceEur(c.currentPriceEur) : 'N/D'}
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        <span
                          className={`font-bold ${
                            c.compositeScore >= 65
                              ? 'text-emerald-700'
                              : c.compositeScore >= 48
                                ? 'text-slate-900'
                                : 'text-amber-700'
                          }`}
                        >
                          {c.compositeScore}
                        </span>
                        <span className="text-[10px] text-slate-400 block">{c.confidence}</span>
                      </td>
                      <td className="px-4 py-2.5 text-right text-slate-600 whitespace-nowrap">
                        {c.pillars.technical} / {c.pillars.cycleSentiment} / {c.pillars.riskStructure}{' '}
                        / {c.pillars.newsCatalyst}
                      </td>
                      <td className="px-4 py-2.5 font-sans text-slate-600 max-w-xs">
                        <p className="line-clamp-2">
                          {c.strategyNote || c.keyReasons[0] || 'In attesa dati storici'}
                        </p>
                      </td>
                      <td className="px-4 py-2.5 text-right text-slate-700 whitespace-nowrap">
                        {c.inPortfolio ? `${c.portfolioWeightPct.toFixed(1)}%` : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right font-sans whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleAnalyzeSymbol(c.symbolKey)}
                            className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded"
                          >
                            Analisi
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onOpenTrade({
                                type: 'BUY',
                                symbol: c.symbolKey,
                                baseCode: c.baseCode,
                                assetName: c.name,
                                category: c.category,
                                priceEur: c.currentPriceEur,
                              })
                            }
                            className="px-2 py-1 text-[11px] font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 rounded"
                          >
                            Compra
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* SUBTAB 3: TECHNICAL ANALYSIS (365d) — ALL CATALOG COINS */}
      {subTab === 'analysis' && (
        <div className="space-y-5">
          {/* Crypto Technical Analysis */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Analisi Tecnica &amp; Dati Moneta (Serie 24/7 EUR · 365 giorni · {catalog.length}{' '}
                  cripto in catalogo)
                </h3>
                <p className="text-xs text-slate-500">
                  Include tutte le criptovalute del catalogo esteso: SMA 20/50/200, Bande di
                  Bollinger, RSI(14), MACD e volatilità √365
                </p>
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 flex-wrap">
                <div className="relative sm:w-48">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={analysisSearch}
                    onChange={(e) => setAnalysisSearch(e.target.value)}
                    placeholder="Filtra cripto..."
                    aria-label="Filtra criptovalute in analisi"
                    className="w-full box-border pl-8 pr-2.5 py-2 text-base sm:text-xs border border-slate-300 rounded-lg bg-white"
                  />
                </div>
                <select
                  aria-label="Seleziona criptovaluta per analisi"
                  value={selectedSymNormalized}
                  onChange={(e) => {
                    setSingleAnalysisWarnings([]);
                    setSelectedSymbol(e.target.value);
                  }}
                  className="w-full sm:w-auto min-w-[210px] max-w-full box-border px-3 py-2 text-base sm:text-xs font-medium border border-slate-300 rounded-lg bg-white"
                >
                  {analysisSelectableAssets.positions.length > 0 && (
                    <optgroup label="Posizioni aperte in portafoglio">
                      {analysisSelectableAssets.positions.map((c) => (
                        <option key={c.id} value={normalizeCryptoSymbol(c.symbol)}>
                          {c.baseCode} — {c.name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {analysisSelectableAssets.watchlist.length > 0 && (
                    <optgroup label="Watchlist prioritaria">
                      {analysisSelectableAssets.watchlist.map((c) => (
                        <option key={c.id} value={normalizeCryptoSymbol(c.symbol)}>
                          {c.baseCode} — {c.name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {analysisSelectableAssets.activeRest.length > 0 && (
                    <optgroup label="Altre cripto attive">
                      {analysisSelectableAssets.activeRest.map((c) => (
                        <option key={c.id} value={normalizeCryptoSymbol(c.symbol)}>
                          {c.baseCode} — {c.name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {analysisSelectableAssets.extendedCatalog.length > 0 && (
                    <optgroup label="Catalogo esteso (nuove / disattive)">
                      {analysisSelectableAssets.extendedCatalog.map((c) => (
                        <option key={c.id} value={normalizeCryptoSymbol(c.symbol)}>
                          {c.baseCode} — {c.name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
                {selectedAsset && onRefreshSingleCrypto && (
                  <button
                    type="button"
                    disabled={refreshingSingleSym === selectedSymNormalized}
                    onClick={() => void handleTriggerSingleCryptoAnalysis(selectedAsset)}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${
                        refreshingSingleSym === selectedSymNormalized ? 'animate-spin' : ''
                      }`}
                    />
                    <span>
                      {refreshingSingleSym === selectedSymNormalized
                        ? `Carico ${selectedAsset.baseCode}...`
                        : `Aggiorna analisi ${selectedAsset.baseCode}`}
                    </span>
                  </button>
                )}
                {selectedAsset && onAskAssistant && (
                  <button
                    type="button"
                    onClick={() =>
                      onAskAssistant(
                        `Spiegami il punteggio tecnico e di mercato attuale di ${selectedAsset.baseCode} (${selectedAsset.name}): come incidono SMA 20/50/200, MACD, RSI(14), Market Cap/ATH e il regime ${pulse?.cycleRegime || 'corrente'} nella Strategia Crypto.`
                      )
                    }
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-teal-800 bg-teal-50/70 border border-teal-200 rounded-lg hover:bg-teal-50 whitespace-nowrap"
                  >
                    <Bot className="w-3.5 h-3.5 text-teal-700" />
                    <span>Spiega punteggio</span>
                  </button>
                )}
                {selectedAsset && (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenTrade({
                        type: 'BUY',
                        symbol: selectedAsset.symbol,
                        baseCode: selectedAsset.baseCode,
                        assetName: selectedAsset.name,
                        category: selectedAsset.category,
                        priceEur: selectedQuote?.priceEur || selectedTech?.latestPriceEur || 0,
                      })
                    }
                    className="px-3 py-2 text-xs font-semibold text-white bg-amber-600 rounded-lg hover:bg-amber-700 whitespace-nowrap"
                  >
                    Operazione su {selectedAsset.baseCode}
                  </button>
                )}
              </div>
            </div>

            {singleAnalysisWarnings.length > 0 && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 space-y-0.5">
                {singleAnalysisWarnings.map((w, idx) => (
                  <p key={idx}>{w}</p>
                ))}
              </div>
            )}

            {/* Specific Coin Market Metrics (Market Cap, Volume 24h, ATH, Supply, Multi-horizon %) */}
            {selectedQuote && (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div>
                  <p className="font-sans text-[11px] text-slate-500">Cap. Mercato EUR</p>
                  <p className="font-semibold text-slate-900 mt-0.5">
                    {selectedQuote.marketCapEur > 0
                      ? formatCryptoSupply(selectedQuote.marketCapEur) + ' €'
                      : 'N/D'}
                  </p>
                </div>
                <div>
                  <p className="font-sans text-[11px] text-slate-500">Volume 24h EUR</p>
                  <p className="font-semibold text-slate-900 mt-0.5">
                    {selectedQuote.volume24hEur > 0
                      ? formatCryptoSupply(selectedQuote.volume24hEur) + ' €'
                      : 'N/D'}
                  </p>
                </div>
                <div>
                  <p className="font-sans text-[11px] text-slate-500">Massimo Storico (ATH)</p>
                  <p className="font-semibold text-slate-900 mt-0.5">
                    {selectedQuote.athEur > 0
                      ? formatCryptoUnitPriceEur(selectedQuote.athEur)
                      : 'N/D'}
                  </p>
                  <p className="font-sans text-[10px] text-slate-500">
                    Dist. {formatPct(selectedQuote.athChangePct)}
                  </p>
                </div>
                <div>
                  <p className="font-sans text-[11px] text-slate-500">Offerta Circolante</p>
                  <p className="font-semibold text-slate-900 mt-0.5">
                    {formatCryptoSupply(selectedQuote.circulatingSupply)}
                  </p>
                  <p className="font-sans text-[10px] text-slate-500">
                    Max: {formatCryptoSupply(selectedQuote.maxSupply)}
                  </p>
                </div>
                <div>
                  <p className="font-sans text-[11px] text-slate-500">Var. 24h / 7g</p>
                  <p className="font-semibold text-slate-900 mt-0.5">
                    {formatPct(selectedQuote.change24hPct)} / {formatPct(selectedQuote.change7dPct)}
                  </p>
                </div>
                <div>
                  <p className="font-sans text-[11px] text-slate-500">Var. 30g / 1 anno</p>
                  <p className="font-semibold text-slate-900 mt-0.5">
                    {selectedQuote.change30dPct !== null && selectedQuote.change30dPct !== undefined
                      ? formatPct(selectedQuote.change30dPct)
                      : 'N/D'}{' '}
                    /{' '}
                    {selectedQuote.change1yPct !== null && selectedQuote.change1yPct !== undefined
                      ? formatPct(selectedQuote.change1yPct)
                      : 'N/D'}
                  </p>
                </div>
              </div>
            )}

            {selectedTech && selectedTech.barsCount >= 15 ? (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono tabular-nums">
                  <div className="p-3 border border-slate-200 rounded-lg">
                    <p className="font-sans text-[11px] text-slate-500">Prezzo &amp; Regime</p>
                    <p className="font-semibold text-slate-900 mt-0.5">
                      {formatCryptoUnitPriceEur(selectedTech.latestPriceEur)}
                    </p>
                    <p className="font-sans text-[11px] text-teal-700 font-medium">
                      {selectedTech.trendRegime} ({selectedTech.technicalScore ?? 'N/D'}/100)
                    </p>
                  </div>
                  <div className="p-3 border border-slate-200 rounded-lg">
                    <p className="font-sans text-[11px] text-slate-500">RSI (14) &amp; MACD</p>
                    <p className="font-semibold text-slate-900 mt-0.5">
                      RSI {selectedTech.rsi14 ?? 'N/D'}
                    </p>
                    <p className="font-sans text-[11px] text-slate-600">
                      {selectedTech.rsiState} · MACD {selectedTech.macdState}
                    </p>
                  </div>
                  <div className="p-3 border border-slate-200 rounded-lg">
                    <p className="font-sans text-[11px] text-slate-500">Volatilità 365gg</p>
                    <p className="font-semibold text-slate-900 mt-0.5">
                      {selectedTech.volatilityAnn365Pct !== null
                        ? `${selectedTech.volatilityAnn365Pct}%`
                        : 'N/D'}
                    </p>
                    <p className="font-sans text-[11px] text-slate-600">
                      DD 365g: {selectedTech.drawdownFromHighPct ?? 'N/D'}%
                    </p>
                  </div>
                  <div className="p-3 border border-slate-200 rounded-lg">
                    <p className="font-sans text-[11px] text-slate-500">Range 365gg (Min / Max)</p>
                    <p className="font-semibold text-slate-900 mt-0.5">
                      {selectedTech.low365d !== null
                        ? formatCryptoUnitPriceEur(selectedTech.low365d)
                        : 'N/D'}
                    </p>
                    <p className="text-[11px] text-slate-600">
                      Max:{' '}
                      {selectedTech.high365d !== null
                        ? formatCryptoUnitPriceEur(selectedTech.high365d)
                        : 'N/D'}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-slate-700">Orizzonte grafico EUR:</span>
                    <div className="inline-flex p-0.5 bg-slate-100 rounded-lg">
                      {(['1M', '3M', '6M', '1Y'] as const).map((tf) => (
                        <button
                          key={tf}
                          type="button"
                          onClick={() => setAnalysisTimeframe(tf)}
                          className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors ${
                            analysisTimeframe === tf
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {tf}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-4">
                    <label className="inline-flex items-center gap-1.5 text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={showSmaOnChart}
                        onChange={(e) => setShowSmaOnChart(e.target.checked)}
                        className="w-4 h-4 accent-teal-700"
                      />
                      <span>Mostra SMA 20/50/200</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={showBollingerOnChart}
                        onChange={(e) => setShowBollingerOnChart(e.target.checked)}
                        className="w-4 h-4 accent-teal-700"
                      />
                      <span>Mostra Bande di Bollinger</span>
                    </label>
                  </div>
                </div>

                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={selectedChartSeries}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="dateLabel" tick={{ fontSize: 11 }} minTickGap={24} />
                      <YAxis tick={{ fontSize: 11 }} domain={['auto', 'auto']} />
                      <Tooltip />
                      <Legend />
                      <Line
                        type="monotone"
                        dataKey="close"
                        name="Prezzo EUR"
                        stroke="#0f172a"
                        strokeWidth={2}
                        dot={false}
                      />
                      {showSmaOnChart && (
                        <>
                          <Line
                            type="monotone"
                            dataKey="sma20"
                            name="SMA 20"
                            stroke="#0d9488"
                            strokeWidth={1.3}
                            dot={false}
                          />
                          <Line
                            type="monotone"
                            dataKey="sma50"
                            name="SMA 50"
                            stroke="#f59e0b"
                            strokeWidth={1.3}
                            dot={false}
                          />
                          <Line
                            type="monotone"
                            dataKey="sma200"
                            name="SMA 200"
                            stroke="#ef4444"
                            strokeWidth={1.3}
                            dot={false}
                          />
                        </>
                      )}
                      {showBollingerOnChart && (
                        <>
                          <Line
                            type="monotone"
                            dataKey="bbUpper"
                            name="BB Sup."
                            stroke="#94a3b8"
                            strokeDasharray="4 4"
                            strokeWidth={1}
                            dot={false}
                          />
                          <Line
                            type="monotone"
                            dataKey="bbLower"
                            name="BB Inf."
                            stroke="#94a3b8"
                            strokeDasharray="4 4"
                            strokeWidth={1}
                            dot={false}
                          />
                        </>
                      )}
                    </LineChart>
                  </ResponsiveContainer>
                </div>

                {/* RSI(14) Oscillator Sub-chart */}
                <div className="space-y-1.5 pt-2 border-t border-slate-100">
                  <p className="text-xs font-medium text-slate-700">
                    Oscillatore RSI (14) — soglie 30 (ipervenduto) e 70 (ipercomprato)
                  </p>
                  <div className="h-36 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={selectedChartSeries}>
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis dataKey="dateLabel" tick={{ fontSize: 10 }} minTickGap={28} />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} />
                        <Tooltip />
                        <ReferenceLine y={70} stroke="#dc2626" strokeDasharray="3 3" />
                        <ReferenceLine y={30} stroke="#059669" strokeDasharray="3 3" />
                        <Line
                          type="monotone"
                          dataKey="rsi14"
                          name="RSI (14)"
                          stroke="#0f766e"
                          strokeWidth={1.7}
                          dot={false}
                          connectNulls
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Calculated Technical Factors Breakdown */}
                {selectedTech.factors.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-slate-100">
                    <p className="text-xs font-semibold text-slate-800">
                      Scomposizione Indicatori Calcolati ({selectedTech.barsCount} rilevazioni
                      giornaliere)
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
                      {selectedTech.factors.map((f) => (
                        <div
                          key={f.label}
                          className="p-2.5 border border-slate-200 rounded-lg flex items-start justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="font-medium text-slate-900">{f.label}</p>
                            <p className="text-[11px] text-slate-600">{f.detail}</p>
                          </div>
                          {f.impact !== 0 && (
                            <span
                              className={`font-mono font-semibold shrink-0 ${
                                f.impact > 0 ? 'text-emerald-700' : 'text-red-700'
                              }`}
                            >
                              {f.impact > 0 ? `+${f.impact}` : f.impact}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="p-6 text-center border border-dashed border-slate-200 rounded-lg text-xs text-slate-600 space-y-3">
                <p>
                  {refreshingSingleSym === selectedSymNormalized
                    ? `Scaricamento serie storica 365 giorni in EUR per ${selectedAsset?.baseCode || selectedSymbol}...`
                    : `Serie storica 365 giorni non ancora in cache per ${selectedAsset?.baseCode || selectedSymbol}.`}
                </p>
                {selectedAsset && onRefreshSingleCrypto && (
                  <button
                    type="button"
                    disabled={refreshingSingleSym === selectedSymNormalized}
                    onClick={() => void handleTriggerSingleCryptoAnalysis(selectedAsset)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-amber-600 rounded-lg hover:bg-amber-700 disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${
                        refreshingSingleSym === selectedSymNormalized ? 'animate-spin' : ''
                      }`}
                    />
                    <span>
                      {refreshingSingleSym === selectedSymNormalized
                        ? 'Download in corso...'
                        : `Scarica storico 365gg per ${selectedAsset.baseCode}`}
                    </span>
                  </button>
                )}
              </div>
            )}
          </section>

          {/* Screening & Technical Matrix for ALL Catalog Cryptos (including newly added coins) */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Screening Tecnico &amp; Copertura Catalogo Cripto ({analysisScreeningRows.length}/
                  {catalog.length})
                </h3>
                <p className="text-xs text-slate-500">
                  Tutte le criptovalute presenti nel catalogo (incluse le nuove aggiunte): clicca su
                  &ldquo;Analizza&rdquo; o &ldquo;Carica 365gg&rdquo; per calcolare medie mobili, RSI e MACD.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {onBackfillMissingHistories && (missingHistoryAssets.length > 0 || backfillProgress.running) && (
                  backfillProgress.running ? (
                    <button
                      type="button"
                      onClick={onStopBackfillMissingHistories}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100"
                    >
                      <Square className="w-3 h-3 fill-current" />
                      <span>Ferma coda ({backfillProgress.completedCount}/{backfillProgress.totalCount})</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onBackfillMissingHistories}
                      disabled={refreshProgress.running || missingHistoryAssets.length === 0}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-indigo-900 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100 disabled:opacity-50"
                    >
                      <History className="w-3.5 h-3.5" />
                      <span>Completa storici mancanti ({missingHistoryAssets.length})</span>
                    </button>
                  )
                )}
                <select
                  aria-label="Filtra copertura storico analisi"
                  value={analysisTableFilter}
                  onChange={(e) =>
                    setAnalysisTableFilter(
                      e.target.value as 'ALL' | 'WITH_HISTORY' | 'ACTIVE' | 'MISSING'
                    )
                  }
                  className="px-2.5 py-1.5 text-base sm:text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
                >
                  <option value="ALL">Tutte ({catalog.length})</option>
                  <option value="WITH_HISTORY">
                    Con storico 365gg (
                    {
                      catalog.filter(
                        (a) =>
                          (technicalBySymbol[normalizeCryptoSymbol(a.symbol)]?.barsCount || 0) >= 15
                      ).length
                    }
                    )
                  </option>
                  <option value="ACTIVE">
                    Solo attive in strategia ({catalog.filter((a) => a.active).length})
                  </option>
                  <option value="MISSING">Senza storico 365gg ({missingHistoryAssets.length})</option>
                </select>
                <select
                  aria-label="Filtra categoria screening analisi"
                  value={analysisTableCat}
                  onChange={(e) => setAnalysisTableCat(e.target.value as 'ALL' | CryptoCategory)}
                  className="px-2.5 py-1.5 text-base sm:text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
                >
                  <option value="ALL">Tutte le categorie</option>
                  {CRYPTO_SELECTABLE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {CRYPTO_CATEGORY_LABELS[cat]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {(backfillProgress.running || backfillProgress.totalCount > 0) && backfillProgress.label && (
              <div
                className={`p-3 rounded-xl border text-xs space-y-2 ${
                  backfillProgress.running
                    ? 'bg-indigo-50/70 border-indigo-200 text-indigo-950'
                    : backfillProgress.failedCount > 0
                      ? 'bg-amber-50 border-amber-200 text-amber-900'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {backfillProgress.running ? (
                      backfillProgress.cooldownSeconds > 0 ? (
                        <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                      ) : (
                        <RefreshCw className="w-4 h-4 text-indigo-600 animate-spin shrink-0" />
                      )
                    ) : backfillProgress.failedCount > 0 ? (
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    )}
                    <span className="font-medium">{backfillProgress.label}</span>
                  </div>
                  <div className="flex items-center gap-3 font-mono tabular-nums text-[11px]">
                    <span>
                      Completati: {backfillProgress.completedCount}/{backfillProgress.totalCount}
                    </span>
                    {backfillProgress.retriesCount > 0 && (
                      <span>Retry anti-429: {backfillProgress.retriesCount}</span>
                    )}
                    {backfillProgress.cooldownSeconds > 0 && (
                      <span className="font-semibold text-amber-700">
                        Backoff {backfillProgress.cooldownSeconds}s
                      </span>
                    )}
                  </div>
                </div>
                {backfillProgress.running && (
                  <div className="w-full h-1.5 bg-indigo-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${
                        backfillProgress.cooldownSeconds > 0 ? 'bg-amber-500' : 'bg-indigo-600'
                      }`}
                      style={{ width: `${backfillPct}%` }}
                    />
                  </div>
                )}
                {backfillProgress.errors.length > 0 && (
                  <p className="text-[11px] opacity-85">
                    Non disponibili: {backfillProgress.errors.slice(0, 3).join(' · ')}
                  </p>
                )}
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs min-w-[980px]">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="px-3 py-2 font-medium">Moneta</th>
                    <th className="px-3 py-2 font-medium">Categoria</th>
                    <th className="px-3 py-2 font-medium text-right">Prezzo EUR</th>
                    <th className="px-3 py-2 font-medium text-center">Regime</th>
                    <th className="px-3 py-2 font-medium text-right">Score</th>
                    <th className="px-3 py-2 font-medium text-right">RSI (14)</th>
                    <th className="px-3 py-2 font-medium text-right">7g / 30g / 1A</th>
                    <th className="px-3 py-2 font-medium text-right">Vol. / DD 365g</th>
                    <th className="px-3 py-2 font-medium text-right">Storico</th>
                    <th className="px-3 py-2 font-medium text-right">Azione</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {analysisScreeningRows.map((asset) => {
                    const sym = normalizeCryptoSymbol(asset.symbol);
                    const q = quoteBySym.get(sym);
                    const tech = technicalBySymbol[sym];
                    const hasHistory = Boolean(tech && tech.barsCount >= 15);
                    const isSelected = sym === selectedSymNormalized;
                    const price = q?.priceEur || tech?.latestPriceEur || 0;
                    const r7 = tech?.return7D ?? q?.change7dPct ?? null;
                    const r30 = tech?.return30D ?? q?.change30dPct ?? null;
                    const r1y = tech?.return365D ?? q?.change1yPct ?? null;

                    return (
                      <tr
                        key={asset.id}
                        className={`hover:bg-slate-50/80 ${isSelected ? 'bg-amber-50/60' : ''}`}
                      >
                        <td className="px-3 py-2">
                          <div className="font-semibold text-slate-900">
                            <span className="font-mono">{asset.baseCode}</span> · {asset.name}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {asset.active ? 'Attiva in strategia' : 'Solo catalogo'}
                            {asset.inWatchlist ? ' · Watchlist' : ''}
                          </div>
                        </td>
                        <td className="px-3 py-2 text-slate-600">
                          {CRYPTO_CATEGORY_LABELS[asset.category]}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-900">
                          {price > 0 ? formatCryptoUnitPriceEur(price) : 'N/D'}
                        </td>
                        <td className="px-3 py-2 text-center">
                          {hasHistory && tech ? (
                            <span
                              className={`inline-block px-2 py-0.5 text-[11px] font-medium rounded border ${
                                tech.trendRegime === 'RIALZISTA'
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                  : tech.trendRegime === 'RIBASSISTA'
                                    ? 'bg-red-50 text-red-800 border-red-200'
                                    : 'bg-slate-100 text-slate-700 border-slate-200'
                              }`}
                            >
                              {tech.trendRegime}
                            </span>
                          ) : (
                            <span className="text-slate-400 text-[11px]">Da caricare</span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-slate-900">
                          {tech?.technicalScore !== null && tech?.technicalScore !== undefined
                            ? `${tech.technicalScore}/100`
                            : 'N/D'}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700">
                          {tech?.rsi14 !== null && tech?.rsi14 !== undefined ? tech.rsi14 : 'N/D'}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-[11px]">
                          <span className={r7 !== null && r7 >= 0 ? 'text-emerald-700' : 'text-red-700'}>
                            {r7 !== null ? formatPct(r7) : 'N/D'}
                          </span>
                          {' / '}
                          <span className={r30 !== null && r30 >= 0 ? 'text-emerald-700' : 'text-red-700'}>
                            {r30 !== null ? formatPct(r30) : 'N/D'}
                          </span>
                          {' / '}
                          <span className={r1y !== null && r1y >= 0 ? 'text-emerald-700' : 'text-red-700'}>
                            {r1y !== null ? formatPct(r1y) : 'N/D'}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-[11px] text-slate-600">
                          {tech?.volatilityAnn365Pct !== null &&
                          tech?.volatilityAnn365Pct !== undefined
                            ? `${tech.volatilityAnn365Pct}%`
                            : 'N/D'}{' '}
                          / DD{' '}
                          {tech?.drawdownFromHighPct !== null &&
                          tech?.drawdownFromHighPct !== undefined
                            ? `${tech.drawdownFromHighPct}%`
                            : 'N/D'}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-[11px] text-slate-500">
                          {hasHistory ? `${tech?.barsCount} gg` : 'Assente'}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleAnalyzeSymbol(asset.symbol)}
                              className={`px-2.5 py-1 text-[11px] font-medium rounded border ${
                                isSelected
                                  ? 'bg-slate-900 text-white border-slate-900'
                                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                              }`}
                            >
                              {isSelected ? 'Selezionata' : 'Analizza'}
                            </button>
                            {!hasHistory && onRefreshSingleCrypto && (
                              <button
                                type="button"
                                disabled={refreshingSingleSym === sym}
                                onClick={() => void handleTriggerSingleCryptoAnalysis(asset)}
                                className="px-2 py-1 text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded disabled:opacity-50"
                              >
                                {refreshingSingleSym === sym ? '...' : 'Carica 365gg'}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* SUBTAB: CRYPTO BACKTESTER (SEPARATE FROM ANALYSIS) */}
      {subTab === 'backtest' && (
        <div className="space-y-5">
          {/* Dedicated Crypto Backtester */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <FlaskConical className="w-4 h-4 text-amber-600 shrink-0" />
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Backtester Cripto 24/7 con Fee {settings.tradingFeePct}%
                  </h3>
                  <p className="text-xs text-slate-500">
                    Confronta strategie ribilanciate, Trend Filter SMA50 (causale senza look-ahead
                    bias) o Core BTC/ETH contro Bitcoin e Ethereum su storico 365gg
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex p-1 bg-slate-100 rounded-lg">
                  {(
                    [
                      { id: 'BASE100', label: 'Base 100' },
                      { id: 'EUR', label: 'Valore EUR' },
                      { id: 'DRAWDOWN', label: 'Drawdown %' },
                    ] as const
                  ).map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => setBtChartMode(mode.id)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                        btChartMode === mode.id
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
                {onAskAssistant && (
                  <button
                    type="button"
                    onClick={() =>
                      onAskAssistant(
                        `Spiegami il backtest Crypto 24/7 (modalità ${btMode}, fee ${settings.tradingFeePct}%, riserva ${btMinCash}%, stop loss ${btStopLoss}%) e come interpreta drawdown e Sharpe su √365.`
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-teal-800 bg-teal-50/70 border border-teal-200 rounded-lg hover:bg-teal-50 transition-colors"
                  >
                    <Bot className="w-3.5 h-3.5" />
                    <span>Chiedi ai motori</span>
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
              <div>
                <label className="block text-slate-600 mb-1 font-medium">Strategia</label>
                <select
                  value={btMode}
                  onChange={(e) => setBtMode(e.target.value as CryptoBacktestMode)}
                  className="w-full min-w-0 max-w-full box-border px-3 py-2 text-base sm:text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="REBALANCE_HOLD">Allocazione Ribilanciata</option>
                  <option value="MOMENTUM_SMA50">Momentum Trend (SMA 50)</option>
                  <option value="BTC_ETH_CORE">Core BTC 60% / ETH 40%</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-600 mb-1 font-medium">Orizzonte</label>
                <select
                  value={btHorizon}
                  onChange={(e) => setBtHorizon(e.target.value as CryptoBacktestHorizon)}
                  className="w-full min-w-0 max-w-full box-border px-3 py-2 text-base sm:text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="3M">3 Mesi (90 gg)</option>
                  <option value="6M">6 Mesi (180 gg)</option>
                  <option value="1Y">1 Anno (365 gg)</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-600 mb-1 font-medium">Ribilanciamento</label>
                <select
                  value={btRebalance}
                  onChange={(e) => setBtRebalance(e.target.value as CryptoBacktestRebalance)}
                  className="w-full min-w-0 max-w-full box-border px-3 py-2 text-base sm:text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="NONE">Buy &amp; Hold</option>
                  <option value="WEEKLY">Settimanale</option>
                  <option value="MONTHLY">Mensile</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-600 mb-1 font-medium">Stop-Loss (%)</label>
                <input
                  type="number"
                  min={0}
                  max={80}
                  value={btStopLoss}
                  onChange={(e) => setBtStopLoss(Number(e.target.value) || 0)}
                  className="w-full min-w-0 max-w-full box-border px-3 py-2 text-base sm:text-xs border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1 font-medium">Riserva EUR (%)</label>
                <input
                  type="number"
                  min={0}
                  max={80}
                  value={btMinCash}
                  onChange={(e) => setBtMinCash(Number(e.target.value) || 0)}
                  className="w-full min-w-0 max-w-full box-border px-3 py-2 text-base sm:text-xs border border-slate-300 rounded-lg font-mono"
                />
              </div>
            </div>

            {btMode !== 'BTC_ETH_CORE' && (() => {
              const totalW = btAllocs.reduce((sum, a) => sum + a.weightPct, 0);
              const existingSyms = new Set(btAllocs.map((a) => normalizeCryptoSymbol(a.symbol)));
              const addableCoins = catalog.filter(
                (a) =>
                  a.category !== 'STABLECOIN' &&
                  !existingSyms.has(normalizeCryptoSymbol(a.symbol))
              );
              const nonStablePositions = summary.openPositions.filter(
                (p) => p.category !== 'STABLECOIN' && p.marketValueEur > 0
              );

              return (
                <div className="space-y-3 p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-700">
                      Pesi allocazione cripto · Somma:{' '}
                      <strong
                        className={`font-mono ${
                          Math.abs(totalW - 100) <= 0.1 ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {totalW.toFixed(0)}%
                      </strong>
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          if (totalW <= 0) return;
                          setBtAllocs((prev) =>
                            prev.map((a) => ({
                              ...a,
                              weightPct: Math.round((a.weightPct / totalW) * 100),
                            }))
                          );
                        }}
                        className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100"
                      >
                        Normalizza 100%
                      </button>
                      {nonStablePositions.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            const investedSum = nonStablePositions.reduce(
                              (s, p) => s + p.marketValueEur,
                              0
                            );
                            if (investedSum <= 0) return;
                            setBtAllocs(
                              nonStablePositions.map((p) => ({
                                symbol: normalizeCryptoSymbol(p.symbolKey),
                                weightPct: Math.max(
                                  1,
                                  Math.round((p.marketValueEur / investedSum) * 100)
                                ),
                              }))
                            );
                          }}
                          className="px-2.5 py-1 text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-md hover:bg-amber-100"
                        >
                          Usa portafoglio attuale
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setBtAllocs([
                            { symbol: 'BTC-EUR', weightPct: 45 },
                            { symbol: 'ETH-EUR', weightPct: 30 },
                            { symbol: 'SOL-EUR', weightPct: 15 },
                            { symbol: 'LINK-EUR', weightPct: 10 },
                          ])
                        }
                        className="px-2.5 py-1 text-[11px] font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-100"
                      >
                        Preset Core+Alt
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    {btAllocs.map((item, idx) => (
                      <div
                        key={item.symbol}
                        className="p-2.5 bg-white border border-slate-200 rounded-lg space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <label className="font-mono font-semibold text-slate-800">
                            {normalizeCryptoBaseCode(item.symbol)} (%)
                          </label>
                          {btAllocs.length > 1 && (
                            <button
                              type="button"
                              aria-label={`Rimuovi ${item.symbol} dal backtest`}
                              onClick={() =>
                                setBtAllocs((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="text-slate-400 hover:text-red-700 p-0.5"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={item.weightPct}
                          onChange={(e) => {
                            const val = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                            setBtAllocs((prev) =>
                              prev.map((a, i) => (i === idx ? { ...a, weightPct: val } : a))
                            );
                          }}
                          className="w-full min-w-0 max-w-full box-border px-2.5 py-1.5 text-base sm:text-xs border border-slate-300 rounded font-mono bg-white"
                        />
                      </div>
                    ))}
                  </div>

                  {addableCoins.length > 0 && (
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
                      <select
                        aria-label="Aggiungi moneta al backtest"
                        value={btAddSymbol}
                        onChange={(e) => setBtAddSymbol(e.target.value)}
                        className="w-full sm:w-64 min-w-0 max-w-full box-border px-3 py-2 text-base sm:text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="">Aggiungi moneta dal catalogo...</option>
                        {addableCoins.map((c) => (
                          <option key={c.id} value={normalizeCryptoSymbol(c.symbol)}>
                            {c.baseCode} — {c.name}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={!btAddSymbol}
                        onClick={() => {
                          if (!btAddSymbol) return;
                          setBtAllocs((prev) => [
                            ...prev,
                            { symbol: normalizeCryptoSymbol(btAddSymbol), weightPct: 10 },
                          ]);
                          setBtAddSymbol('');
                        }}
                        className="inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Aggiungi asset</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })()}

            {!backtestResult.canRun ? (
              <div className="p-4 border border-dashed border-slate-200 rounded-lg text-xs text-slate-500">
                {backtestResult.errorMessage}
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span>
                    Finestra simulata 24/7: <strong>{formatDateIt(backtestResult.startDate)}</strong>{' '}
                    → <strong>{formatDateIt(backtestResult.endDate)}</strong> (
                    {backtestResult.daysCount} giorni)
                  </span>
                  <span className="font-mono tabular-nums">
                    Alpha vs BTC:{' '}
                    <strong
                      className={
                        backtestResult.alphaVsBtcPct === null
                          ? 'text-slate-700'
                          : backtestResult.alphaVsBtcPct >= 0
                            ? 'text-emerald-700'
                            : 'text-red-700'
                      }
                    >
                      {backtestResult.alphaVsBtcPct !== null
                        ? formatPct(backtestResult.alphaVsBtcPct)
                        : 'N/D'}
                    </strong>{' '}
                    · Volatilità √365: {backtestResult.volatilityAnnPct.toFixed(1)}% · Giorni pos.:{' '}
                    {backtestResult.winDaysPct.toFixed(0)}%
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs font-mono tabular-nums">
                  <div className="p-3 border border-slate-200 rounded-lg">
                    <p className="font-sans text-[11px] text-slate-500">Valore Finale</p>
                    <p className="font-semibold text-slate-900">
                      {formatEur(backtestResult.finalValueEur)}
                    </p>
                  </div>
                  <div className="p-3 border border-slate-200 rounded-lg">
                    <p className="font-sans text-[11px] text-slate-500">Rendimento Netto</p>
                    <p
                      className={`font-semibold ${
                        backtestResult.totalReturnPct >= 0 ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {formatPct(backtestResult.totalReturnPct)}
                    </p>
                  </div>
                  <div className="p-3 border border-slate-200 rounded-lg">
                    <p className="font-sans text-[11px] text-slate-500">BTC-EUR / ETH-EUR</p>
                    <p className="font-semibold text-slate-900">
                      {backtestResult.btcReturnPct !== null
                        ? formatPct(backtestResult.btcReturnPct)
                        : 'N/D'}{' '}
                      /{' '}
                      {backtestResult.ethReturnPct !== null
                        ? formatPct(backtestResult.ethReturnPct)
                        : 'N/D'}
                    </p>
                  </div>
                  <div className="p-3 border border-slate-200 rounded-lg">
                    <p className="font-sans text-[11px] text-slate-500">Max Drawdown</p>
                    <p className="font-semibold text-red-700">
                      {backtestResult.maxDrawdownPct.toFixed(1)}%
                    </p>
                  </div>
                  <div className="p-3 border border-slate-200 rounded-lg">
                    <p className="font-sans text-[11px] text-slate-500">Sharpe (√365)</p>
                    <p className="font-semibold text-slate-900">
                      {backtestResult.sharpeRatio ?? 'N/D'}
                    </p>
                  </div>
                  <div className="p-3 border border-slate-200 rounded-lg">
                    <p className="font-sans text-[11px] text-slate-500">Fee Simulate</p>
                    <p className="font-semibold text-slate-900">
                      {formatEur(backtestResult.totalFeesEur)} ({backtestResult.tradesCount})
                    </p>
                  </div>
                </div>

                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    {btChartMode === 'DRAWDOWN' ? (
                      <LineChart data={backtestResult.points}>
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis dataKey="dateLabel" tick={{ fontSize: 11 }} minTickGap={24} />
                        <YAxis tick={{ fontSize: 11 }} domain={['auto', 0]} />
                        <Tooltip />
                        <Legend />
                        <ReferenceLine y={0} stroke="#94a3b8" />
                        <Line
                          type="monotone"
                          dataKey="drawdownPct"
                          name="Drawdown Cripto (%)"
                          stroke="#dc2626"
                          strokeWidth={2}
                          dot={false}
                        />
                      </LineChart>
                    ) : btChartMode === 'EUR' ? (
                      <LineChart data={backtestResult.points}>
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis dataKey="dateLabel" tick={{ fontSize: 11 }} minTickGap={24} />
                        <YAxis tick={{ fontSize: 11 }} domain={['auto', 'auto']} />
                        <Tooltip />
                        <Legend />
                        <Line
                          type="monotone"
                          dataKey="portfolioValueEur"
                          name="Controvalore Strategia (EUR)"
                          stroke="#0f766e"
                          strokeWidth={2}
                          dot={false}
                        />
                      </LineChart>
                    ) : (
                      <LineChart data={backtestResult.points}>
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis dataKey="dateLabel" tick={{ fontSize: 11 }} minTickGap={24} />
                        <YAxis tick={{ fontSize: 11 }} domain={['auto', 'auto']} />
                        <Tooltip />
                        <Legend />
                        <Line
                          type="monotone"
                          dataKey="portfolioBase100"
                          name="Strategia Cripto (Base 100)"
                          stroke="#0f766e"
                          strokeWidth={2}
                          dot={false}
                        />
                        <Line
                          type="monotone"
                          dataKey="btcBase100"
                          name="BTC-EUR"
                          stroke="#f59e0b"
                          strokeWidth={1.6}
                          dot={false}
                          connectNulls
                        />
                        <Line
                          type="monotone"
                          dataKey="ethBase100"
                          name="ETH-EUR"
                          stroke="#6366f1"
                          strokeWidth={1.5}
                          dot={false}
                          connectNulls
                        />
                      </LineChart>
                    )}
                  </ResponsiveContainer>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* SUBTAB 4: CRYPTO NEWS & EVENTS CALENDAR */}
      {subTab === 'news' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          <div className="xl:col-span-7 space-y-5 min-w-0">
          {/* Summary since last open + Shared Gemini Quota + AI trigger */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2">
                  <Newspaper className="w-4 h-4 text-amber-600 shrink-0" />
                  <h3 className="text-sm font-semibold text-slate-900">
                    Notizie Crypto &amp; Comunicati Regolatori ({filteredNews.length})
                  </h3>
                </div>
                <p className="text-xs text-slate-600">
                  {effectiveSinceMs > 0
                    ? `Dall'ultima volta che hai aperto l'app (${formatDateTimeIt(
                        new Date(effectiveSinceMs).toISOString()
                      )}): ${newSinceLastOpenStats.count} notizie raccolte${
                        newSinceLastOpenStats.highImpact > 0
                          ? `, ${newSinceLastOpenStats.highImpact} ad alto impatto`
                          : ''
                      }.`
                    : `In archivio ${news.length} notizie crypto verificate dai feed RSS e comunicati ufficiali.`}
                  {newSinceLastOpenStats.heldImpacted.length > 0 && (
                    <span className="font-mono font-semibold text-amber-800 ml-1.5">
                      Esposizione posizioni: {newSinceLastOpenStats.heldImpacted.join(', ')}
                    </span>
                  )}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void onSyncCryptoNews?.(false)}
                  disabled={newsSyncing || !onSyncCryptoNews}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${newsSyncing ? 'animate-spin' : ''}`} />
                  <span>{newsSyncing ? 'Aggiorno RSS...' : 'Aggiorna feed RSS'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void onSyncCryptoNews?.(true)}
                  disabled={newsSyncing || !onSyncCryptoNews}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-amber-600 rounded-lg hover:bg-amber-700 disabled:opacity-50 transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>
                    {newsSyncing ? 'Analisi in corso...' : 'Analizza notizie crypto con AI'}
                  </span>
                </button>
              </div>
            </div>

            {/* Shared Gemini Budget Indicator + Last Sync */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs bg-slate-50 border border-slate-200 rounded-lg p-3">
              <div>
                <p className="text-[11px] text-slate-500">Budget AI Condiviso (Titoli + Crypto)</p>
                <p className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
                  {geminiQuota?.usedCalls ?? 0} /{' '}
                  {geminiQuota?.dailyLimit ?? DEFAULT_GEMINI_DAILY_LIMIT} richieste oggi
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Ripartizione chiamate Gemini</p>
                <p className="font-mono text-slate-700 mt-0.5 tabular-nums">
                  Titoli {geminiQuota?.titoliCalls ?? 0} · Crypto {geminiQuota?.cryptoCalls ?? 0}
                  {(geminiQuota?.assistantCalls ?? 0) > 0
                    ? ` · Assistente ${geminiQuota?.assistantCalls}`
                    : ''}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Ultimo controllo incrementale RSS</p>
                <p className="font-mono text-slate-700 mt-0.5 tabular-nums">
                  {newsMeta?.lastSyncAtIso ? formatDateTimeIt(newsMeta.lastSyncAtIso) : 'In attesa'}
                </p>
              </div>
            </div>

            {newsSyncNotice && (
              <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
                {newsSyncNotice}
              </div>
            )}

            {/* Filters (100% width on iPhone/iPad, >=16px font on mobile) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 pt-1 border-t border-slate-100">
              <div className="min-w-0">
                <label className="block text-[11px] text-slate-500 mb-1">Moneta</label>
                <select
                  aria-label="Filtra notizie per moneta"
                  value={newsCoinFilter}
                  onChange={(e) => setNewsCoinFilter(e.target.value)}
                  className="w-full min-w-0 max-w-full box-border px-2.5 py-2 text-base sm:text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="ALL">Tutte le monete</option>
                  {newsCoinOptions.map((code) => (
                    <option key={code} value={code}>
                      {code} {heldBaseCodes.has(code) ? '(in portafoglio)' : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="min-w-0">
                <label className="block text-[11px] text-slate-500 mb-1">Tema</label>
                <select
                  aria-label="Filtra notizie per tema"
                  value={newsTopicFilter}
                  onChange={(e) => setNewsTopicFilter(e.target.value as CryptoNewsTopic | 'ALL')}
                  className="w-full min-w-0 max-w-full box-border px-2.5 py-2 text-base sm:text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="ALL">Tutti i temi</option>
                  {(Object.keys(CRYPTO_NEWS_TOPIC_LABELS) as CryptoNewsTopic[]).map((topic) => (
                    <option key={topic} value={topic}>
                      {CRYPTO_NEWS_TOPIC_LABELS[topic]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="min-w-0">
                <label className="block text-[11px] text-slate-500 mb-1">Sentiment</label>
                <select
                  aria-label="Filtra notizie per sentiment"
                  value={newsSentimentFilter}
                  onChange={(e) =>
                    setNewsSentimentFilter(
                      e.target.value as 'ALL' | 'POSITIVO' | 'NEUTRALE' | 'NEGATIVO'
                    )
                  }
                  className="w-full min-w-0 max-w-full box-border px-2.5 py-2 text-base sm:text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="ALL">Tutti i sentiment</option>
                  <option value="POSITIVO">Positivo</option>
                  <option value="NEUTRALE">Neutrale</option>
                  <option value="NEGATIVO">Negativo</option>
                </select>
              </div>

              <div className="min-w-0">
                <label className="block text-[11px] text-slate-500 mb-1">Periodo</label>
                <select
                  aria-label="Filtra notizie per periodo"
                  value={newsPeriodFilter}
                  onChange={(e) =>
                    setNewsPeriodFilter(e.target.value as 'ALL' | '24H' | '7D' | '30D')
                  }
                  className="w-full min-w-0 max-w-full box-border px-2.5 py-2 text-base sm:text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="ALL">Tutto lo storico</option>
                  <option value="24H">Ultime 24 ore</option>
                  <option value="7D">Ultimi 7 giorni</option>
                  <option value="30D">Ultimi 30 giorni</option>
                </select>
              </div>

              <div className="min-w-0">
                <label className="block text-[11px] text-slate-500 mb-1">Filtro affidabilità</label>
                <select
                  aria-label="Filtra notizie per conferme o portafoglio"
                  value={newsScopeFilter}
                  onChange={(e) =>
                    setNewsScopeFilter(e.target.value as 'ALL' | 'CONFIRMED' | 'HELD')
                  }
                  className="w-full min-w-0 max-w-full box-border px-2.5 py-2 text-base sm:text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="ALL">Tutte (incluse indiscrezioni)</option>
                  <option value="CONFIRMED">Solo confermate / ufficiali</option>
                  <option value="HELD">Solo su posizioni possedute</option>
                </select>
              </div>
            </div>

            {filteredNews.length === 0 ? (
              <div className="p-6 text-center border border-dashed border-slate-200 rounded-lg text-xs text-slate-500">
                Nessuna notizia corrisponde ai filtri selezionati. Prova a cambiare filtro o premi
                &ldquo;Aggiorna feed RSS&rdquo;.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredNews.map((item) => {
                  const topicLabel =
                    (item.topicTag && CRYPTO_NEWS_TOPIC_LABELS[item.topicTag]) ||
                    CRYPTO_NEWS_CATEGORY_LABELS[item.category];
                  const newsType = item.newsType || 'FATTO';
                  const reliability = item.sourceReliability || 'MEDIA';
                  const horizon = item.horizon || 'MEDIO';
                  const isUnconfirmed = Boolean(
                    item.isUnconfirmed || newsType === 'INDISCREZIONE'
                  );
                  const heldMatches = (item.relatedAssets || [])
                    .map(normalizeCryptoBaseCode)
                    .filter((c) => heldBaseCodes.has(c));

                  return (
                    <article key={item.id} className="py-4 first:pt-0 last:pb-0 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-slate-600">
                          <span className="font-semibold text-slate-800">{topicLabel}</span>
                          <span>·</span>
                          <span>{item.sourceName}</span>
                          <span>·</span>
                          <span>{formatDateIt(item.publishedDate)}</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`px-1.5 py-0.5 border rounded text-[10px] font-semibold ${
                              isUnconfirmed
                                ? 'bg-amber-50 border-amber-300 text-amber-800'
                                : newsType === 'COMUNICATO_UFFICIALE'
                                  ? 'bg-indigo-50 border-indigo-200 text-indigo-800'
                                  : newsType === 'OPINIONE'
                                    ? 'bg-slate-50 border-slate-200 text-slate-700'
                                    : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            }`}
                          >
                            {CRYPTO_NEWS_TYPE_LABELS[newsType]}
                          </span>
                          <span
                            className={`font-semibold ${
                              item.sentiment === 'POSITIVO'
                                ? 'text-emerald-700'
                                : item.sentiment === 'NEGATIVO'
                                  ? 'text-red-700'
                                  : 'text-slate-600'
                            }`}
                          >
                            {item.sentiment} · Impatto {item.impactLevel}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-start justify-between gap-3">
                        <h4 className="text-sm font-semibold text-slate-900">{item.title}</h4>
                        {item.sourceUrl && (
                          <a
                            href={item.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-teal-700 hover:underline shrink-0"
                          >
                            <span>Fonte</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>

                      {isUnconfirmed && (
                        <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5 font-medium">
                          Segnalazione non confermata: nella strategia cripto ha peso minimo
                          (0,20x) fino a riscontro ufficiale.
                        </p>
                      )}

                      <p className="text-xs text-slate-600 leading-relaxed">{item.summary}</p>

                      <div className="text-xs text-slate-800 bg-slate-50 border border-slate-100 rounded-md px-3 py-2 space-y-1">
                        <p>
                          <span className="font-semibold">Esposizione portafoglio e catalogo:</span>{' '}
                          {item.portfolioImpactNote || item.interpretation}
                        </p>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-500">
                          <span>
                            Orizzonte: {CRYPTO_NEWS_HORIZON_LABELS[horizon]} · Affidabilità fonte:{' '}
                            {CRYPTO_NEWS_RELIABILITY_LABELS[reliability]}
                          </span>
                          <span className="text-teal-700 font-semibold">
                            {item.relatedAssets.length > 0
                              ? `[${item.relatedAssets.join(', ')}]`
                              : '[MERCATO]'}
                            {heldMatches.length > 0
                              ? ` · Posizioni aperte: ${heldMatches.join(', ')}`
                              : ''}
                          </span>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* Configurable RSS & Regulators + Health Status Table */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-slate-900">
                Fonti RSS &amp; Regolatori Configurabili + Stato Raccolta
              </h3>
              <p className="text-xs text-slate-500">
                Tutte le richieste vengono eseguite dal server con timeout breve (3,5 s). Puoi
                attivare o disattivare ogni fonte e aggiungere feed HTTPS personalizzati.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                    <th className="py-2 pr-3 font-medium">Attiva</th>
                    <th className="py-2 pr-3 font-medium">Fonte</th>
                    <th className="py-2 pr-3 font-medium">Tipo</th>
                    <th className="py-2 pr-3 font-medium">Stato</th>
                    <th className="py-2 pr-3 font-medium text-right">Voci</th>
                    <th className="py-2 pr-3 font-medium">Ultimo successo</th>
                    <th className="py-2 font-medium text-right">Azioni</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {effectiveRssSources.map((src) => {
                    const st = rssStatusById.get(src.id);
                    const statusVal = src.enabled ? st?.status : 'SKIPPED';
                    return (
                      <tr key={src.id}>
                        <td className="py-2.5 pr-3">
                          <input
                            type="checkbox"
                            aria-label={`Attiva fonte ${src.name}`}
                            checked={src.enabled}
                            disabled={savingSources || !onUpdateNewsSources}
                            onChange={() => void handleToggleRssSource(src.id)}
                            className="w-4 h-4 accent-amber-600 cursor-pointer"
                          />
                        </td>
                        <td className="py-2.5 pr-3">
                          <p className="font-medium text-slate-900">{src.name}</p>
                          {st?.detail && (
                            <p className="text-[11px] text-slate-500 line-clamp-1">{st.detail}</p>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-600 whitespace-nowrap">
                          {src.kind === 'REGULATOR'
                            ? 'Regolatore'
                            : src.kind === 'CUSTOM'
                              ? 'Personalizzata'
                              : 'Editoriale'}
                        </td>
                        <td className={`py-2.5 pr-3 whitespace-nowrap ${rssHealthClass(statusVal)}`}>
                          {rssHealthLabel(statusVal)}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-slate-700">
                          {st?.itemsFetched ?? 0}
                        </td>
                        <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {st?.lastSuccessIso ? formatDateTimeIt(st.lastSuccessIso) : 'Mai'}
                        </td>
                        <td className="py-2.5 text-right">
                          {src.custom ? (
                            <button
                              type="button"
                              aria-label={`Rimuovi fonte ${src.name}`}
                              disabled={savingSources}
                              onClick={() => void handleDeleteCustomRssSource(src.id)}
                              className="p-1 text-slate-500 hover:text-red-700"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-400">Default</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Add custom HTTPS RSS source */}
            <form
              onSubmit={handleAddCustomRssSource}
              className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
            >
              <div className="sm:col-span-3 min-w-0">
                <label className="block text-[11px] text-slate-600 mb-1">Nome fonte RSS</label>
                <input
                  type="text"
                  placeholder="es. Bankless"
                  value={customFeedName}
                  onChange={(e) => setCustomFeedName(e.target.value)}
                  className="w-full min-w-0 max-w-full box-border px-3 py-2 text-base sm:text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div className="sm:col-span-5 min-w-0">
                <label className="block text-[11px] text-slate-600 mb-1">URL Feed (solo HTTPS)</label>
                <input
                  type="url"
                  placeholder="https://..."
                  value={customFeedUrl}
                  onChange={(e) => setCustomFeedUrl(e.target.value)}
                  className="w-full min-w-0 max-w-full box-border px-3 py-2 text-base sm:text-xs border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div className="sm:col-span-2 min-w-0">
                <label className="block text-[11px] text-slate-600 mb-1">Affidabilità</label>
                <select
                  value={customFeedReliability}
                  onChange={(e) =>
                    setCustomFeedReliability(e.target.value as CryptoNewsReliability)
                  }
                  className="w-full min-w-0 max-w-full box-border px-2.5 py-2 text-base sm:text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="ALTA">Alta</option>
                  <option value="MEDIA">Media</option>
                  <option value="BASSA">Bassa</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={savingSources || !onUpdateNewsSources}
                  className="w-full inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Aggiungi feed</span>
                </button>
              </div>
            </form>
            {customFeedError && <p className="text-xs text-red-700">{customFeedError}</p>}
          </section>
          </div>

          {/* Right Column: Crypto Catalysts & Macro Calendar */}
          <section
            aria-label="Calendario eventi macro e catalyst crypto"
            className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4"
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-amber-600 shrink-0" />
                  <h3 className="text-sm font-semibold text-slate-900">
                    Eventi Macro &amp; Catalyst Crypto
                  </h3>
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  {cryptoCalendarEvents.length} in agenda
                </span>
              </div>

              <p className="text-xs text-slate-500">
                Riunioni Fed/BCE, dati inflazione USA/UE che muovono la liquidità globale e catalyst
                crypto ad alto impatto (ETF, upgrade di rete, regolamentazione, sicurezza).
              </p>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <select
                  aria-label="Filtra eventi crypto"
                  value={cryptoEventFilter}
                  onChange={(e) =>
                    setCryptoEventFilter(
                      e.target.value as 'ALL' | 'MACRO' | 'CRYPTO' | 'HIGH'
                    )
                  }
                  className="px-3 py-2 text-base sm:text-xs bg-white border border-slate-300 rounded-lg"
                >
                  <option value="ALL">Tutti gli eventi e catalyst</option>
                  <option value="CRYPTO">Solo catalyst crypto</option>
                  <option value="MACRO">Solo macro Fed/BCE/Inflazione</option>
                  <option value="HIGH">Solo impatto alto</option>
                </select>

                <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeRecentPastEvents}
                    onChange={(e) => setIncludeRecentPastEvents(e.target.checked)}
                    className="w-4 h-4 accent-amber-600"
                  />
                  <span>Includi ultimi 7 gg</span>
                </label>
              </div>
            </div>

            {cryptoCalendarEvents.length === 0 ? (
              <div className="border border-dashed border-slate-200 rounded-lg p-6 text-center space-y-1.5">
                <p className="text-xs font-medium text-slate-800">
                  Nessun evento o catalyst trovato per questo filtro
                </p>
                <p className="text-xs text-slate-500">
                  Aggiorna i feed RSS crypto oppure sincronizza il calendario macro dalla barra
                  superiore.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {cryptoCalendarEvents.map((ev) => (
                  <div key={ev.id} className="py-3 first:pt-0 last:pb-0 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <div className="flex items-center gap-2 font-mono tabular-nums">
                        <span className="font-semibold text-slate-900">
                          {formatDateIt(ev.date)}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-sans font-semibold ${
                            ev.kind === 'MACRO'
                              ? 'bg-indigo-50 text-indigo-800 border border-indigo-200'
                              : 'bg-amber-50 text-amber-800 border border-amber-200'
                          }`}
                        >
                          {ev.kind === 'MACRO' ? 'Macro' : 'Crypto'}
                        </span>
                      </div>
                      <span
                        className={
                          ev.importance === 'ALTO'
                            ? 'text-red-700 font-semibold'
                            : ev.importance === 'MEDIO'
                              ? 'text-amber-700 font-medium'
                              : 'text-slate-500'
                        }
                      >
                        {ev.importance}
                      </span>
                    </div>

                    <p className="text-xs font-semibold text-slate-900 leading-snug">
                      {ev.title}
                    </p>
                    <p className="text-[11px] text-slate-500">{ev.subtitle}</p>

                    {ev.description && (
                      <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">
                        {ev.description}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                      {ev.relatedAssets.length > 0 ? (
                        <div className="flex flex-wrap items-center gap-1">
                          {ev.relatedAssets.slice(0, 4).map((code) => (
                            <span
                              key={code}
                              className="px-1.5 py-0.5 text-[10px] font-mono bg-slate-50 border border-slate-200 rounded text-slate-700"
                            >
                              {code}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span />
                      )}
                      {ev.sourceUrl && (
                        <a
                          href={ev.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-700 hover:underline"
                        >
                          <span>{ev.sourceName || 'Fonte'}</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* SUBTAB: CRYPTO MACRO & ALERTS */}
      {subTab === 'macro' && (
        <CryptoMacroAlertsView
          settings={settings}
          summary={summary}
          catalog={catalog}
          pulse={pulse}
          macroContext={macroContext}
          news={news}
          highImpactAlerts={highImpactAlerts}
          technicalBySymbol={technicalBySymbol}
          refreshRunning={refreshProgress.running}
          onRefreshCrypto={onRefreshCrypto}
          onAnalyzeSymbol={handleAnalyzeSymbol}
          onOpenTrade={onOpenTrade}
          onOpenNews={() => setSubTab('news')}
          onOpenStrategy={() => setSubTab('strategy')}
          onAskAssistant={onAskAssistant}
        />
      )}

      {/* SUBTAB 5: DEDICATED CRYPTO CATALOG */}
      {subTab === 'catalog' && (
        <div className="space-y-5">
          {/* Riepilogo Catalogo Cripto (stile coerente con Portafoglio Titoli) */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 sm:gap-8">
              <div>
                <p className="text-xs text-slate-500">Monete attive</p>
                <p className="text-base font-semibold font-mono tabular-nums text-slate-900">
                  {catalogStats.activeCount} / {catalog.length}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">In Watchlist</p>
                <p className="text-base font-semibold font-mono tabular-nums text-slate-900">
                  {catalogStats.watchlistCount}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Prezzi live 24/7</p>
                <p className="text-base font-semibold font-mono tabular-nums text-slate-900">
                  {catalogStats.liveQuotesCount} / {catalog.length}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Categorie coperte</p>
                <p className="text-base font-semibold font-mono tabular-nums text-slate-900">
                  {catalogStats.categoriesCount} / 5
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {onSyncBuiltInCatalog && (
                <button
                  type="button"
                  onClick={() => void handleSyncBuiltInCatalogClick()}
                  disabled={syncingBuiltIn}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-teal-900 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 disabled:opacity-50 min-h-[38px]"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncingBuiltIn ? 'animate-spin' : ''}`} />
                  <span>
                    {syncingBuiltIn
                      ? 'Sincronizzo...'
                      : missingBuiltInCatalogCount > 0
                        ? `Sincronizza Catalogo (+${missingBuiltInCatalogCount})`
                        : 'Sincronizza Catalogo'}
                  </span>
                </button>
              )}
              {onActivateAllCatalogAssets && catalogStats.activeCount < catalog.length && (
                <button
                  type="button"
                  onClick={() => void handleActivateAllCatalogClick()}
                  disabled={activatingAll}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 disabled:opacity-50 min-h-[38px]"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>
                    {activatingAll
                      ? 'Attivo tutte...'
                      : `Attiva tutte (${catalog.length - catalogStats.activeCount})`}
                  </span>
                </button>
              )}
              {onBackfillMissingHistories &&
                (missingHistoryAssets.length > 0 || backfillProgress.running) &&
                (backfillProgress.running ? (
                  <button
                    type="button"
                    onClick={onStopBackfillMissingHistories}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 min-h-[38px]"
                  >
                    <Square className="w-3 h-3 fill-current" />
                    <span>
                      Ferma coda ({backfillProgress.completedCount}/{backfillProgress.totalCount})
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onBackfillMissingHistories}
                    disabled={refreshProgress.running || missingHistoryAssets.length === 0}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-indigo-900 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100 disabled:opacity-50 min-h-[38px]"
                  >
                    <History className="w-3.5 h-3.5" />
                    <span>Completa storici ({missingHistoryAssets.length})</span>
                  </button>
                ))}
              <button
                type="button"
                onClick={() => void handleLoadTopCrypto()}
                disabled={topLoading}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-amber-900 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 disabled:opacity-50 min-h-[38px]"
              >
                <Compass className="w-3.5 h-3.5" />
                <span>{topLoading ? 'Carico Top 80...' : 'Scopri Top 80 Live'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowManualAdd((v) => !v)}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 min-h-[38px]"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{showManualAdd ? 'Chiudi modulo manuale' : 'Aggiungi Ticker manuale'}</span>
              </button>
            </div>
          </section>

          {builtInSyncNotice && (
            <div className="px-4 py-2.5 bg-teal-50 border border-teal-200 rounded-xl text-xs text-teal-900">
              {builtInSyncNotice}
            </div>
          )}

          {(backfillProgress.running || backfillProgress.totalCount > 0) && backfillProgress.label && (
            <div
              className={`p-3.5 rounded-xl border text-xs space-y-2 ${
                backfillProgress.running
                  ? 'bg-indigo-50/70 border-indigo-200 text-indigo-950'
                  : backfillProgress.failedCount > 0
                    ? 'bg-amber-50 border-amber-200 text-amber-900'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-900'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {backfillProgress.running ? (
                    backfillProgress.cooldownSeconds > 0 ? (
                      <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                    ) : (
                      <RefreshCw className="w-4 h-4 text-indigo-600 animate-spin shrink-0" />
                    )
                  ) : backfillProgress.failedCount > 0 ? (
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  )}
                  <span className="font-medium">{backfillProgress.label}</span>
                </div>
                <div className="flex items-center gap-3 font-mono tabular-nums text-[11px]">
                  <span>
                    Completati: {backfillProgress.completedCount}/{backfillProgress.totalCount}
                  </span>
                  {backfillProgress.retriesCount > 0 && (
                    <span>Retry anti-429: {backfillProgress.retriesCount}</span>
                  )}
                  {backfillProgress.cooldownSeconds > 0 && (
                    <span className="font-semibold text-amber-700">
                      Backoff {backfillProgress.cooldownSeconds}s
                    </span>
                  )}
                </div>
              </div>
              {backfillProgress.running && (
                <div className="w-full h-1.5 bg-indigo-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${
                      backfillProgress.cooldownSeconds > 0 ? 'bg-amber-500' : 'bg-indigo-600'
                    }`}
                    style={{ width: `${backfillPct}%` }}
                  />
                </div>
              )}
              {backfillProgress.errors.length > 0 && (
                <p className="text-[11px] opacity-85">
                  Non disponibili: {backfillProgress.errors.slice(0, 3).join(' · ')}
                </p>
              )}
            </div>
          )}

          {/* Free Data Sources & Fallback Status */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2">
                <Database className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Fonti Dati Gratuite &amp; Fallback Automatico
                  </h3>
                  <p className="text-xs text-slate-500">
                    Le quotazioni live coprono fino a 160 monete in batch EUR; la strategia propone
                    solo le voci <strong>Attive</strong> (escluse le stablecoin di riserva), mentre
                    lo storico 365 giorni prioritizza posizioni aperte e watchlist.
                  </p>
                </div>
              </div>
              <div className="w-full sm:w-auto sm:min-w-[260px]">
                <select
                  aria-label="Fonte dati cripto prioritaria"
                  value={settings.preferredProvider || 'AUTO'}
                  onChange={(e) =>
                    void handleChangeProviderPref(e.target.value as CryptoDataProviderPreference)
                  }
                  className="w-full min-w-0 max-w-full box-border px-3 py-2 text-base sm:text-xs font-medium border border-slate-300 rounded-lg bg-white"
                >
                  {(Object.keys(CRYPTO_PROVIDER_LABELS) as CryptoDataProviderPreference[]).map(
                    (pref) => (
                      <option key={pref} value={pref}>
                        {CRYPTO_PROVIDER_LABELS[pref]}
                      </option>
                    )
                  )}
                </select>
              </div>
            </div>

            {pulse?.providerStatuses && pulse.providerStatuses.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-1 text-xs">
                {pulse.providerStatuses.map((ps) => (
                  <div
                    key={ps.provider}
                    className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg space-y-0.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">{ps.provider}</span>
                      <span className={`font-mono text-[11px] font-semibold ${providerBadgeClass(ps.status)}`}>
                        {providerStatusLabel(ps.status)}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 leading-snug">{ps.detail}</p>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Collapsible Manual Coin Form */}
          {showManualAdd && (
            <section className="bg-white border border-slate-300 rounded-xl p-5 space-y-3">
              <div>
                <h4 className="text-sm font-semibold text-slate-900">
                  Aggiungi Criptovaluta Manuale
                </h4>
                <p className="text-xs text-slate-500">
                  Inserisci ticker (es. JUP, STRK, WLD) e opzionalmente l’ID CoinGecko per quotazioni e
                  storico EUR.
                </p>
              </div>
              <form onSubmit={handleManualAddSubmit} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                <div className="sm:col-span-2">
                  <input
                    type="text"
                    value={manualSymbol}
                    onChange={(e) => setManualSymbol(e.target.value)}
                    placeholder="Ticker (es. JUP)"
                    className="w-full box-border px-3 py-2 text-base sm:text-xs font-mono border border-slate-300 rounded-lg bg-white"
                  />
                </div>
                <div className="sm:col-span-3">
                  <input
                    type="text"
                    value={manualName}
                    onChange={(e) => setManualName(e.target.value)}
                    placeholder="Nome (es. Jupiter)"
                    className="w-full box-border px-3 py-2 text-base sm:text-xs border border-slate-300 rounded-lg bg-white"
                  />
                </div>
                <div className="sm:col-span-3">
                  <input
                    type="text"
                    value={manualCoingeckoId}
                    onChange={(e) => setManualCoingeckoId(e.target.value)}
                    placeholder="CoinGecko ID (opzionale)"
                    className="w-full box-border px-3 py-2 text-base sm:text-xs font-mono border border-slate-300 rounded-lg bg-white"
                  />
                </div>
                <div className="sm:col-span-2">
                  <select
                    aria-label="Categoria moneta manuale"
                    value={manualCategory}
                    onChange={(e) => setManualCategory(e.target.value as CryptoCategory)}
                    className="w-full box-border px-2.5 py-2 text-base sm:text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {CRYPTO_SELECTABLE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {CRYPTO_CATEGORY_LABELS[cat]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <select
                    aria-label="Rischio moneta manuale"
                    value={manualRiskLevel}
                    onChange={(e) => setManualRiskLevel(e.target.value as CryptoRiskLevel)}
                    className="w-full box-border px-2.5 py-2 text-base sm:text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {(Object.keys(CRYPTO_RISK_LEVEL_LABELS) as CryptoRiskLevel[]).map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {CRYPTO_RISK_LEVEL_LABELS[lvl]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-6">
                  <input
                    type="text"
                    value={manualNote}
                    onChange={(e) => setManualNote(e.target.value)}
                    placeholder="Nota sintetica (opzionale)"
                    className="w-full box-border px-3 py-2 text-base sm:text-xs border border-slate-300 rounded-lg bg-white"
                  />
                </div>
                <div className="sm:col-span-4 flex flex-wrap items-center gap-4 text-xs text-slate-700 px-1">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={manualActive}
                      onChange={(e) => setManualActive(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    <span>Attiva in strategia</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={manualWatchlist}
                      onChange={(e) => setManualWatchlist(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    <span>In Watchlist</span>
                  </label>
                </div>
                <div className="sm:col-span-2 flex justify-end">
                  <button
                    type="submit"
                    disabled={manualSaving}
                    className="w-full px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-50"
                  >
                    {manualSaving ? 'Salvataggio...' : 'Salva Moneta'}
                  </button>
                </div>
              </form>
              {manualError && <p className="text-xs text-red-700">{manualError}</p>}
            </section>
          )}

          {/* Top 80 Live Market Cap Import Drawer */}
          {(topResults.length > 0 || topError || topImportNotice) && (
            <section className="bg-white border border-amber-200 rounded-xl p-5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-semibold text-slate-900">
                    Classifica Top Market Cap Live ({topResults.length} criptovalute)
                  </h4>
                  <p className="text-xs text-slate-500">
                    Importa singole monete oppure aggiungi in blocco tutte quelle mancanti nel tuo
                    catalogo.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {topResults.some(
                    (c) =>
                      !catalog.some((a) => normalizeCryptoBaseCode(a.baseCode) === c.baseCode)
                  ) && (
                    <button
                      type="button"
                      onClick={() => void handleImportAllMissingTop()}
                      disabled={importingTop}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-amber-600 rounded-lg hover:bg-amber-700 disabled:opacity-50"
                    >
                      {importingTop
                        ? 'Importo...'
                        : `Importa mancanti (+${
                            topResults.filter(
                              (c) =>
                                !catalog.some(
                                  (a) => normalizeCryptoBaseCode(a.baseCode) === c.baseCode
                                )
                            ).length
                          })`}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setTopResults([]);
                      setTopError('');
                      setTopImportNotice('');
                    }}
                    className="px-2.5 py-1.5 text-xs text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50"
                  >
                    Chiudi
                  </button>
                </div>
              </div>
              {topError && <p className="text-xs text-red-700">{topError}</p>}
              {topImportNotice && (
                <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                  {topImportNotice}
                </p>
              )}
              {topResults.length > 0 && (
                <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {topResults.map((cand) => {
                    const alreadyExists = catalog.some(
                      (a) => normalizeCryptoBaseCode(a.baseCode) === cand.baseCode
                    );
                    const built = buildInputFromTopCandidate(cand);
                    return (
                      <div
                        key={`top_${cand.coingeckoId}_${cand.baseCode}`}
                        className="px-3.5 py-2 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          {cand.marketCapRank && (
                            <span className="inline-block w-9 font-mono text-[11px] text-slate-400">
                              #{cand.marketCapRank}
                            </span>
                          )}
                          <span className="font-mono font-semibold text-slate-900">
                            {cand.baseCode}
                          </span>{' '}
                          <span className="text-slate-700">{cand.name}</span>
                          <span className="text-slate-400 ml-2 text-[11px]">
                            {CRYPTO_CATEGORY_LABELS[built.category]} · {cand.coingeckoId || cand.provider}
                          </span>
                        </div>
                        <button
                          type="button"
                          disabled={alreadyExists || addingCode === cand.baseCode}
                          onClick={() =>
                            void handleAddCandidate(cand, {
                              category: built.category,
                              riskLevel: built.riskLevel,
                              active: false,
                              inWatchlist: false,
                            })
                          }
                          className="px-2.5 py-1 text-[11px] font-medium rounded border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 shrink-0"
                        >
                          {alreadyExists
                            ? 'In catalogo'
                            : addingCode === cand.baseCode
                              ? 'Aggiungo...'
                              : 'Aggiungi'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* Manageable Crypto Catalog & Search */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Catalogo Cripto Completo ({filteredCatalog.length}/{catalog.length} voci)
                </h3>
                <p className="text-xs text-slate-500">
                  Cerca online nuove monete su CoinGecko/Yahoo/Kraken oppure filtra, attiva e
                  classifica quelle già presenti in catalogo.
                </p>
              </div>
            </div>

            {/* External Live Search to Add New Coins */}
            <form onSubmit={handleSearchCrypto} className="space-y-2.5 p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <div className="relative sm:col-span-6 min-w-0 w-full">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cerca online nuova moneta da aggiungere (es. Jupiter, Starknet, Arweave...)"
                    className="w-full min-w-0 max-w-full box-border pl-9 pr-3 py-2 text-base sm:text-xs border border-slate-300 rounded-lg bg-white"
                  />
                </div>
                <div className="sm:col-span-2 min-w-0 w-full">
                  <select
                    aria-label="Categoria per la nuova moneta"
                    value={addCategory}
                    onChange={(e) => setAddCategory(e.target.value as CryptoCategory)}
                    className="w-full min-w-0 max-w-full box-border px-2.5 py-2 text-base sm:text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {CRYPTO_SELECTABLE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {CRYPTO_CATEGORY_LABELS[cat]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2 min-w-0 w-full">
                  <select
                    aria-label="Livello di rischio per la nuova moneta"
                    value={addRiskLevel}
                    onChange={(e) => setAddRiskLevel(e.target.value as CryptoRiskLevel)}
                    className="w-full min-w-0 max-w-full box-border px-2.5 py-2 text-base sm:text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {(Object.keys(CRYPTO_RISK_LEVEL_LABELS) as CryptoRiskLevel[]).map((lvl) => (
                      <option key={lvl} value={lvl}>
                        Rischio: {CRYPTO_RISK_LEVEL_LABELS[lvl]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2 min-w-0 w-full">
                  <button
                    type="submit"
                    disabled={searchLoading}
                    className="w-full px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 min-h-[38px]"
                  >
                    {searchLoading ? 'Ricerca...' : 'Cerca Online'}
                  </button>
                </div>
              </div>
            </form>

            {searchError && <p className="text-xs text-red-700">{searchError}</p>}

            {searchResults.length > 0 && (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {searchResults.slice(0, 12).map((cand) => {
                  const alreadyExists = catalog.some(
                    (a) => normalizeCryptoBaseCode(a.baseCode) === cand.baseCode
                  );
                  return (
                    <div
                      key={`${cand.coingeckoId}_${cand.baseCode}`}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-mono font-semibold text-slate-900">
                          {cand.baseCode}
                        </span>{' '}
                        <span className="text-slate-700">{cand.name}</span>
                        <span className="text-slate-400 ml-2 font-mono text-[11px]">
                          {cand.coingeckoId || 'fallback'} ·{' '}
                          {cand.marketCapRank ? `Rank #${cand.marketCapRank}` : cand.provider}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={alreadyExists || addingCode === cand.baseCode}
                        onClick={() => void handleAddCandidate(cand)}
                        className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 shrink-0"
                      >
                        {alreadyExists
                          ? 'Già in catalogo'
                          : addingCode === cand.baseCode
                            ? 'Aggiungo...'
                            : 'Aggiungi'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Local Catalog Filters (matching Portafoglio Titoli) */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-3 flex-1">
                <div className="relative flex-1 min-w-[220px] max-w-sm">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={catalogLocalSearch}
                    onChange={(e) => setCatalogLocalSearch(e.target.value)}
                    placeholder="Filtra catalogo (ticker, nome, ID API)..."
                    className="w-full pl-9 pr-3 py-2 text-base sm:text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={catalogOnlyActive}
                    onChange={(e) => setCatalogOnlyActive(e.target.checked)}
                    className="rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                  />
                  <span>Solo attive</span>
                </label>

                <select
                  aria-label="Filtra catalogo per rischio"
                  value={catalogRiskFilter}
                  onChange={(e) =>
                    setCatalogRiskFilter(e.target.value as 'ALL' | CryptoRiskLevel)
                  }
                  className="px-2.5 py-2 text-base sm:text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
                >
                  <option value="ALL">Tutti i rischi</option>
                  {(Object.keys(CRYPTO_RISK_LEVEL_LABELS) as CryptoRiskLevel[]).map((lvl) => (
                    <option key={lvl} value={lvl}>
                      Rischio: {CRYPTO_RISK_LEVEL_LABELS[lvl]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
                {(
                  [
                    ['ALL', 'Tutte'],
                    ['WATCHLIST', 'Watchlist'],
                    ['RISERVA_VALORE', 'Riserva Valore'],
                    ['SMART_CONTRACT', 'Smart Contract'],
                    ['INFRA', 'Infra / DeFi / L2'],
                    ['ALT', 'Alt'],
                    ['STABLECOIN', 'Stablecoin'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setCatalogCategoryFilter(key)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      catalogCategoryFilter === key
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto pt-1">
              <table className="w-full text-left text-xs min-w-[1100px]">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="px-3 py-2.5 font-medium">Moneta / ID API</th>
                    <th className="px-3 py-2.5 font-medium">Categoria</th>
                    <th className="px-3 py-2.5 font-medium">Rischio</th>
                    <th className="px-3 py-2.5 font-medium text-center">Stato</th>
                    <th className="px-3 py-2.5 font-medium text-center">Watchlist</th>
                    <th className="px-3 py-2.5 font-medium text-right">Prezzo EUR (24/7)</th>
                    <th className="px-3 py-2.5 font-medium text-right">24h / 7g</th>
                    <th className="px-3 py-2.5 font-medium text-right">30g / 1A</th>
                    <th className="px-3 py-2.5 font-medium text-right">Cap. / Vol. 24h</th>
                    <th className="px-3 py-2.5 font-medium text-right">ATH (Dist.)</th>
                    <th className="px-3 py-2.5 font-medium text-right">Offerta Circ. / Max</th>
                    <th className="px-3 py-2.5 font-medium text-right">Azioni</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredCatalog.length === 0 ? (
                    <tr>
                      <td colSpan={12} className="px-4 py-8 text-center text-xs text-slate-500">
                        Nessuna criptovaluta corrisponde ai filtri selezionati.
                      </td>
                    </tr>
                  ) : (
                    filteredCatalog.map((asset) => {
                      const sym = normalizeCryptoSymbol(asset.symbol);
                      const isHeld = heldBaseCodes.has(normalizeCryptoBaseCode(asset.baseCode));
                      const q = quoteBySym.get(sym);
                      const tech = technicalBySymbol[sym];
                      const riskLvl = getCryptoAssetRiskLevel(asset);
                      const chg30 = q?.change30dPct ?? tech?.return30D ?? null;
                      const chg1y = q?.change1yPct ?? tech?.return365D ?? null;
                      const catOptions = CRYPTO_SELECTABLE_CATEGORIES.includes(asset.category)
                        ? CRYPTO_SELECTABLE_CATEGORIES
                        : [asset.category, ...CRYPTO_SELECTABLE_CATEGORIES];

                      return (
                        <tr
                          key={asset.id}
                          className={`hover:bg-slate-50/70 ${!asset.active ? 'opacity-65' : ''}`}
                        >
                          <td className="px-3 py-2.5">
                            <div className="font-semibold text-slate-900">
                              <span className="font-mono">{asset.baseCode}</span> · {asset.name}
                            </div>
                            <div className="text-[11px] font-mono text-slate-400">
                              {asset.coingeckoId || asset.symbol}
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            <select
                              aria-label={`Categoria ${asset.baseCode}`}
                              value={asset.category}
                              onChange={(e) => {
                                const nextCat = e.target.value as CryptoCategory;
                                void onToggleCatalogFlag(asset.id, {
                                  category: nextCat,
                                  ...(nextCat === 'STABLECOIN'
                                    ? { riskLevel: 'BASSO', riskTier: 'CORE' }
                                    : {}),
                                });
                              }}
                              className="w-full min-w-[140px] box-border px-2 py-1 text-base sm:text-xs border border-slate-200 rounded bg-white text-slate-700"
                            >
                              {catOptions.map((cat) => (
                                <option key={cat} value={cat}>
                                  {CRYPTO_CATEGORY_LABELS[cat]}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-3 py-2.5">
                            <select
                              aria-label={`Rischio ${asset.baseCode}`}
                              value={riskLvl}
                              onChange={(e) =>
                                void onToggleCatalogFlag(asset.id, {
                                  riskLevel: e.target.value as CryptoRiskLevel,
                                })
                              }
                              className="w-full min-w-[110px] box-border px-2 py-1 text-base sm:text-xs border border-slate-200 rounded bg-white text-slate-700"
                            >
                              {(Object.keys(CRYPTO_RISK_LEVEL_LABELS) as CryptoRiskLevel[]).map(
                                (lvl) => (
                                  <option key={lvl} value={lvl}>
                                    {CRYPTO_RISK_LEVEL_LABELS[lvl]}
                                  </option>
                                )
                              )}
                            </select>
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            <button
                              type="button"
                              onClick={() =>
                                onToggleCatalogFlag(asset.id, { active: !asset.active })
                              }
                              className={`px-2 py-1 text-[11px] font-medium rounded border ${
                                asset.active
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                  : 'bg-slate-100 text-slate-500 border-slate-200'
                              }`}
                            >
                              {asset.active ? 'Attivo' : 'Disattivo'}
                            </button>
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            <button
                              type="button"
                              onClick={() =>
                                onToggleCatalogFlag(asset.id, { inWatchlist: !asset.inWatchlist })
                              }
                              className={`px-2 py-1 text-[11px] rounded border ${
                                asset.inWatchlist
                                  ? 'bg-teal-50 text-teal-800 border-teal-200'
                                  : 'bg-white text-slate-500 border-slate-200'
                              }`}
                            >
                              {asset.inWatchlist ? 'Sì' : 'No'}
                            </button>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                            <div className="text-slate-900 font-semibold">
                              {q && q.priceEur > 0 ? formatCryptoUnitPriceEur(q.priceEur) : 'N/D'}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {q?.fetchedAtIso
                                ? `${formatDateTimeIt(q.fetchedAtIso)} · ${q.provider}`
                                : 'Da aggiornare'}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                            <div
                              className={
                                !q
                                  ? 'text-slate-400'
                                  : q.change24hPct >= 0
                                    ? 'text-emerald-700'
                                    : 'text-red-700'
                              }
                            >
                              {q ? formatPct(q.change24hPct) : 'N/D'}
                            </div>
                            <div
                              className={`text-[11px] ${
                                !q
                                  ? 'text-slate-400'
                                  : q.change7dPct >= 0
                                    ? 'text-emerald-700'
                                    : 'text-red-700'
                              }`}
                            >
                              7g: {q ? formatPct(q.change7dPct) : 'N/D'}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                            <div
                              className={
                                chg30 === null
                                  ? 'text-slate-400'
                                  : chg30 >= 0
                                    ? 'text-emerald-700'
                                    : 'text-red-700'
                              }
                            >
                              {chg30 !== null ? formatPct(chg30) : 'N/D'}
                            </div>
                            <div
                              className={`text-[11px] ${
                                chg1y === null
                                  ? 'text-slate-400'
                                  : chg1y >= 0
                                    ? 'text-emerald-700'
                                    : 'text-red-700'
                              }`}
                            >
                              1A: {chg1y !== null ? formatPct(chg1y) : 'N/D'}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">
                            <div>
                              {q && q.marketCapEur > 0
                                ? `${formatCryptoSupply(q.marketCapEur)} €`
                                : 'N/D'}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              Vol:{' '}
                              {q && q.volume24hEur > 0
                                ? `${formatCryptoSupply(q.volume24hEur)} €`
                                : 'N/D'}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                            <div className="text-slate-900">
                              {q && q.athEur > 0 ? formatCryptoUnitPriceEur(q.athEur) : 'N/D'}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {q && q.athEur > 0 ? formatPct(q.athChangePct) : 'N/D'}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">
                            <div>{formatCryptoSupply(q?.circulatingSupply)}</div>
                            <div className="text-[11px] text-slate-500">
                              Max:{' '}
                              {q?.maxSupply && q.maxSupply > 0
                                ? formatCryptoSupply(q.maxSupply)
                                : q?.circulatingSupply
                                  ? 'Illimitata / N/D'
                                  : 'N/D'}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleAnalyzeSymbol(asset.symbol)}
                                className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded"
                              >
                                Grafico
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenTrade({
                                    type: 'BUY',
                                    symbol: asset.symbol,
                                    baseCode: asset.baseCode,
                                    assetName: asset.name,
                                    category: asset.category,
                                    priceEur: q?.priceEur || 0,
                                  })
                                }
                                className="px-2.5 py-1 text-[11px] font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 rounded"
                              >
                                Compra
                              </button>
                              {onDeleteCatalogAsset &&
                                !isHeld &&
                                asset.baseCode !== 'BTC' &&
                                asset.baseCode !== 'ETH' &&
                                (confirmDeleteAssetId === asset.id ? (
                                  <span className="inline-flex items-center gap-1 ml-1">
                                    <button
                                      type="button"
                                      disabled={deletingAssetId === asset.id}
                                      onClick={() => void handleConfirmDeleteAsset(asset.id)}
                                      className="px-1.5 py-1 text-[10px] font-semibold text-white bg-red-600 hover:bg-red-700 rounded disabled:opacity-50"
                                    >
                                      Conferma
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteAssetId(null)}
                                      className="px-1.5 py-1 text-[10px] text-slate-600 bg-slate-100 hover:bg-slate-200 rounded"
                                    >
                                      Annulla
                                    </button>
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    aria-label={`Rimuovi ${asset.baseCode} dal catalogo`}
                                    onClick={() => setConfirmDeleteAssetId(asset.id)}
                                    className="p-1 text-slate-400 hover:text-red-600 rounded"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                ))}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-500">
                Lo storico acquisti e vendite è gestito nella scheda dedicata Operazioni Crypto.
              </span>
              <button
                type="button"
                onClick={() => setSubTab('transactions')}
                className="font-semibold text-amber-700 hover:text-amber-800"
              >
                Apri Operazioni Crypto ({transactions.length}) &rarr;
              </button>
            </div>
          </section>
        </div>
      )}

      {/* SUBTAB: DEDICATED CRYPTO TRANSACTIONS */}
      {subTab === 'transactions' && (
        <CryptoTransactionsView
          transactions={transactions}
          onOpenNewTrade={() => onOpenTrade(null)}
          onExportExcel={onExportExcel}
          onEditTransaction={onEditTransaction}
          onDeleteTransaction={onDeleteTransaction}
        />
      )}

      {/* SUBTAB 6: DEDICATED CRYPTO SETTINGS & RESET */}
      {subTab === 'settings' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <form
            onSubmit={handleSaveSettingsForm}
            className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
          >
            <div className="flex items-center gap-2">
              <Settings className="w-4 h-4 text-teal-700" />
              <h3 className="text-sm font-semibold text-slate-900">
                Regole &amp; Parametri Conto Cripto
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-slate-700 font-medium mb-1">
                  Capitale Iniziale (EUR)
                </label>
                <input
                  type="number"
                  min={0}
                  value={formInitialCap}
                  onChange={(e) => setFormInitialCap(e.target.value)}
                  className="w-full min-w-0 max-w-full box-border px-3 py-2 text-base sm:text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-700 font-medium mb-1">
                  Commissioni e spread simulati (%)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  max={10}
                  value={formFeePct}
                  onChange={(e) => setFormFeePct(e.target.value)}
                  className="w-full min-w-0 max-w-full box-border px-3 py-2 text-base sm:text-sm border border-slate-300 rounded-lg font-mono"
                />
                <p className="text-[11px] text-slate-500 mt-1">Default prudente 0,4% per operazione</p>
              </div>
              <div>
                <label className="block text-slate-700 font-medium mb-1">
                  Peso Max Singolo Asset (%)
                </label>
                <input
                  type="number"
                  min={5}
                  max={100}
                  value={formMaxAsset}
                  onChange={(e) => setFormMaxAsset(e.target.value)}
                  className="w-full min-w-0 max-w-full box-border px-3 py-2 text-base sm:text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-700 font-medium mb-1">
                  Quota Min. Core BTC+ETH (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={formMinCore}
                  onChange={(e) => setFormMinCore(e.target.value)}
                  className="w-full min-w-0 max-w-full box-border px-3 py-2 text-base sm:text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-700 font-medium mb-1">
                  Liquidità Min. (EUR + Stable) (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={formMinCash}
                  onChange={(e) => setFormMinCash(e.target.value)}
                  className="w-full min-w-0 max-w-full box-border px-3 py-2 text-base sm:text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-700 font-medium mb-1">
                  Posizioni Minime Target
                </label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={formMinPos}
                  onChange={(e) => setFormMinPos(e.target.value)}
                  className="w-full min-w-0 max-w-full box-border px-3 py-2 text-base sm:text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-700 font-medium mb-1">
                  Stop-Loss Predefinito (-%)
                </label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={formStopLoss}
                  onChange={(e) => setFormStopLoss(e.target.value)}
                  className="w-full min-w-0 max-w-full box-border px-3 py-2 text-base sm:text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-700 font-medium mb-1">
                  Take-Profit Target (+%)
                </label>
                <input
                  type="number"
                  min={5}
                  max={500}
                  value={formTakeProfit}
                  onChange={(e) => setFormTakeProfit(e.target.value)}
                  className="w-full min-w-0 max-w-full box-border px-3 py-2 text-base sm:text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-slate-700 font-medium mb-1">
                  Fonte Dati Cripto Predefinita (piani gratuiti)
                </label>
                <select
                  value={formProvider}
                  onChange={(e) =>
                    setFormProvider(e.target.value as CryptoDataProviderPreference)
                  }
                  className="w-full min-w-0 max-w-full box-border px-3 py-2 text-base sm:text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {(Object.keys(CRYPTO_PROVIDER_LABELS) as CryptoDataProviderPreference[]).map(
                    (pref) => (
                      <option key={pref} value={pref}>
                        {CRYPTO_PROVIDER_LABELS[pref]}
                      </option>
                    )
                  )}
                </select>
              </div>
            </div>

            {settingsMsg && <p className="text-xs text-teal-700 font-medium">{settingsMsg}</p>}

            <button
              type="submit"
              disabled={savingSettings}
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50"
            >
              {savingSettings ? 'Salvataggio...' : 'Salva regole cripto'}
            </button>
          </form>

          {/* Unified Reset Card defaulting to Crypto */}
          <ResetExperimentCard
            defaultScope="crypto"
            titoliSettings={titoliSettings}
            cryptoSettings={settings}
            onDownloadBackup={onDownloadBackup}
            onConfirmReset={onResetUnified}
          />
        </div>
      )}

      {/* Crypto Risk & Educational Disclaimer */}
      <footer className="bg-amber-50/70 border border-amber-200 rounded-xl px-4 py-3 text-xs text-amber-900">
        Strumento a scopo educativo e di simulazione, non è consulenza finanziaria. Nessun
        rendimento è garantito. <strong>Le criptovalute sono molto volatili e si può perdere l&rsquo;intero capitale.</strong>
      </footer>
    </div>
  );
};
