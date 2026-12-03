import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowLeftRight,
  BookOpen,
  Bot,
  Briefcase,
  Compass,
  FileBarChart2,
  FlaskConical,
  LayoutDashboard,
  LineChart as LineChartIcon,
  Moon,
  MoreHorizontal,
  Newspaper,
  Plus,
  RefreshCw,
  Settings as SettingsIcon,
  ShieldAlert,
  Sun,
  X,
} from 'lucide-react';
import { AddProductModal } from './components/AddProductModal';
import { AnalysisView } from './components/AnalysisView';
import { AssistantDrawer } from './components/AssistantDrawer';
import { AuthGate } from './components/AuthGate';
import { BacktestView } from './components/BacktestView';
import { CatalogView } from './components/CatalogView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { MacroAlertsView } from './components/MacroAlertsView';
import { NewsView } from './components/NewsView';
import { OperatorsReportsView } from './components/OperatorsReportsView';
import { OverviewView } from './components/OverviewView';
import { PortfolioView } from './components/PortfolioView';
import { ReferencePriceModal } from './components/ReferencePriceModal';
import { SettingsView } from './components/SettingsView';
import { StrategyView } from './components/StrategyView';
import { TransactionModal } from './components/TransactionModal';
import { TransactionsView } from './components/TransactionsView';
import { auth, AUTHORIZED_OWNER_EMAIL } from './lib/firebase';
import { useTheme } from './lib/theme';
import { exportPortfolioHistoryToExcel } from './lib/excelExport';
import {
  computeNewsPortfolioLinks,
  computePortfolioExposures,
  evaluatePortfolioAlerts,
} from './lib/macroPortfolioEngine';
import {
  computePortfolioSummary,
  formatDateTimeIt,
  formatEur,
  getDefaultPortfolioSettings,
  getSixMonthTrialStatus,
  getTodayIsoDate,
  normalizeSymbolKey,
} from './lib/portfolioEngine';
import {
  computeSessionDiff,
  generateStrategySuggestions,
} from './lib/strategyEngine';
import { computeTechnicalAnalysis } from './lib/technicalEngine';
import {
  ensureDefaultMarketConfig,
  seedInitialCatalogIfEmpty,
  subscribeCatalog,
  subscribeMarketConfig,
  subscribeMarketQuotes,
  updateCatalogProductFlags,
  updateMarketConfigState,
  upsertCatalogProduct,
} from './services/firestoreCatalog';
import { subscribeMarketFundamentals } from './services/firestoreFundamentals';
import { subscribeMarketHistory } from './services/firestoreHistory';
import {
  subscribeMacroContext,
  subscribePortfolioAlerts,
  syncDetectedAlertsToFirestore,
} from './services/firestoreMacroAlerts';
import { subscribeMarketEvents, subscribeMarketNews } from './services/firestoreNews';
import {
  createTransaction,
  deleteTransaction,
  ensureDefaultPortfolioSettings,
  subscribePortfolioSettings,
  subscribePositionReferences,
  subscribeTransactions,
  updatePortfolioSettings,
  updateTransaction,
  upsertPositionReference,
} from './services/firestorePortfolio';
import {
  resetStrategySuggestionStatus,
  saveStrategySuggestionDecision,
  subscribeStrategyMeta,
  subscribeStrategySuggestions,
  upsertStrategyMeta,
} from './services/firestoreStrategy';
import { subscribeSavedBacktests } from './services/firestoreBacktest';
import { subscribeDashboardLayout } from './services/firestoreDashboard';
import {
  subscribeOperatorHoldings,
  subscribePortfolioReports,
} from './services/firestoreOperatorsReports';
import { buildAssistantContextSnapshot } from './services/assistantService';
import { resetAllExperimentData } from './services/firestoreReset';
import { runMarketRefreshSequence } from './services/marketRefreshService';
import {
  CatalogProduct,
  CatalogProductInput,
  DashboardLayoutConfig,
  FinecoAvailability,
  MacroContext,
  MarketConfig,
  MarketEventItem,
  MarketFundamental,
  MarketHistorySeries,
  MarketNewsItem,
  MarketOperatorSnapshot,
  MarketProviderPreference,
  MarketQuote,
  OpenPosition,
  PortfolioAlertRecord,
  PortfolioReportRecord,
  PortfolioSettings,
  PositionReference,
  PrefillSuggestionTrade,
  RefreshProgressState,
  SavedBacktestRecord,
  StrategyMetaRecord,
  StrategyRiskProfile,
  StrategySuggestionDraft,
  StrategySuggestionRecord,
  TechnicalAnalysisSummary,
  Transaction,
  TransactionInput,
  TransactionType,
} from './types/portfolio';

type ActiveTab =
  | 'overview'
  | 'portfolio'
  | 'strategy'
  | 'backtest'
  | 'analysis'
  | 'news'
  | 'macro'
  | 'reports'
  | 'catalog'
  | 'transactions'
  | 'settings';

const NAV_ITEMS: {
  id: ActiveTab;
  label: string;
  mobileLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'overview', label: 'Panoramica', mobileLabel: 'Home', icon: LayoutDashboard },
  { id: 'portfolio', label: 'Portafoglio', mobileLabel: 'Portaf.', icon: Briefcase },
  { id: 'strategy', label: 'Strategia', mobileLabel: 'Strategia', icon: Compass },
  { id: 'backtest', label: 'Backtest', mobileLabel: 'Backtest', icon: FlaskConical },
  { id: 'analysis', label: 'Analisi', mobileLabel: 'Analisi', icon: LineChartIcon },
  { id: 'news', label: 'Notizie & Eventi', mobileLabel: 'Notizie', icon: Newspaper },
  { id: 'macro', label: 'Macro & Allarmi', mobileLabel: 'Macro', icon: ShieldAlert },
  { id: 'reports', label: 'Operatori & Report', mobileLabel: 'Report', icon: FileBarChart2 },
  { id: 'catalog', label: 'Catalogo', mobileLabel: 'Catalogo', icon: BookOpen },
  { id: 'transactions', label: 'Operazioni', mobileLabel: 'Operaz.', icon: ArrowLeftRight },
  { id: 'settings', label: 'Impostazioni', mobileLabel: 'Impost.', icon: SettingsIcon },
];

const MOBILE_PRIMARY_TABS: ActiveTab[] = [
  'overview',
  'portfolio',
  'strategy',
  'analysis',
  'news',
];

