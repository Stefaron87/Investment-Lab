export type AssetType = 'ETF' | 'AZIONE' | 'OBBLIGAZIONE' | 'FONDO' | 'ETC';
export type CatalogAssetType = AssetType | 'INDICE';
export type CurrencyCode = 'EUR' | 'USD' | 'GBP' | 'CHF' | 'DKK';
export type TransactionType = 'BUY' | 'SELL';
export type TransactionSource = 'MANUAL' | 'SUGGESTION';
export type ReferencePriceSource = 'MANUAL' | 'EXECUTION' | 'API';
export type FinecoAvailability = 'YES' | 'NO' | 'TO_VERIFY';
export type DataQuality = 'OK' | 'LIMITED' | 'UNVERIFIED';
export type MarketProviderPreference = 'AUTO' | 'YAHOO' | 'TWELVEDATA' | 'ALPHAVANTAGE';
export type PortfolioId = 'titoli' | 'crypto';
export type WorkspaceScope = 'global' | PortfolioId;

export interface PortfolioDescriptor {
  id: PortfolioId;
  name: string;
  shortLabel: string;
  baseCurrency: 'EUR';
  accentTheme: 'slate' | 'amber';
  description: string;
}

export const PORTFOLIO_DESCRIPTORS: Record<PortfolioId, PortfolioDescriptor> = {
  titoli: {
    id: 'titoli',
    name: 'Portafoglio Titoli',
    shortLabel: 'Titoli',
    baseCurrency: 'EUR',
    accentTheme: 'slate',
    description: 'Azioni, ETF, obbligazioni, fondi e ETC su conto virtuale separato.',
  },
  crypto: {
    id: 'crypto',
    name: 'Portafoglio Criptovalute',
    shortLabel: 'Crypto',
    baseCurrency: 'EUR',
    accentTheme: 'amber',
    description: 'Criptovalute e stablecoin 24/7 su conto virtuale separato.',
  },
};

export interface PortfolioMigrationCollectionCount {
  label: string;
  collection: string;
  totalDocs: number;
  newlyTagged: number;
  alreadyTagged: number;
}

export interface PortfolioMigrationSummary {
  completedAtIso: string;
  completedAtMs: number;
  totalExistingDocs: number;
  totalNewlyTagged: number;
  totalAlreadyTagged: number;
  dataLostCount: number;
  collections: PortfolioMigrationCollectionCount[];
}

export interface PortfolioRegistryRecord {
  id: PortfolioId;
  ownerId: string;
  portfolioId: PortfolioId;
  name: string;
  baseCurrency: 'EUR';
  initialCapital: number;
  startDate: string;
  accentTheme: 'slate' | 'amber';
  status: 'ACTIVE';
  migrationSummary?: PortfolioMigrationSummary;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export const ASSET_TYPE_LABELS: Record<AssetType, string> = {
  ETF: 'ETF / ETN',
  AZIONE: 'Azione',
  OBBLIGAZIONE: 'Obbligazione / Titolo di Stato',
  FONDO: 'Fondo / SICAV',
  ETC: 'ETC (Materie Prime)',
};

export const ASSET_TYPE_SHORT: Record<CatalogAssetType, string> = {
  ETF: 'ETF',
  AZIONE: 'Azione',
  OBBLIGAZIONE: 'Obblig.',
  FONDO: 'Fondo',
  ETC: 'ETC',
  INDICE: 'Indice',
};

export const CURRENCY_SYMBOLS: Record<CurrencyCode, string> = {
  EUR: '€',
  USD: '$',
  GBP: '£',
  CHF: 'CHF',
  DKK: 'kr',
};

// Synchronized verbatim with firebase-blueprint.json & firestore.rules
export const VALIDATION_LIMITS = {
  MAX_PRODUCT_NAME_LENGTH: 120,
  MAX_CATALOG_NAME_LENGTH: 140,
  MAX_TICKER_LENGTH: 24,
  MAX_ISIN_LENGTH: 12,
  MAX_NOTE_LENGTH: 500,
  MAX_SUGGESTION_ID_LENGTH: 128,
  TICKER_REGEX: /^[A-Za-z0-9.\-_:\^]{1,24}$/,
  ISIN_REGEX: /^$|^[A-Z]{2}[A-Z0-9]{9}[0-9]$/,
  DATE_REGEX: /^\d{4}-\d{2}-\d{2}$/,
  ID_REGEX: /^[a-zA-Z0-9_\-]+$/,
} as const;

export interface PortfolioSettings {
  ownerId: string;
  portfolioId?: 'titoli';
  initialCapital: number;
  startDate: string;
  commissionStock: number;
  commissionEtf: number;
  commissionBond: number;
  commissionFund: number;
  maxSingleStockPct: number;
  maxSectorPct: number;
  minCashPct: number;
  defaultStopLossPct: number;
  minPositions: number;
  maxBroadEtfPct: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Transaction {
  id: string;
  ownerId: string;
  portfolioId?: 'titoli';
  type: TransactionType;
  productName: string;
  ticker: string;
  isin: string;
  assetType: AssetType;
  currency: CurrencyCode;
  fxRateToEur: number;
  date: string;
  quantity: number;
  price: number;
  commission: number;
  note: string;
  source: TransactionSource;
  suggestionId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type TransactionInput = Omit<
  Transaction,
  'id' | 'ownerId' | 'portfolioId' | 'createdAt' | 'updatedAt'
>;

export interface PositionReference {
  id: string;
  ownerId: string;
  portfolioId?: 'titoli';
  symbolKey: string;
  referencePrice: number;
  currency: CurrencyCode;
  fxRateToEur: number;
  priceDate: string;
  source: ReferencePriceSource;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CatalogProduct {
  id: string;
  ownerId: string;
  isin: string;
  name: string;
  ticker: string;
  assetType: CatalogAssetType;
  currency: CurrencyCode;
  exchange: string;
  terPct: number; // -1 if N/A (e.g. stocks/indices)
  finecoAvailable: FinecoAvailability;
  active: boolean;
  inWatchlist: boolean;
  isBenchmark: boolean;
  broadDiversified: boolean;
  sector: string;
  geography: string;
  dataQuality: DataQuality;
  verificationNote: string;
  lastCheckedAtMs: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type CatalogProductInput = Omit<
  CatalogProduct,
  'id' | 'ownerId' | 'createdAt' | 'updatedAt'
>;

export interface MarketQuote {
  id: string;
  ownerId: string;
  symbolKey: string;
  price: number;
  previousClose: number;
  changePct: number;
  currency: CurrencyCode;
  priceEur: number;
  fxRateToEur: number;
  marketState: string;
  isDelayed: boolean;
  priceDate: string;
  fetchedAtIso: string;
  fetchedAtMs: number;
  provider: string;
  exchangeName: string;
  errorMessage: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MarketConfig {
  ownerId: string;
  preferredProvider: MarketProviderPreference;
  lastRefreshAtMs: number;
  lastRefreshIso: string;
  lastRefreshStatus: 'IDLE' | 'OK' | 'PARTIAL' | 'ERROR';
  lastRefreshMessage: string;
  rotationCursor: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RefreshProgressState {
  running: boolean;
  step: number;
  totalSteps: number;
  pct: number;
  label: string;
  errors: string[];
}

export interface ProductSearchCandidate {
  name: string;
  ticker: string;
  isin: string;
  assetType: CatalogAssetType;
  currency: CurrencyCode;
  exchange: string;
  provider: string;
}

export interface OpenPosition {
  symbolKey: string;
  productName: string;
  ticker: string;
  isin: string;
  assetType: AssetType;
  currency: CurrencyCode;
  quantity: number;
  avgCostEur: number;
  costBasisEur: number;
  lastExecutionPrice: number;
  lastExecutionDate: string;
  lastExecutionFxRate: number;
  currentPrice: number;
  currentFxRateToEur: number;
  currentPriceEur: number;
  priceDate: string;
  priceSource: ReferencePriceSource;
  fetchedAtIso?: string;
  isDelayed?: boolean;
  marketState?: string;
  provider?: string;
  dailyChangePct?: number;
  dailyPnlEur?: number;
  marketValueEur: number;
  weightPct: number;
  unrealizedPnlEur: number;
  unrealizedPnlPct: number;
}

export interface RiskWarning {
  id: string;
  severity: 'warning' | 'info';
  title: string;
  detail: string;
}

export interface AllocationSlice {
  label: string;
  key: string;
  valueEur: number;
  weightPct: number;
  color: string;
}

export interface PortfolioSummary {
  initialCapital: number;
  cashEur: number;
  cashPct: number;
  investedValueEur: number;
  totalCostBasisEur: number;
  totalPortfolioValueEur: number;
  dailyPnlEur: number | null;
  unrealizedPnlEur: number;
  unrealizedPnlPct: number;
  realizedPnlEur: number;
  totalPnlEur: number;
  totalPnlPct: number;
  totalCommissionsEur: number;
  openPositions: OpenPosition[];
  warnings: RiskWarning[];
  allocationByAssetType: AllocationSlice[];
}

export interface HistoricalBar {
  date: string;
  close: number;
}

export interface MarketHistorySeries {
  id: string;
  ownerId: string;
  symbolKey: string;
  currency: CurrencyCode;
  startDate: string;
  endDate: string;
  provider: string;
  fetchedAtIso: string;
  fetchedAtMs: number;
  bars: HistoricalBar[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type HistoryPeriod = '1W' | '1M' | '3M' | 'ALL';

export type AllocationDimension = 'product' | 'assetType' | 'geography' | 'sector';

export interface PortfolioHistoryPoint {
  date: string;
  dateLabel: string;
  portfolioValueEur: number;
  cashEur: number;
  investedEur: number;
  portfolioBase100: number | null;
  sp500Base100: number | null;
  eurBenchBase100: number | null;
  alphaVsSp500Pct: number | null;
  alphaVsEurBenchPct: number | null;
}

export interface BenchmarkComparisonRow {
  id: 'portfolio' | 'sp500' | 'eurBench';
  label: string;
  ticker: string;
  returnPct: number | null;
  volatilityPct: number | null;
  maxDrawdownPct: number | null;
  sharpeRatio: number | null;
  observations: number;
}

export interface PositionPnlBar {
  ticker: string;
  name: string;
  unrealizedPnlEur: number;
  unrealizedPnlPct: number;
  marketValueEur: number;
  weightPct: number;
}

export interface FundamentalTopHolding {
  symbol: string;
  name: string;
  weightPct: number;
}

export interface FundamentalSectorWeight {
  sector: string;
  weightPct: number;
}

export interface MarketFundamental {
  id: string;
  ownerId: string;
  symbolKey: string;
  assetType: CatalogAssetType;
  currency: CurrencyCode;
  provider: string;
  fetchedAtIso: string;
  fetchedAtMs: number;
  peTrailing: number | null;
  peForward: number | null;
  pbRatio: number | null;
  roePct: number | null;
  profitMarginPct: number | null;
  operatingMarginPct: number | null;
  debtToEbitda: number | null;
  revenueGrowthPct: number | null;
  earningsGrowthPct: number | null;
  dividendYieldPct: number | null;
  marketCap: number | null;
  nextEarningsDate: string;
  sector: string;
  industry: string;
  country: string;
  fundFamily: string;
  fundCategory: string;
  terPct: number | null;
  totalAssets: number | null;
  topHoldings: FundamentalTopHolding[];
  sectorWeights: FundamentalSectorWeight[];
  errorMessage: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type TechnicalTimeframe = '1M' | '3M' | '6M' | '1Y';

export interface TechnicalChartPoint {
  date: string;
  dateLabel: string;
  close: number;
  sma20: number | null;
  sma50: number | null;
  sma200: number | null;
  bbUpper: number | null;
  bbMiddle: number | null;
  bbLower: number | null;
  rsi14: number | null;
  macd: number | null;
  macdSignal: number | null;
  macdHist: number | null;
}

export interface TechnicalScoreFactor {
  id: string;
  label: string;
  impact: number;
  detail: string;
}

export interface TechnicalAnalysisSummary {
  symbolKey: string;
  barsCount: number;
  latestDate: string;
  latestClose: number;
  return1W: number | null;
  return1M: number | null;
  return3M: number | null;
  return6M: number | null;
  return52W: number | null;
  sma20: number | null;
  sma50: number | null;
  sma200: number | null;
  distSma20Pct: number | null;
  distSma50Pct: number | null;
  distSma200Pct: number | null;
  rsi14: number | null;
  rsiState: 'IPERVENDUTO' | 'NEUTRALE' | 'IPERCOMPRATO' | 'ND';
  macdLine: number | null;
  macdSignal: number | null;
  macdHist: number | null;
  macdState: 'RIALZISTA' | 'RIBASSISTA' | 'NEUTRALE' | 'ND';
  bbUpper: number | null;
  bbMiddle: number | null;
  bbLower: number | null;
  bbPercentB: number | null;
  volatilityAnnPct: number | null;
  high52W: number | null;
  low52W: number | null;
  drawdownFrom52WHighPct: number | null;
  support20d: number | null;
  resistance20d: number | null;
  trendRegime: 'RIALZISTA' | 'LATERALE' | 'RIBASSISTA' | 'DATI_INSUFFICIENTI';
  technicalScore: number | null;
  scoreFactors: TechnicalScoreFactor[];
  series: TechnicalChartPoint[];
}

export type NewsCategory =
  | 'MACRO'
  | 'BANCHE_CENTRALI'
  | 'GEOPOLITICA'
  | 'AZIENDE'
  | 'SETTORI'
  | 'MATERIE_PRIME';

export type NewsImpactLevel = 'ALTO' | 'MEDIO' | 'BASSO';
export type NewsSentiment = 'POSITIVO' | 'NEUTRALE' | 'NEGATIVO';
export type EventType = 'MACRO' | 'BANCA_CENTRALE' | 'TRIMESTRALE' | 'ASTE_TITOLI' | 'ALTRO';

export const NEWS_CATEGORY_LABELS: Record<NewsCategory, string> = {
  MACRO: 'Macroeconomia',
  BANCHE_CENTRALI: 'Banche Centrali',
  GEOPOLITICA: 'Geopolitica',
  AZIENDE: 'Aziende',
  SETTORI: 'Settori',
  MATERIE_PRIME: 'Materie Prime',
};

export const EVENT_TYPE_LABELS: Record<EventType, string> = {
  MACRO: 'Dato Macro',
  BANCA_CENTRALE: 'Banca Centrale',
  TRIMESTRALE: 'Trimestrale',
  ASTE_TITOLI: 'Asta Titoli di Stato',
  ALTRO: 'Altro Evento',
};

export interface MarketNewsItem {
  id: string;
  ownerId: string;
  title: string;
  summary: string;
  interpretation: string;
  category: NewsCategory;
  impactLevel: NewsImpactLevel;
  sentiment: NewsSentiment;
  publishedDate: string;
  sourceName: string;
  sourceUrl: string;
  relatedTickers: string[];
  relatedSectors: string[];
  provider: 'GEMINI_SEARCH' | 'RSS';
  fetchedAtIso: string;
  fetchedAtMs: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MarketEventItem {
  id: string;
  ownerId: string;
  title: string;
  eventDate: string;
  eventType: EventType;
  importance: NewsImpactLevel;
  region: string;
  ticker: string;
  description: string;
  sourceName: string;
  sourceUrl: string;
  provider: 'GEMINI_SEARCH' | 'YAHOO';
  fetchedAtIso: string;
  fetchedAtMs: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type MacroRegimeLabel =
  | 'ESPANSIONE'
  | 'RALLENTAMENTO'
  | 'STAGFLAZIONE'
  | 'RESTRITTIVO'
  | 'INCERTO';

export type GeopoliticalRiskLevel = 'BASSO' | 'MODERATO' | 'ELEVATO';

export const MACRO_REGIME_LABELS: Record<MacroRegimeLabel, string> = {
  ESPANSIONE: 'Espansione / Propensione al Rischio',
  RALLENTAMENTO: 'Rallentamento Economico',
  STAGFLAZIONE: 'Pressioni Inflattive / Stagflazione',
  RESTRITTIVO: 'Politica Monetaria Restrittiva',
  INCERTO: 'Fase di Transizione / Incertezza',
};

export interface MacroIndicatorItem {
  symbol: string;
  label: string;
  value: number;
  changePct: number;
  unit: string;
}

export interface MacroSourceItem {
  title: string;
  url: string;
}

export interface MacroContext {
  id: string;
  ownerId: string;
  regimeLabel: MacroRegimeLabel;
  regimeSummary: string;
  ecbStance: string;
  fedStance: string;
  inflationOutlook: string;
  geopoliticalRisk: GeopoliticalRiskLevel;
  geopoliticalSummary: string;
  equityOutlook: string;
  bondOutlook: string;
  fxCommoditiesOutlook: string;
  keyDrivers: string[];
  indicators: MacroIndicatorItem[];
  sources: MacroSourceItem[];
  provider: 'GEMINI_SEARCH' | 'MARKET_ONLY';
  fetchedAtIso: string;
  fetchedAtMs: number;
  warning: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AlertCategory =
  | 'STOP_LOSS'
  | 'REGOLA_RISCHIO'
  | 'NOTIZIA_IMPATTO'
  | 'EVENTO_IMMINENTE'
  | 'TECNICO_VALUTA';

export type AlertSeverity = 'CRITICO' | 'ATTENZIONE' | 'INFO';

export const ALERT_CATEGORY_LABELS: Record<AlertCategory, string> = {
  STOP_LOSS: 'Stop Loss',
  REGOLA_RISCHIO: 'Regola di Rischio',
  NOTIZIA_IMPATTO: 'Notizia Impatto',
  EVENTO_IMMINENTE: 'Evento Imminente',
  TECNICO_VALUTA: 'Tecnico / Valuta',
};

export interface PortfolioAlertRecord {
  id: string;
  ownerId: string;
  portfolioId?: 'titoli';
  alertKey: string;
  category: AlertCategory;
  severity: AlertSeverity;
  title: string;
  detail: string;
  relatedTicker: string;
  sourceDate: string;
  firstDetectedAtIso: string;
  firstDetectedAtMs: number;
  lastSeenAtIso: string;
  lastSeenAtMs: number;
  active: boolean;
  acknowledged: boolean;
  acknowledgedAtIso: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DetectedAlertDraft {
  alertKey: string;
  category: AlertCategory;
  severity: AlertSeverity;
  title: string;
  detail: string;
  relatedTicker: string;
  sourceDate: string;
}

export interface PortfolioNewsLink {
  newsId: string;
  matchedPositions: Array<{
    ticker: string;
    name: string;
    weightPct: number;
    inPortfolio: boolean;
    reason: string;
  }>;
  direction: 'FAVOREVOLE' | 'ATTENZIONE' | 'NEUTRALE';
  relevanceScore: number;
  summaryReason: string;
}

export interface ExposureBucket {
  label: string;
  valueEur: number;
  weightPct: number;
  exceedsLimit?: boolean;
}

export interface PortfolioExposureSummary {
  currencyExposures: ExposureBucket[];
  sectorExposures: ExposureBucket[];
  nonEurInvestedPct: number;
  usdExposurePct: number;
}

export type StrategyRiskProfile = 'PRUDENTE' | 'BILANCIATO' | 'DINAMICO';

export const STRATEGY_RISK_PROFILE_LABELS: Record<StrategyRiskProfile, string> = {
  PRUDENTE: 'Prudente',
  BILANCIATO: 'Bilanciato',
  DINAMICO: 'Dinamico',
};

export type StrategyActionType = 'BUY' | 'INCREASE' | 'REDUCE' | 'SELL';

export const STRATEGY_ACTION_LABELS: Record<StrategyActionType, string> = {
  BUY: 'Nuovo Acquisto',
  INCREASE: 'Incremento',
  REDUCE: 'Riduzione',
  SELL: 'Vendita Totale',
};

export type StrategyDecisionStatus = 'PENDING' | 'APPLIED' | 'IGNORED';
export type StrategyConfidence = 'ALTA' | 'MEDIA' | 'BASSA';

export interface StrategyPillarBreakdown {
  technical: number;
  fundamental: number;
  macro: number;
  news: number;
}

export interface StrategyCandidateScore {
  symbolKey: string;
  ticker: string;
  productName: string;
  isin: string;
  assetType: AssetType;
  currency: CurrencyCode;
  finecoAvailable: CatalogProduct['finecoAvailable'];
  broadDiversified: boolean;
  sector: string;
  geography: string;
  terPct: number;
  dataQuality: DataQuality;
  inPortfolio: boolean;
  inWatchlist: boolean;
  currentPrice: number;
  currentFxRateToEur: number;
  currentPriceEur: number;
  portfolioWeightPct: number;
  portfolioPnlPct: number;
  compositeScore: number;
  confidence: StrategyConfidence;
  pillars: StrategyPillarBreakdown;
  excludedReason: string;
  keyReasons: string[];
}

export interface StrategySuggestionDraft {
  suggestionKey: string;
  action: StrategyActionType;
  ticker: string;
  productName: string;
  isin: string;
  assetType: AssetType;
  currency: CurrencyCode;
  suggestedPrice: number;
  suggestedFxRateToEur: number;
  suggestedQuantity: number;
  suggestedAmountEur: number;
  estimatedCommissionEur: number;
  compositeScore: number;
  confidence: StrategyConfidence;
  pillars: StrategyPillarBreakdown;
  rationale: string;
  riskNote: string;
  finecoAvailable: CatalogProduct['finecoAvailable'];
  priorityOrder: number;
}

export interface StrategySuggestionRecord {
  id: string;
  ownerId: string;
  portfolioId?: 'titoli';
  suggestionKey: string;
  action: StrategyActionType;
  ticker: string;
  productName: string;
  isin: string;
  assetType: AssetType;
  currency: CurrencyCode;
  suggestedPrice: number;
  suggestedFxRateToEur: number;
  suggestedQuantity: number;
  suggestedAmountEur: number;
  compositeScore: number;
  confidence: StrategyConfidence;
  rationale: string;
  riskNote: string;
  status: StrategyDecisionStatus;
  decisionNote: string;
  decidedAtIso: string;
  decidedAtMs: number;
  linkedTransactionId: string;
  createdAtIso: string;
  createdAtMs: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StrategyMetaRecord {
  id: string;
  ownerId: string;
  portfolioId?: 'titoli';
  riskProfile: StrategyRiskProfile;
  portfolioValueEur: number;
  totalPnlPct: number;
  cashPct: number;
  sp500Price: number;
  regimeLabel: string;
  activeAlertsCount: number;
  highNewsCount: number;
  topSuggestionKeys: string[];
  snapshotAtIso: string;
  snapshotAtMs: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StrategyChangeSummary {
  hasBaseline: boolean;
  previousSnapshotIso: string;
  hoursSinceLastVisit: number | null;
  portfolioDeltaEur: number | null;
  portfolioDeltaPct: number | null;
  sp500DeltaPct: number | null;
  regimeChanged: boolean;
  previousRegime: string;
  currentRegime: string;
  newAlertsCount: number;
  newHighNewsCount: number;
  enteredSuggestions: string[];
  exitedSuggestions: string[];
  bullets: string[];
}

export interface PrefillSuggestionTrade {
  suggestionKey: string;
  action: StrategyActionType;
  ticker: string;
  productName: string;
  isin: string;
  assetType: AssetType;
  currency: CurrencyCode;
  price: number;
  fxRateToEur: number;
  quantity: number;
  note: string;
}

export type BacktestStrategyMode = 'CUSTOM_ALLOCATION' | 'MOMENTUM_SMA' | 'DEFENSIVE_CORE';
export type BacktestHorizon = '3M' | '6M' | '1Y' | 'MAX';
export type BacktestRebalanceFrequency = 'NONE' | 'MONTHLY' | 'QUARTERLY';

export const BACKTEST_MODE_LABELS: Record<BacktestStrategyMode, string> = {
  CUSTOM_ALLOCATION: 'Allocazione Statica / Ribilanciata',
  MOMENTUM_SMA: 'Momentum & Trend (SMA + Stop Loss)',
  DEFENSIVE_CORE: 'Portafoglio Core Bilanciato',
};

export const BACKTEST_REBALANCE_LABELS: Record<BacktestRebalanceFrequency, string> = {
  NONE: 'Nessun ribilanciamento (Buy & Hold)',
  MONTHLY: 'Mensile',
  QUARTERLY: 'Trimestrale',
};

export interface BacktestAllocationItem {
  ticker: string;
  weightPct: number;
}

export interface BacktestConfig {
  name: string;
  strategyMode: BacktestStrategyMode;
  horizon: BacktestHorizon;
  rebalanceFrequency: BacktestRebalanceFrequency;
  initialCapital: number;
  minCashPct: number;
  stopLossPct: number; // 0 = disabled
  eurBenchmarkTicker: 'CSSPX.MI' | 'SWDA.MI';
  allocations: BacktestAllocationItem[];
}

export interface BacktestChartPoint {
  date: string;
  dateLabel: string;
  netValueEur: number;
  grossValueEur: number;
  cashEur: number;
  netBase100: number;
  grossBase100: number;
  sp500Base100: number | null;
  eurBenchBase100: number | null;
  drawdownPct: number;
  sp500DrawdownPct: number | null;
}

export interface BacktestSimulatedTrade {
  id: string;
  date: string;
  type: TransactionType;
  ticker: string;
  productName: string;
  assetType: AssetType;
  currency: CurrencyCode;
  quantity: number;
  price: number;
  fxRateToEur: number;
  grossAmountEur: number;
  commissionEur: number;
  reason: string;
}

export interface BacktestResult {
  canRun: boolean;
  errorMessage: string;
  warnings: string[];
  missingHistoryTickers: string[];
  startDate: string;
  endDate: string;
  tradingDays: number;
  finalValueEur: number;
  grossFinalValueEur: number;
  totalReturnPct: number;
  grossReturnPct: number;
  commissionDragEur: number;
  commissionDragPct: number;
  totalCommissionsEur: number;
  tradesCount: number;
  sp500ReturnPct: number | null;
  eurBenchReturnPct: number | null;
  alphaVsSp500Pct: number | null;
  alphaVsEurBenchPct: number | null;
  maxDrawdownPct: number;
  sp500MaxDrawdownPct: number | null;
  volatilityPct: number;
  sp500VolatilityPct: number | null;
  sharpeRatio: number | null;
  sp500SharpeRatio: number | null;
  winDaysPct: number;
  bestDayPct: number;
  worstDayPct: number;
  allocationsSummary: string;
  points: BacktestChartPoint[];
  trades: BacktestSimulatedTrade[];
}

export interface SavedBacktestRecord {
  id: string;
  ownerId: string;
  portfolioId?: 'titoli';
  name: string;
  strategyMode: BacktestStrategyMode;
  horizon: BacktestHorizon;
  rebalanceFrequency: BacktestRebalanceFrequency;
  initialCapital: number;
  minCashPct: number;
  stopLossPct: number;
  allocationsSummary: string;
  startDate: string;
  endDate: string;
  finalValueEur: number;
  totalReturnPct: number;
  grossReturnPct: number;
  sp500ReturnPct: number | null;
  totalCommissionsEur: number;
  tradesCount: number;
  maxDrawdownPct: number;
  volatilityPct: number;
  sharpeRatio: number | null;
  createdAtIso: string;
  createdAtMs: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type OperatorCoverageStatus = 'OK' | 'LIMITED' | 'UNSUPPORTED';

export interface OperatorInstitutionItem {
  organization: string;
  pctHeld: number;
  shares: number;
  valueUsd: number;
  reportDate: string;
}

export interface OperatorInsiderTradeItem {
  filerName: string;
  filerRelation: string;
  transactionType: 'BUY' | 'SELL' | 'OTHER';
  shares: number;
  valueUsd: number;
  startDate: string;
  ownership: string;
}

export interface MarketOperatorSnapshot {
  id: string;
  ownerId: string;
  symbolKey: string;
  productName: string;
  coverageStatus: OperatorCoverageStatus;
  coverageNote: string;
  provider: string;
  institutionsPercentHeld: number | null;
  insidersPercentHeld: number | null;
  floatPercentHeld: number | null;
  institutionsCount: number | null;
  netInsiderBuysCount: number | null;
  netInsiderSellsCount: number | null;
  netInsiderShares: number | null;
  insiderPeriod: string;
  topInstitutions: OperatorInstitutionItem[];
  recentInsiders: OperatorInsiderTradeItem[];
  secSearchSummary: string;
  fetchedAtIso: string;
  fetchedAtMs: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type PortfolioReportType = 'WEEKLY' | 'MONTHLY' | 'SIX_MONTH_FINAL';
export type PortfolioReportVerdict =
  | 'POSITIVO'
  | 'NEUTRALE'
  | 'DA_OTTIMIZZARE'
  | 'IN_CORSO';

export const REPORT_TYPE_LABELS: Record<PortfolioReportType, string> = {
  WEEKLY: 'Report Settimanale (7 gg)',
  MONTHLY: 'Report Mensile (30 gg)',
  SIX_MONTH_FINAL: 'Report Finale Test 6 Mesi (180 gg)',
};

export const REPORT_VERDICT_LABELS: Record<PortfolioReportVerdict, string> = {
  POSITIVO: 'Positivo con Disciplina',
  NEUTRALE: 'In Linea / Neutrale',
  DA_OTTIMIZZARE: 'Da Ottimizzare',
  IN_CORSO: 'Test in Corso (Parziale)',
};

export interface ReportRiskCheckRow {
  label: string;
  passed: boolean;
  actualText: string;
  targetText: string;
}

export interface ReportPositionAttribution {
  symbolKey: string;
  ticker: string;
  productName: string;
  weightPct: number;
  marketValueEur: number;
  unrealizedPnlEur: number;
  unrealizedPnlPct: number;
}

export interface PortfolioReportDraft {
  portfolioId: PortfolioId;
  title: string;
  reportType: PortfolioReportType;
  verdictStatus: PortfolioReportVerdict;
  periodStartDate: string;
  periodEndDate: string;
  elapsedTestDays: number;
  targetTestDays: number;
  testProgressPct: number;
  isSixMonthComplete: boolean;
  startingValueEur: number;
  endingValueEur: number;
  netPnlEur: number;
  netReturnPct: number;
  grossReturnPct: number;
  sp500ReturnPct: number | null;
  eurBenchReturnPct: number | null;
  eurBenchmarkTicker: 'CSSPX.MI' | 'SWDA.MI' | 'BTC-EUR';
  alphaVsSp500Pct: number | null;
  alphaVsEurBenchPct: number | null;
  totalCommissionsEur: number;
  commissionImpactPct: number;
  maxDrawdownPct: number;
  sp500MaxDrawdownPct: number | null;
  volatilityPct: number | null;
  sharpeRatio: number | null;
  tradesCount: number;
  buyTradesCount: number;
  sellTradesCount: number;
  openPositionsCount: number;
  cashEur: number;
  cashPct: number;
  appliedSuggestionsCount: number;
  ignoredSuggestionsCount: number;
  pendingSuggestionsCount: number;
  activeAlertsCount: number;
  riskChecks: ReportRiskCheckRow[];
  riskChecksPassed: number;
  riskChecksTotal: number;
  topContributors: ReportPositionAttribution[];
  laggingPositions: ReportPositionAttribution[];
  executiveSummary: string;
  highlights: string[];
  actionItems: string[];
  markdownBody: string;
}

export interface PortfolioReportRecord {
  id: string;
  ownerId: string;
  portfolioId?: PortfolioId;
  title: string;
  reportType: PortfolioReportType;
  verdictStatus: PortfolioReportVerdict;
  periodStartDate: string;
  periodEndDate: string;
  elapsedTestDays: number;
  startingValueEur: number;
  endingValueEur: number;
  netReturnPct: number;
  sp500ReturnPct: number | null;
  eurBenchReturnPct: number | null;
  eurBenchmarkTicker: string;
  alphaVsSp500Pct: number | null;
  totalCommissionsEur: number;
  maxDrawdownPct: number;
  tradesCount: number;
  openPositionsCount: number;
  cashPct: number;
  riskChecksPassed: number;
  riskChecksTotal: number;
  executiveSummary: string;
  highlights: string[];
  actionItems: string[];
  markdownBody: string;
  createdAtIso: string;
  createdAtMs: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type DashboardWidgetId =
  | 'GLOBAL_PORTFOLIO'
  | 'KPI_STRIP'
  | 'ALERTS'
  | 'BENCHMARKS'
  | 'STRATEGY'
  | 'PERFORMANCE_CHARTS'
  | 'OPEN_POSITIONS'
  | 'RECENT_TRANSACTIONS'
  | 'OPERATORS_REPORTS'
  | 'NEWS_EVENTS'
  | 'RISK_RULES';

export type DashboardWidgetSpan = 'FULL' | 'HALF';
export type DashboardPresetId = 'DEFAULT' | 'OPERATIVE' | 'ANALYST' | 'CUSTOM';

export interface DashboardWidgetConfig {
  id: DashboardWidgetId;
  span: DashboardWidgetSpan;
  visible: boolean;
}

export interface DashboardLayoutConfig {
  id: string;
  ownerId: string;
  presetName: DashboardPresetId;
  widgets: DashboardWidgetConfig[];
  updatedAtIso: string;
  updatedAtMs: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