const TAB_TITLES: Record<ActiveTab, string> = {
  overview: 'Panoramica Portafoglio',
  portfolio: 'Posizioni Aperte',
  strategy: 'Strategia e Suggerimenti Operativi',
  backtest: 'Backtest Storico con Commissioni',
  analysis: 'Analisi Tecnica e Fondamentale',
  news: 'Notizie e Calendario Eventi',
  macro: 'Contesto Macro, Impatti e Allarmi',
  reports: 'Operatori 13F, Insider e Report',
  catalog: 'Catalogo Prodotti',
  transactions: 'Storico Operazioni',
  settings: 'Impostazioni Conto Virtuale',
};

function InvestmentLabWorkspace({ user }: { user: User }) {
  const { isDark, toggleTheme } = useTheme();
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [selectedAnalysisTicker, setSelectedAnalysisTicker] = useState('VWCE.DE');
  const [settings, setSettings] = useState<PortfolioSettings | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [positionRefs, setPositionRefs] = useState<PositionReference[]>([]);
  const [catalog, setCatalog] = useState<CatalogProduct[]>([]);
  const [marketQuotes, setMarketQuotes] = useState<MarketQuote[]>([]);
  const [marketHistory, setMarketHistory] = useState<MarketHistorySeries[]>([]);
  const [marketFundamentals, setMarketFundamentals] = useState<MarketFundamental[]>([]);
  const [marketNews, setMarketNews] = useState<MarketNewsItem[]>([]);
  const [marketEvents, setMarketEvents] = useState<MarketEventItem[]>([]);
  const [macroContext, setMacroContext] = useState<MacroContext | null>(null);
  const [portfolioAlerts, setPortfolioAlerts] = useState<PortfolioAlertRecord[]>([]);
  const [strategyRecords, setStrategyRecords] = useState<StrategySuggestionRecord[]>([]);
  const [strategyMeta, setStrategyMeta] = useState<StrategyMetaRecord | null>(null);
  const [savedBacktests, setSavedBacktests] = useState<SavedBacktestRecord[]>([]);
  const [operatorHoldings, setOperatorHoldings] = useState<MarketOperatorSnapshot[]>([]);
  const [savedReports, setSavedReports] = useState<PortfolioReportRecord[]>([]);
  const [dashboardLayout, setDashboardLayout] = useState<DashboardLayoutConfig | null>(null);
  const [marketConfig, setMarketConfig] = useState<MarketConfig | null>(null);
  const [dataReady, setDataReady] = useState(false);
  const [txReady, setTxReady] = useState(false);
  const [catalogReady, setCatalogReady] = useState(false);
  const [alertsReady, setAlertsReady] = useState(false);
  const [strategyMetaReady, setStrategyMetaReady] = useState(false);

  // Refresh state
  const [refreshProgress, setRefreshProgress] = useState<RefreshProgressState>({
    running: false,
    step: 0,
    totalSteps: 0,
    pct: 0,
    label: '',
    errors: [],
  });
  const [showErrorBanner, setShowErrorBanner] = useState(true);
  const refreshInFlightRef = useRef(false);
  const alertSyncInFlightRef = useRef(false);
  const baselineMetaInitializedRef = useRef(false);
  const baselineMetaRef = useRef<StrategyMetaRecord | null>(null);
  const checkpointSavedThisSessionRef = useRef(false);

  // Modals state
  const [tradeModalOpen, setTradeModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [prefillPos, setPrefillPos] = useState<OpenPosition | null>(null);
  const [prefillCatalog, setPrefillCatalog] = useState<{
    product: CatalogProduct;
    quote?: MarketQuote;
  } | null>(null);
  const [prefillSuggestion, setPrefillSuggestion] =
    useState<PrefillSuggestionTrade | null>(null);
  const [applyingDraft, setApplyingDraft] = useState<StrategySuggestionDraft | null>(null);
  const [prefillType, setPrefillType] = useState<TransactionType>('BUY');
  const [refPriceModalPos, setRefPriceModalPos] = useState<OpenPosition | null>(null);
  const [addProductOpen, setAddProductOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [assistantPendingPrompt, setAssistantPendingPrompt] = useState<string | null>(null);

  const openAssistant = useCallback((prompt?: string) => {
    if (prompt && prompt.trim().length > 0) {
      setAssistantPendingPrompt(prompt.trim());
    }
    setAssistantOpen(true);
  }, []);

  useEffect(() => {
    let unsubSettings: (() => void) | undefined;
    let unsubTx: (() => void) | undefined;
    let unsubRefs: (() => void) | undefined;
    let unsubCatalog: (() => void) | undefined;
    let unsubQuotes: (() => void) | undefined;
    let unsubHistory: (() => void) | undefined;
    let unsubFundamentals: (() => void) | undefined;
    let unsubNews: (() => void) | undefined;
    let unsubEvents: (() => void) | undefined;
    let unsubMacro: (() => void) | undefined;
    let unsubAlerts: (() => void) | undefined;
    let unsubStrategySuggestions: (() => void) | undefined;
    let unsubStrategyMeta: (() => void) | undefined;
    let unsubBacktests: (() => void) | undefined;
    let unsubOperators: (() => void) | undefined;
    let unsubReports: (() => void) | undefined;
    let unsubDashboard: (() => void) | undefined;
    let unsubConfig: (() => void) | undefined;
    let cancelled = false;

    const init = async () => {
      try {
        await Promise.all([
          ensureDefaultPortfolioSettings(user.uid),
          ensureDefaultMarketConfig(user.uid),
          seedInitialCatalogIfEmpty(user.uid),
        ]);
      } catch (err) {
        console.error('Errore inizializzazione dati Firestore:', err);
      }
      if (cancelled) return;

      unsubSettings = subscribePortfolioSettings(user.uid, (s) => {
        setSettings(s || getDefaultPortfolioSettings(user.uid));
        setDataReady(true);
      });
      unsubTx = subscribeTransactions(user.uid, (items) => {
        setTransactions(items);
        setTxReady(true);
      });
      unsubRefs = subscribePositionReferences(user.uid, setPositionRefs);
      unsubCatalog = subscribeCatalog(user.uid, (items) => {
        setCatalog(items);
        setCatalogReady(true);
      });
      unsubQuotes = subscribeMarketQuotes(user.uid, setMarketQuotes);
      unsubHistory = subscribeMarketHistory(user.uid, setMarketHistory);
      unsubFundamentals = subscribeMarketFundamentals(user.uid, setMarketFundamentals);
      unsubNews = subscribeMarketNews(user.uid, setMarketNews);
      unsubEvents = subscribeMarketEvents(user.uid, setMarketEvents);
      unsubMacro = subscribeMacroContext(user.uid, setMacroContext);
      unsubAlerts = subscribePortfolioAlerts(user.uid, (items) => {
        setPortfolioAlerts(items);
        setAlertsReady(true);
      });
      unsubStrategySuggestions = subscribeStrategySuggestions(
        user.uid,
        setStrategyRecords
      );
      unsubStrategyMeta = subscribeStrategyMeta(user.uid, (meta) => {
        if (!baselineMetaInitializedRef.current) {
          baselineMetaInitializedRef.current = true;
          baselineMetaRef.current = meta;
        }
        setStrategyMeta(meta);
        setStrategyMetaReady(true);
      });
      unsubBacktests = subscribeSavedBacktests(user.uid, setSavedBacktests);
      unsubOperators = subscribeOperatorHoldings(user.uid, setOperatorHoldings);
      unsubReports = subscribePortfolioReports(user.uid, setSavedReports);
      unsubDashboard = subscribeDashboardLayout(user.uid, setDashboardLayout);
      unsubConfig = subscribeMarketConfig(user.uid, setMarketConfig);
    };

    init();

    return () => {
      cancelled = true;
      unsubSettings?.();
      unsubTx?.();
      unsubRefs?.();
      unsubCatalog?.();
      unsubQuotes?.();
      unsubHistory?.();
      unsubFundamentals?.();
      unsubNews?.();
      unsubEvents?.();
      unsubMacro?.();
      unsubAlerts?.();
      unsubStrategySuggestions?.();
      unsubStrategyMeta?.();
      unsubBacktests?.();
      unsubOperators?.();
      unsubReports?.();
      unsubDashboard?.();
      unsubConfig?.();
    };
  }, [user.uid]);

  const effectiveSettings = useMemo(
    () => settings || getDefaultPortfolioSettings(user.uid),
    [settings, user.uid]
  );

  const trialStatus = useMemo(
    () => getSixMonthTrialStatus(transactions, effectiveSettings),
    [transactions, effectiveSettings]
  );

  const summary = useMemo(
    () =>
      computePortfolioSummary(
        effectiveSettings,
        transactions,
        positionRefs,
        marketQuotes
      ),
    [effectiveSettings, transactions, positionRefs, marketQuotes]
  );

  const technicalBySymbol = useMemo(() => {
    const out: Record<string, TechnicalAnalysisSummary> = {};
    const histMap = new Map<string, MarketHistorySeries>();
    for (const h of marketHistory) {
      histMap.set(normalizeSymbolKey(h.symbolKey), h);
    }
    const quoteMap = new Map<string, MarketQuote>();
    for (const q of marketQuotes) {
      quoteMap.set(normalizeSymbolKey(q.symbolKey), q);
    }
    const symbols = new Set<string>();
    for (const pos of summary.openPositions) {
      symbols.add(normalizeSymbolKey(pos.ticker));
    }
    for (const c of catalog) {
      if (c.active && c.assetType !== 'INDICE') {
        symbols.add(normalizeSymbolKey(c.ticker));
      }
    }
    for (const sym of symbols) {
      if (histMap.has(sym) || quoteMap.has(sym)) {
        out[sym] = computeTechnicalAnalysis(sym, histMap.get(sym), quoteMap.get(sym));
      }
    }
    return out;
  }, [summary.openPositions, catalog, marketHistory, marketQuotes]);

  const portfolioExposures = useMemo(
    () =>
      computePortfolioExposures(
        summary,
        catalog,
        marketFundamentals,
        effectiveSettings.maxSectorPct
      ),
    [summary, catalog, marketFundamentals, effectiveSettings.maxSectorPct]
  );

  const newsLinksById = useMemo(
    () => computeNewsPortfolioLinks(marketNews, summary, catalog, marketFundamentals),
    [marketNews, summary, catalog, marketFundamentals]
  );

  const detectedAlerts = useMemo(
    () =>
      evaluatePortfolioAlerts({
        settings: effectiveSettings,
        summary,
        exposures: portfolioExposures,
        technicalBySymbol,
        news: marketNews,
        newsLinksById,
        events: marketEvents,
        fundamentals: marketFundamentals,
        macroContext,
      }),
    [
      effectiveSettings,
      summary,
      portfolioExposures,
      technicalBySymbol,
      marketNews,
      newsLinksById,
      marketEvents,
      marketFundamentals,
      macroContext,
    ]
  );

  const unreadActiveAlertsCount = useMemo(
    () => portfolioAlerts.filter((a) => a.active && !a.acknowledged).length,
    [portfolioAlerts]
  );

  const riskProfile: StrategyRiskProfile = strategyMeta?.riskProfile || 'BILANCIATO';

  const strategyOutput = useMemo(
    () =>
      generateStrategySuggestions({
        settings: effectiveSettings,
        summary,
        catalog,
        marketQuotes,
        technicalBySymbol,
        fundamentals: marketFundamentals,
        exposures: portfolioExposures,
        macroContext,
        news: marketNews,
        newsLinksById,
        existingRecords: strategyRecords,
        riskProfile,
      }),
    [
      effectiveSettings,
      summary,
      catalog,
      marketQuotes,
      technicalBySymbol,
      marketFundamentals,
      portfolioExposures,
      macroContext,
      marketNews,
      newsLinksById,
      strategyRecords,
      riskProfile,
    ]
  );

  const sp500Quote = useMemo(
    () => marketQuotes.find((q) => normalizeSymbolKey(q.symbolKey) === '^GSPC'),
    [marketQuotes]
  );

  const sessionDiff = useMemo(
    () =>
      computeSessionDiff({
        baselineMeta: baselineMetaRef.current,
        currentSummary: summary,
        sp500Quote,
        macroContext,
        activeAlerts: portfolioAlerts,
        news: marketNews,
        activeDrafts: strategyOutput.activeDrafts,
      }),
    [
      summary,
      sp500Quote,
      macroContext,
      portfolioAlerts,
      marketNews,
      strategyOutput.activeDrafts,
    ]
  );

  const assistantContextSnapshot = useMemo(
    () =>
      buildAssistantContextSnapshot({
        activeTab,
        selectedAnalysisTicker,
        riskProfile,
        settings: effectiveSettings,
        summary,
        exposures: portfolioExposures,
        macroContext,
        alerts: portfolioAlerts,
        activeDrafts: strategyOutput.activeDrafts,
        candidates: strategyOutput.candidates,
        technicalBySymbol,
        fundamentals: marketFundamentals,
        news: marketNews,
        newsLinksById,
        savedBacktests,
        savedReports,
      }),
    [
      activeTab,
      selectedAnalysisTicker,
      riskProfile,
      effectiveSettings,
      summary,
      portfolioExposures,
      macroContext,
      portfolioAlerts,
      strategyOutput.activeDrafts,
      strategyOutput.candidates,
      technicalBySymbol,
      marketFundamentals,
      marketNews,
      newsLinksById,
      savedBacktests,
      savedReports,
    ]
  );

  // Sync detected alerts to Firestore keeping original firstDetectedAtIso across sessions
  useEffect(() => {
    if (!dataReady || !txReady || !catalogReady || !alertsReady) return;
    if (alertSyncInFlightRef.current) return;

    const existingByKey = new Map<string, PortfolioAlertRecord>();
    for (const rec of portfolioAlerts) {
      existingByKey.set(rec.alertKey, rec);
    }
    const detectedKeys = new Set(detectedAlerts.map((d) => d.alertKey));

    let needsSync = false;
    for (const draft of detectedAlerts) {
      const prev = existingByKey.get(draft.alertKey);
      if (
        !prev ||
        !prev.active ||
        prev.severity !== draft.severity ||
        prev.title !== draft.title.trim().slice(0, 180) ||
        prev.detail !== draft.detail.trim().slice(0, 600)
      ) {
        needsSync = true;
        break;
      }
    }
    if (!needsSync) {
      for (const prev of portfolioAlerts) {
        if (prev.active && !detectedKeys.has(prev.alertKey)) {
          needsSync = true;
          break;
        }
      }
    }

    if (!needsSync) return;

    alertSyncInFlightRef.current = true;
    void syncDetectedAlertsToFirestore(user.uid, detectedAlerts, portfolioAlerts).finally(
      () => {
        alertSyncInFlightRef.current = false;
      }
    );
  }, [
    user.uid,
    dataReady,
    txReady,
    catalogReady,
    alertsReady,
    detectedAlerts,
    portfolioAlerts,
  ]);

  const triggerRefresh = useCallback(
    async (forceManual: boolean) => {
      if (refreshInFlightRef.current) return;
      refreshInFlightRef.current = true;
      setShowErrorBanner(true);

      try {
        await runMarketRefreshSequence({
          userId: user.uid,
          forceManual,
          marketConfig,
          openPositions: summary.openPositions,
          transactions,
          portfolioStartDate: trialStatus.startDate || effectiveSettings.startDate,
          catalog,
          existingQuotes: marketQuotes,
          existingHistory: marketHistory,
          existingFundamentals: marketFundamentals,
          existingNews: marketNews,
          existingMacro: macroContext,
          onProgress: setRefreshProgress,
        });
      } finally {
        refreshInFlightRef.current = false;
      }
    },
    [
      user.uid,
      marketConfig,
      summary.openPositions,
      transactions,
      trialStatus.startDate,
      effectiveSettings.startDate,
      catalog,
      marketQuotes,
      marketHistory,
      marketFundamentals,
      marketNews,
      macroContext,
    ]
  );

  const saveCurrentStrategyCheckpoint = useCallback(
    async (profileOverride?: StrategyRiskProfile) => {
      await upsertStrategyMeta({
        userId: user.uid,
        riskProfile: profileOverride || riskProfile,
        portfolioValueEur: summary.totalPortfolioValueEur,
        totalPnlPct: summary.totalPnlPct,
        cashPct: summary.cashPct,
        sp500Price: sp500Quote?.price || 0,
        regimeLabel: macroContext?.regimeLabel || '',
        activeAlertsCount: portfolioAlerts.filter((a) => a.active).length,
        highNewsCount: marketNews.filter((n) => n.impactLevel === 'ALTO').length,
        topSuggestionKeys: strategyOutput.activeDrafts.map((d) => d.suggestionKey),
      });
    },
    [
      user.uid,
      riskProfile,
      summary.totalPortfolioValueEur,
      summary.totalPnlPct,
      summary.cashPct,
      sp500Quote?.price,
      macroContext?.regimeLabel,
      portfolioAlerts,
      marketNews,
      strategyOutput.activeDrafts,
    ]
  );

  // Save updated strategy checkpoint after initial open + refresh settle (at most every 10 min)
  useEffect(() => {
    if (
      !dataReady ||
      !txReady ||
      !catalogReady ||
      !alertsReady ||
      !strategyMetaReady ||
      refreshProgress.running ||
      checkpointSavedThisSessionRef.current
    ) {
      return;
    }

    const tooRecent =
      strategyMeta !== null &&
      Date.now() - strategyMeta.snapshotAtMs < 10 * 60 * 1000;
    if (tooRecent) {
      checkpointSavedThisSessionRef.current = true;
      return;
    }

    checkpointSavedThisSessionRef.current = true;
    void saveCurrentStrategyCheckpoint().catch(() => {
      // Non-fatal checkpoint update
    });
  }, [
    dataReady,
    txReady,
    catalogReady,
    alertsReady,
    strategyMetaReady,
    refreshProgress.running,
    strategyMeta,
    saveCurrentStrategyCheckpoint,
  ]);

  const handleOpenNewTrade = () => {
    setEditingTx(null);
    setPrefillPos(null);
    setPrefillCatalog(null);
    setPrefillSuggestion(null);
    setApplyingDraft(null);
    setPrefillType('BUY');
    setTradeModalOpen(true);
  };

  const handleTradeOnPosition = (position: OpenPosition, type: TransactionType) => {
    setEditingTx(null);
    setPrefillCatalog(null);
    setPrefillSuggestion(null);
    setApplyingDraft(null);
    setPrefillPos(position);
    setPrefillType(type);
    setTradeModalOpen(true);
  };

  const handleBuyFromCatalog = (product: CatalogProduct, quote?: MarketQuote) => {
    setEditingTx(null);
    setPrefillPos(null);
    setPrefillSuggestion(null);
    setApplyingDraft(null);
    setPrefillCatalog({ product, quote });
    setPrefillType('BUY');
    setTradeModalOpen(true);
  };

  const handleApplySuggestion = (draft: StrategySuggestionDraft) => {
    setEditingTx(null);
    setPrefillPos(null);
    setPrefillCatalog(null);
    setApplyingDraft(draft);
    setPrefillSuggestion({
      suggestionKey: draft.suggestionKey,
      action: draft.action,
      ticker: draft.ticker,
      productName: draft.productName,
      isin: draft.isin,
      assetType: draft.assetType,
      currency: draft.currency,
      price: draft.suggestedPrice,
      fxRateToEur: draft.suggestedFxRateToEur,
      quantity: draft.suggestedQuantity,
      note: `Strategia (${draft.compositeScore}/100): ${draft.rationale.slice(0, 180)}`,
    });
    setTradeModalOpen(true);
  };

  const handleIgnoreSuggestion = async (draft: StrategySuggestionDraft, note: string) => {
    await saveStrategySuggestionDecision({
      userId: user.uid,
      draft,
      status: 'IGNORED',
      decisionNote: note,
    });
  };

  const handleRestoreSuggestion = async (record: StrategySuggestionRecord) => {
    await resetStrategySuggestionStatus(user.uid, record);
  };

  const handleChangeRiskProfile = async (nextProfile: StrategyRiskProfile) => {
    await saveCurrentStrategyCheckpoint(nextProfile);
  };

  const handleAnalyzeTicker = (ticker: string) => {
    setSelectedAnalysisTicker(ticker);
    setActiveTab('analysis');
  };

  const handleEditTransaction = (tx: Transaction) => {
    setPrefillPos(null);
    setPrefillCatalog(null);
    setPrefillSuggestion(null);
    setApplyingDraft(null);
    setEditingTx(tx);
    setTradeModalOpen(true);
  };

  const syncStartDateFromTransactions = useCallback(
    async (nextTransactions: Transaction[]) => {
      const nextTrial = getSixMonthTrialStatus(nextTransactions, effectiveSettings);
      const targetStartDate = nextTrial.firstBuyDate || getTodayIsoDate();
      if (targetStartDate !== effectiveSettings.startDate) {
        const { ownerId: _o, createdAt: _c, updatedAt: _u, ...rest } = effectiveSettings;
        await updatePortfolioSettings(user.uid, {
          ...rest,
          startDate: targetStartDate,
        });
      }
    },
    [effectiveSettings, user.uid]
  );

  const handleSaveTransaction = async (input: TransactionInput, editingId?: string) => {
    if (editingId) {
      await updateTransaction(user.uid, editingId, input);
      const simulatedList = transactions.map((tx) =>
        tx.id === editingId ? { ...tx, ...input } : tx
      );
      await syncStartDateFromTransactions(simulatedList).catch(() => {});
    } else {
      const createdTxId = await createTransaction(user.uid, input);
      const simulatedList = [
        ...transactions,
        { id: createdTxId, ownerId: user.uid, ...input },
      ];
      await syncStartDateFromTransactions(simulatedList).catch(() => {});
      if (input.source === 'SUGGESTION' && input.suggestionId) {
        const matchedDraft =
          applyingDraft && applyingDraft.suggestionKey === input.suggestionId
            ? applyingDraft
            : strategyOutput.activeDrafts.find((d) => d.suggestionKey === input.suggestionId);
        if (matchedDraft) {
          await saveStrategySuggestionDecision({
            userId: user.uid,
            draft: matchedDraft,
            status: 'APPLIED',
            decisionNote: input.note,
            linkedTransactionId: createdTxId,
          });
        }
      }
      setPrefillSuggestion(null);
      setApplyingDraft(null);
    }
  };

  const handleDeleteTransaction = async (txId: string) => {
    await deleteTransaction(user.uid, txId);
    const remaining = transactions.filter((tx) => tx.id !== txId);
    await syncStartDateFromTransactions(remaining).catch(() => {});
  };

  const handleSaveSettings = async (
    updates: Omit<PortfolioSettings, 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => {
    await updatePortfolioSettings(user.uid, updates);
  };

  const handleSaveReferencePrice = async (params: {
    symbolKey: string;
    referencePrice: number;
    currency: OpenPosition['currency'];
    fxRateToEur: number;
    priceDate: string;
  }) => {
    await upsertPositionReference(user.uid, params);
  };

  const handleSaveCatalogProduct = async (input: CatalogProductInput) => {
    await upsertCatalogProduct(user.uid, input);
  };

  const handleToggleWatchlist = async (product: CatalogProduct) => {
    await updateCatalogProductFlags(user.uid, product.id, {
      inWatchlist: !product.inWatchlist,
    });
  };

  const handleToggleActive = async (product: CatalogProduct) => {
    await updateCatalogProductFlags(user.uid, product.id, {
      active: !product.active,
    });
  };

  const handleChangeFineco = async (
    product: CatalogProduct,
    value: FinecoAvailability
  ) => {
    await updateCatalogProductFlags(user.uid, product.id, {
      finecoAvailable: value,
    });
  };

  const handleChangeProvider = async (provider: MarketProviderPreference) => {
    await updateMarketConfigState(user.uid, { preferredProvider: provider });
  };

  const handleExportExcel = useCallback(() => {
    exportPortfolioHistoryToExcel({
      settings: effectiveSettings,
      summary,
      transactions,
      catalog,
      marketQuotes,
      marketHistory,
      strategyRecords,
      alerts: portfolioAlerts,
      savedReports,
    });
  }, [
    effectiveSettings,
    summary,
    transactions,
    catalog,
    marketQuotes,
    marketHistory,
    strategyRecords,
    portfolioAlerts,
    savedReports,
  ]);

  const handleResetExperiment = async (includeCatalogAndCache: boolean) => {
    await resetAllExperimentData({
      userId: user.uid,
      includeCatalogAndCache,
    });
    baselineMetaRef.current = null;
    baselineMetaInitializedRef.current = false;
    checkpointSavedThisSessionRef.current = false;
    setApplyingDraft(null);
    setPrefillSuggestion(null);
    setEditingTx(null);
    setRefreshProgress({
      running: false,
      step: 0,
      totalSteps: 0,
      pct: 0,
      label: '',
      errors: [],
    });
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  return (
    <div className="ipad-standalone-shell min-h-screen md:h-dvh md:overflow-hidden w-full max-w-full bg-slate-50 flex flex-col lg:flex-row overflow-x-clip">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:h-full lg:overflow-y-auto bg-white border-r border-slate-200">
        <div className="px-6 h-16 shrink-0 border-b border-slate-200 flex items-center gap-3">
          <img
            src="/assets/aistudio/IMG_0117_58f8571d.jpeg"
            alt="Investment Lab"
            className="w-8 h-8 rounded-lg object-cover shrink-0 border border-slate-200"
          />
          <span className="text-lg font-semibold tracking-tight text-slate-900 whitespace-nowrap">
            Investment Lab
          </span>
        </div>

        <nav aria-label="Menu principale" className="flex-1 px-3 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            const showAlertCount = item.id === 'macro' && unreadActiveAlertsCount > 0;
            const showStrategyCount =
              item.id === 'strategy' && strategyOutput.activeDrafts.length > 0;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {showAlertCount && (
                  <span
                    className={`text-xs font-mono tabular-nums font-semibold shrink-0 ${
                      active ? 'text-amber-300' : 'text-amber-700'
                    }`}
                  >
                    {unreadActiveAlertsCount}
                  </span>
                )}
                {showStrategyCount && (
                  <span
                    className={`text-xs font-mono tabular-nums font-semibold shrink-0 ${
                      active ? 'text-teal-300' : 'text-teal-700'
                    }`}
                  >
                    {strategyOutput.activeDrafts.length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-3">
          <button
            type="button"
            onClick={() => openAssistant()}
            className="w-full flex items-center justify-between gap-2 px-3 py-2.5 text-xs font-medium text-teal-800 bg-teal-50/70 border border-teal-200 rounded-lg hover:bg-teal-50 transition-colors"
          >
            <span className="flex items-center gap-2 min-w-0">
              <Bot className="w-4 h-4 shrink-0 text-teal-700" />
              <span className="truncate">Assistente Motori</span>
            </span>
            <span className="text-[11px] font-normal text-teal-700 shrink-0">Chiedi</span>
          </button>

          <div>
            <p className="text-xs text-slate-500">Conto virtuale · EUR</p>
            <p className="text-base font-semibold font-mono tabular-nums text-slate-900 mt-0.5">
              {formatEur(summary.totalPortfolioValueEur)}
            </p>
            {marketConfig?.lastRefreshIso && (
              <p className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                Dati: {formatDateTimeIt(marketConfig.lastRefreshIso)}
              </p>
            )}
          </div>
          <p className="text-[11px] text-slate-500 leading-relaxed">
            Strumento a scopo educativo e di simulazione, non è consulenza finanziaria. Nessun
            rendimento è garantito.
          </p>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 w-full max-w-full flex flex-col min-h-screen md:min-h-0 md:h-full overflow-x-clip">
        {/* Top Bar Contract: single-row header */}
        <header className="sticky top-0 md:static shrink-0 z-30 bg-white border-b border-slate-200 px-3 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-2 min-w-0">
          <div className="flex-1 min-w-0 flex items-center gap-2 overflow-hidden">
            <img
              src="/assets/aistudio/IMG_0117_58f8571d.jpeg"
              alt="Investment Lab"
              className="lg:hidden w-7 h-7 rounded-md object-cover shrink-0 border border-slate-200"
            />
            <span className="lg:hidden text-[15px] sm:text-base font-semibold tracking-tight text-slate-900 truncate">
              Investment Lab
            </span>
            <h1 className="hidden lg:block text-base font-semibold text-slate-900 truncate">
              {TAB_TITLES[activeTab]}
            </h1>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Passa a tema chiaro' : 'Passa a tema scuro'}
              title={isDark ? 'Passa a tema chiaro' : 'Passa a tema scuro'}
              className="inline-flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors shrink-0"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => triggerRefresh(true)}
              disabled={refreshProgress.running}
              aria-label={refreshProgress.running ? 'Aggiornamento in corso' : 'Aggiorna dati'}
              title={
                marketConfig?.lastRefreshIso
                  ? `Ultimo aggiornamento: ${formatDateTimeIt(marketConfig.lastRefreshIso)} · Aggiornamento manuale`
                  : 'Aggiorna prezzi, notizie e quadro macro (solo manuale)'
              }
              className="inline-flex items-center justify-center gap-1.5 w-9 h-9 sm:w-auto sm:px-3 sm:py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 sm:min-h-[40px]"
            >
              <RefreshCw
                className={`w-4 h-4 sm:w-3.5 sm:h-3.5 ${refreshProgress.running ? 'animate-spin' : ''}`}
              />
              <span className="hidden sm:inline">
                {refreshProgress.running ? 'Aggiorno...' : 'Aggiorna'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleOpenNewTrade}
              className="inline-flex items-center gap-1.5 px-3 sm:px-4 h-9 sm:min-h-[40px] text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Nuova operazione</span>
              <span className="sm:hidden">Operazione</span>
            </button>
          </div>
        </header>

        {/* Scrollable Workspace Content */}
        <div className="flex-1 min-w-0 flex flex-col md:overflow-y-auto md:overscroll-y-contain pb-20 md:pb-0">
          {/* Barra di avanzamento aggiornamento manuale */}
        {refreshProgress.running && (
          <div className="bg-slate-900 text-white px-4 sm:px-6 lg:px-8 py-2.5">
            <div className="max-w-7xl mx-auto space-y-1.5">
              <div className="flex items-center justify-between gap-4 text-xs">
                <span className="truncate">{refreshProgress.label}</span>
                <span className="font-mono tabular-nums shrink-0">
                  Fase {refreshProgress.step}/{refreshProgress.totalSteps} · {refreshProgress.pct}%
                </span>
              </div>
              <div className="w-full h-1.5 bg-slate-700 rounded-full overflow-hidden">
                <div
                  className="h-full bg-teal-400 transition-all duration-300"
                  style={{ width: `${refreshProgress.pct}%` }}
                />
              </div>
            </div>
          </div>
        )}

        {/* Avviso errori API (con uso dati in cache) */}
        {!refreshProgress.running &&
          refreshProgress.errors.length > 0 &&
          showErrorBanner && (
            <div className="bg-amber-50 border-b border-amber-200 px-4 sm:px-6 lg:px-8 py-2.5">
              <div className="max-w-7xl mx-auto flex items-start justify-between gap-3 text-xs text-amber-900">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-medium">
                      Alcune fonti non hanno risposto: per questi titoli restano in uso gli ultimi
                      dati salvati in cache.
                    </p>
                    <p className="text-amber-800 mt-0.5">
                      {refreshProgress.errors.slice(0, 3).join(' · ')}
                      {refreshProgress.errors.length > 3
                        ? ` (+ altri ${refreshProgress.errors.length - 3})`
                        : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowErrorBanner(false)}
                  aria-label="Chiudi avviso"
                  className="p-1 text-amber-700 hover:text-amber-950"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

        {/* Visible Disclaimer on Mobile/Tablet */}
        <div className="lg:hidden bg-slate-100 border-b border-slate-200 px-4 py-2 text-[11px] text-slate-600 text-center">
          Strumento a scopo educativo e di simulazione, non è consulenza finanziaria. Nessun
          rendimento è garantito.
        </div>

        {/* Page Header on Mobile */}
        <div className="lg:hidden px-4 pt-5 pb-1 flex items-center justify-between gap-2">
          <h1 className="text-lg font-semibold text-slate-900">{TAB_TITLES[activeTab]}</h1>
          {marketConfig?.lastRefreshIso && (
            <span className="text-[11px] text-slate-500 font-mono">
              {formatDateTimeIt(marketConfig.lastRefreshIso)}
            </span>
          )}
        </div>

        {/* Viewport Content */}
        <main className="flex-1 min-w-0 px-4 sm:px-6 lg:px-8 py-5 lg:py-7 max-w-7xl w-full mx-auto">
          {!dataReady ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((idx) => (
                <div
                  key={idx}
                  className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
                >
                  <div className="h-3 w-24 bg-slate-200 rounded animate-pulse" />
                  <div className="h-7 w-32 bg-slate-200 rounded animate-pulse" />
                  <div className="h-3 w-40 bg-slate-100 rounded animate-pulse" />
                </div>
              ))}
            </div>
          ) : (
            <>
              {activeTab === 'overview' && (
                <OverviewView
                  userId={user.uid}
                  settings={effectiveSettings}
                  summary={summary}
                  transactions={transactions}
                  catalog={catalog}
                  marketQuotes={marketQuotes}
                  marketHistory={marketHistory}
                  marketNews={marketNews}
                  marketEvents={marketEvents}
                  marketConfig={marketConfig}
                  macroContext={macroContext}
                  alerts={portfolioAlerts}
                  topSuggestions={strategyOutput.activeDrafts}
                  strategyDiff={sessionDiff}
                  operatorHoldings={operatorHoldings}
                  savedReports={savedReports}
                  dashboardLayout={dashboardLayout}
                  onOpenNewTrade={handleOpenNewTrade}
                  onNavigate={setActiveTab}
                  onAskAssistant={openAssistant}
                />
              )}
              {activeTab === 'portfolio' && (
                <PortfolioView
                  summary={summary}
                  onTradeOnPosition={handleTradeOnPosition}
                  onEditReferencePrice={setRefPriceModalPos}
                  onOpenNewTrade={handleOpenNewTrade}
                  onExportExcel={handleExportExcel}
                  onAnalyzeTicker={handleAnalyzeTicker}
                />
              )}
              {activeTab === 'strategy' && (
                <StrategyView
                  settings={effectiveSettings}
                  summary={summary}
                  macroContext={macroContext}
                  marketQuotes={marketQuotes}
                  riskProfile={riskProfile}
                  strategyMeta={strategyMeta}
                  sessionDiff={sessionDiff}
                  candidates={strategyOutput.candidates}
                  activeDrafts={strategyOutput.activeDrafts}
                  decisionHistory={strategyRecords}
                  onChangeRiskProfile={handleChangeRiskProfile}
                  onSaveCheckpoint={() => saveCurrentStrategyCheckpoint()}
                  onApplySuggestion={handleApplySuggestion}
                  onIgnoreSuggestion={handleIgnoreSuggestion}
                  onRestoreSuggestion={handleRestoreSuggestion}
                  onAnalyzeTicker={handleAnalyzeTicker}
                  onNavigateTab={(tab) => setActiveTab(tab)}
                  onAskAssistant={openAssistant}
                />
              )}
              {activeTab === 'backtest' && (
                <BacktestView
                  userId={user.uid}
                  settings={effectiveSettings}
                  summary={summary}
                  catalog={catalog}
                  marketHistory={marketHistory}
                  marketQuotes={marketQuotes}
                  marketConfig={marketConfig}
                  savedBacktests={savedBacktests}
                  onAskAssistant={openAssistant}
                />
              )}
              {activeTab === 'analysis' && (
                <AnalysisView
                  userId={user.uid}
                  selectedTicker={selectedAnalysisTicker}
                  onSelectTicker={setSelectedAnalysisTicker}
                  catalog={catalog}
                  openPositions={summary.openPositions}
                  marketQuotes={marketQuotes}
                  marketHistory={marketHistory}
                  marketFundamentals={marketFundamentals}
                  marketConfig={marketConfig}
                  onBuyProduct={handleBuyFromCatalog}
                  onAskAssistant={openAssistant}
                />
              )}
              {activeTab === 'news' && (
                <NewsView
                  userId={user.uid}
                  news={marketNews}
                  events={marketEvents}
                  fundamentals={marketFundamentals}
                  catalog={catalog}
                  openPositions={summary.openPositions}
                  newsLinksById={newsLinksById}
                  onAnalyzeTicker={handleAnalyzeTicker}
                />
              )}
              {activeTab === 'macro' && (
                <MacroAlertsView
                  userId={user.uid}
                  settings={effectiveSettings}
                  summary={summary}
                  catalog={catalog}
                  macroContext={macroContext}
                  alerts={portfolioAlerts}
                  exposures={portfolioExposures}
                  news={marketNews}
                  newsLinksById={newsLinksById}
                  onAnalyzeTicker={handleAnalyzeTicker}
                  onOpenNews={() => setActiveTab('news')}
                  onAskAssistant={openAssistant}
                />
              )}
              {activeTab === 'reports' && (
                <OperatorsReportsView
                  userId={user.uid}
                  settings={effectiveSettings}
                  summary={summary}
                  transactions={transactions}
                  catalog={catalog}
                  marketHistory={marketHistory}
                  marketQuotes={marketQuotes}
                  exposures={portfolioExposures}
                  alerts={portfolioAlerts}
                  strategyRecords={strategyRecords}
                  macroContext={macroContext}
                  operatorHoldings={operatorHoldings}
                  savedReports={savedReports}
                  onAskAssistant={openAssistant}
                />
              )}
              {activeTab === 'catalog' && (
                <CatalogView
                  catalog={catalog}
                  marketQuotes={marketQuotes}
                  onToggleWatchlist={handleToggleWatchlist}
                  onToggleActive={handleToggleActive}
                  onChangeFineco={handleChangeFineco}
                  onBuyFromCatalog={handleBuyFromCatalog}
                  onAnalyzeTicker={handleAnalyzeTicker}
                  onOpenAddModal={() => setAddProductOpen(true)}
                />
              )}
              {activeTab === 'transactions' && (
                <TransactionsView
                  transactions={transactions}
                  onOpenNewTrade={handleOpenNewTrade}
                  onExportExcel={handleExportExcel}
                  onEditTransaction={handleEditTransaction}
                  onDeleteTransaction={handleDeleteTransaction}
                />
              )}
              {activeTab === 'settings' && (
                <SettingsView
                  settings={effectiveSettings}
                  firstBuyDate={trialStatus.firstBuyDate}
                  marketConfig={marketConfig}
                  userEmail={user.email || AUTHORIZED_OWNER_EMAIL}
                  onSaveSettings={handleSaveSettings}
                  onChangeProvider={handleChangeProvider}
                  onResetExperiment={handleResetExperiment}
                  onSignOut={handleSignOut}
                />
              )}
            </>
          )}
          </main>
        </div>
      </div>

      {/* Mobile Secondary Menu Drawer (Assistente, Macro & Allarmi, Operazioni & Impostazioni) */}
      {mobileMoreOpen && (
        <div className="lg:hidden fixed inset-x-0 bottom-16 z-30 px-4 pb-2">
          <div className="bg-white border border-slate-200 rounded-xl shadow-lg p-2 space-y-1">
            <button
              type="button"
              onClick={() => {
                setMobileMoreOpen(false);
                openAssistant();
              }}
              className="w-full flex items-center justify-between gap-3 px-3 py-2.5 text-sm font-medium rounded-lg text-teal-800 bg-teal-50/70 border border-teal-200 hover:bg-teal-50 transition-colors"
            >
              <span className="flex items-center gap-3">
                <Bot className="w-4 h-4 shrink-0 text-teal-700" />
                <span>Assistente Motori</span>
              </span>
              <span className="text-xs font-normal text-teal-700">Chiedi perché</span>
            </button>
            {NAV_ITEMS.filter((item) => !MOBILE_PRIMARY_TABS.includes(item.id)).map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              const showAlertCount = item.id === 'macro' && unreadActiveAlertsCount > 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMoreOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors ${
                    active
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {showAlertCount && (
                    <span
                      className={`text-xs font-mono tabular-nums font-semibold ${
                        active ? 'text-amber-300' : 'text-amber-700'
                      }`}
                    >
                      {unreadActiveAlertsCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Mobile / iPad Bottom Navigation */}
      <nav
        aria-label="Navigazione mobile"
        className="lg:hidden fixed bottom-0 inset-x-0 md:static md:shrink-0 z-30 bg-white border-t border-slate-200 grid grid-cols-6 h-16"
      >
        {NAV_ITEMS.filter((item) => MOBILE_PRIMARY_TABS.includes(item.id)).map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveTab(item.id);
                setMobileMoreOpen(false);
              }}
              className={`flex flex-col items-center justify-center gap-1 text-[10px] font-medium transition-colors min-h-[44px] ${
                active ? 'text-slate-900' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="whitespace-nowrap">{item.mobileLabel}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMoreOpen((prev) => !prev)}
          aria-expanded={mobileMoreOpen}
          className={`flex flex-col items-center justify-center gap-1 text-[10px] font-medium transition-colors min-h-[44px] ${
            activeTab === 'backtest' ||
            activeTab === 'macro' ||
            activeTab === 'reports' ||
            activeTab === 'catalog' ||
            activeTab === 'transactions' ||
            activeTab === 'settings' ||
            mobileMoreOpen
              ? 'text-slate-900'
              : 'text-slate-500 hover:text-slate-900'
          }`}
        >
          <MoreHorizontal className="w-4 h-4" />
          <span className="whitespace-nowrap">
            {unreadActiveAlertsCount > 0 ? `Altro (${unreadActiveAlertsCount})` : 'Altro'}
          </span>
        </button>
      </nav>

      {/* Modals */}
      <TransactionModal
        isOpen={tradeModalOpen}
        onClose={() => {
          setTradeModalOpen(false);
          setPrefillSuggestion(null);
          setApplyingDraft(null);
        }}
        onSubmit={handleSaveTransaction}
        settings={effectiveSettings}
        summary={summary}
        catalog={catalog}
        marketQuotes={marketQuotes}
        initialEdit={editingTx}
        prefillPosition={prefillPos}
        prefillCatalog={prefillCatalog}
        prefillSuggestion={prefillSuggestion}
        prefillType={prefillType}
      />

      <ReferencePriceModal
        position={refPriceModalPos}
        onClose={() => setRefPriceModalPos(null)}
        onSave={handleSaveReferencePrice}
      />

      <AddProductModal
        isOpen={addProductOpen}
        onClose={() => setAddProductOpen(false)}
        onSaveProduct={handleSaveCatalogProduct}
      />

      <AssistantDrawer
        isOpen={assistantOpen}
        onClose={() => setAssistantOpen(false)}
        contextSnapshot={assistantContextSnapshot}
        pendingPrompt={assistantPendingPrompt}
        onConsumePendingPrompt={() => setAssistantPendingPrompt(null)}
      />
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      if (!active) return;
      setUser(nextUser);
    });

    const finalizeInitialAuth = async () => {
      try {
        await Promise.race([
          auth.authStateReady(),
          new Promise<void>((resolve) => window.setTimeout(resolve, 4000)),
        ]);
      } catch {
        // Ignore auth readiness timeout
      }
      if (active) {
        setAuthLoading(false);
      }
    };

    void finalizeInitialAuth();

    return () => {
      active = false;
      unsub();
    };
  }, []);

  const isAuthorized =
    Boolean(user) &&
    user?.email === AUTHORIZED_OWNER_EMAIL &&
    user?.emailVerified === true;

  return (
    <ErrorBoundary>
      {authLoading || !isAuthorized || !user ? (
        <AuthGate user={user} authLoading={authLoading} />
      ) : (
        <InvestmentLabWorkspace user={user} />
      )}
    </ErrorBoundary>
  );
}
