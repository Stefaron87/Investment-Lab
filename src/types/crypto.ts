export type CryptoCategory =
  | 'RISERVA_VALORE'
  | 'SMART_CONTRACT'
  | 'STABLECOIN'
  | 'INFRA'
  | 'ALT'
  | 'LAYER1'
  | 'LAYER2'
  | 'DEFI'
  | 'AI_DATA';

export type CryptoRiskTier = 'CORE' | 'GROWTH' | 'HIGH_BETA';
export type CryptoRiskLevel = 'BASSO' | 'MEDIO' | 'ALTO' | 'MOLTO_ALTO';
export type CryptoRiskProfile = 'PRUDENTE' | 'BILANCIATO' | 'DINAMICO';
export type CryptoDataProviderPreference = 'AUTO' | 'COINGECKO' | 'KRAKEN' | 'COINBASE';
export type CryptoProviderHealthStatus =
  | 'OK'
  | 'RATE_LIMIT'
  | 'GEO_BLOCKED'
  | 'TIMEOUT'
  | 'ERROR'
  | 'SKIPPED';
export type CryptoTradeCurrency = 'EUR' | 'USD';
export type CryptoTransactionType = 'BUY' | 'SELL';
export type CryptoCycleRegime =
  | 'CAPITOLAZIONE'
  | 'ACCUMULO'
  | 'TREND_RIALZISTA'
  | 'EUFORIA_RISCHIO'
  | 'LATERALE';

export type CryptoNewsCategory =
  | 'BITCOIN_ETF'
  | 'DEFI_L2'
  | 'REGOLAMENTAZIONE'
  | 'MACRO_LIQUIDITA'
  | 'SICUREZZA'
  | 'MERCATO';

export type CryptoNewsTopic =
  | 'REGOLAMENTAZIONE_MICA'
  | 'ETF_FLUSSI'
  | 'HACK_EXPLOIT'
  | 'EXCHANGE_RISCHI'
  | 'STABLECOIN_PEG'
  | 'UPGRADE_HALVING'
  | 'TOKEN_UNLOCK'
  | 'FED_BCE_LIQUIDITA'
  | 'GEOPOLITICA'
  | 'ADOZIONE_ISTITUZIONALE'
  | 'SENTIMENT_WHALE'
  | 'MERCATO';

export type CryptoNewsHorizon = 'BREVE' | 'MEDIO' | 'LUNGO';
export type CryptoNewsReliability = 'ALTA' | 'MEDIA' | 'BASSA';
export type CryptoNewsType =
  | 'FATTO'
  | 'INDISCREZIONE'
  | 'OPINIONE'
  | 'COMUNICATO_UFFICIALE';

export type CryptoRssSourceKind = 'EDITORIAL' | 'REGULATOR' | 'CUSTOM';
export type CryptoRssSourceHealthStatus =
  | 'OK'
  | 'TIMEOUT'
  | 'ERROR'
  | 'BLOCKED'
  | 'SKIPPED';

export type CryptoImpactLevel = 'ALTO' | 'MEDIO' | 'BASSO';
export type CryptoSentiment = 'POSITIVO' | 'NEUTRALE' | 'NEGATIVO';

export type CryptoBacktestMode = 'REBALANCE_HOLD' | 'MOMENTUM_SMA50' | 'BTC_ETH_CORE';
export type CryptoBacktestHorizon = '3M' | '6M' | '1Y';
export type CryptoBacktestRebalance = 'NONE' | 'WEEKLY' | 'MONTHLY';

export const CRYPTO_DEFAULT_INITIAL_CAPITAL = 100000;

export const CRYPTO_SELECTABLE_CATEGORIES: CryptoCategory[] = [
  'RISERVA_VALORE',
  'SMART_CONTRACT',
  'STABLECOIN',
  'INFRA',
  'ALT',
];

export const CRYPTO_CATEGORY_LABELS: Record<CryptoCategory, string> = {
  RISERVA_VALORE: 'Valuta / Riserva di valore',
  SMART_CONTRACT: 'Smart Contract',
  STABLECOIN: 'Stablecoin',
  INFRA: 'Infrastruttura',
  ALT: 'Altro',
  LAYER1: 'Smart Contract (L1)',
  LAYER2: 'Infrastruttura (L2)',
  DEFI: 'DeFi & Lending',
  AI_DATA: 'Infrastruttura AI / Dati',
};

export const CRYPTO_TIER_LABELS: Record<CryptoRiskTier, string> = {
  CORE: 'Core (BTC / ETH / Stable)',
  GROWTH: 'Large-Cap Consolidate',
  HIGH_BETA: 'Alta Volatilità / Tematiche',
};

export const CRYPTO_RISK_LEVEL_LABELS: Record<CryptoRiskLevel, string> = {
  BASSO: 'Basso',
  MEDIO: 'Medio',
  ALTO: 'Alto',
  MOLTO_ALTO: 'Molto alto',
};

export const CRYPTO_PROVIDER_LABELS: Record<CryptoDataProviderPreference, string> = {
  AUTO: 'Automatica (CoinGecko → Kraken → Coinbase → Yahoo)',
  COINGECKO: 'CoinGecko (prioritaria con fallback)',
  KRAKEN: 'Kraken (prioritaria con fallback)',
  COINBASE: 'Coinbase (prioritaria con fallback)',
};

export const CRYPTO_CYCLE_LABELS: Record<CryptoCycleRegime, string> = {
  CAPITOLAZIONE: 'Capitolazione / Paura Estrema',
  ACCUMULO: 'Accumulo / Paura',
  LATERALE: 'Neutrale / Consolidamento',
  TREND_RIALZISTA: 'Trend Rialzista / Ottimismo',
  EUFORIA_RISCHIO: 'Euforia / Rischio Surriscaldamento',
};

export const CRYPTO_NEWS_CATEGORY_LABELS: Record<CryptoNewsCategory, string> = {
  BITCOIN_ETF: 'ETF Spot & Flussi',
  DEFI_L2: 'DeFi & Layer 2',
  REGOLAMENTAZIONE: 'Regolamentazione (MiCA / SEC)',
  MACRO_LIQUIDITA: 'Macro & Liquidità',
  SICUREZZA: 'Sicurezza & Protocolli',
  MERCATO: 'Mercato & Ciclo',
};

export const CRYPTO_NEWS_TOPIC_LABELS: Record<CryptoNewsTopic, string> = {
  REGOLAMENTAZIONE_MICA: 'Regolamentazione & MiCA / Tasse',
  ETF_FLUSSI: 'ETF Spot & Flussi Istituzionali',
  HACK_EXPLOIT: 'Hack, Exploit & Sicurezza',
  EXCHANGE_RISCHI: 'Exchange & Insolvenze',
  STABLECOIN_PEG: 'Stablecoin & Tenuta Peg',
  UPGRADE_HALVING: 'Upgrade Rete & Halving',
  TOKEN_UNLOCK: 'Token Unlock & Emissioni',
  FED_BCE_LIQUIDITA: 'Fed, BCE & Liquidità Globale',
  GEOPOLITICA: 'Geopolitica & Sanzioni',
  ADOZIONE_ISTITUZIONALE: 'Adozione Aziende & Governi',
  SENTIMENT_WHALE: 'Sentiment Social & Grandi Operatori',
  MERCATO: 'Mercato & Ciclo Generale',
};

export const CRYPTO_NEWS_HORIZON_LABELS: Record<CryptoNewsHorizon, string> = {
  BREVE: 'Breve termine',
  MEDIO: 'Medio termine',
  LUNGO: 'Lungo termine',
};

export const CRYPTO_NEWS_RELIABILITY_LABELS: Record<CryptoNewsReliability, string> = {
  ALTA: 'Alta',
  MEDIA: 'Media',
  BASSA: 'Bassa',
};

export const CRYPTO_NEWS_TYPE_LABELS: Record<CryptoNewsType, string> = {
  FATTO: 'Fatto confermato',
  COMUNICATO_UFFICIALE: 'Comunicato ufficiale',
  OPINIONE: 'Opinione / Analisi',
  INDISCREZIONE: 'Indiscrezione non confermata',
};

export const DEFAULT_CRYPTO_RSS_SOURCES: CryptoRssSourceConfig[] = [
  {
    id: 'coindesk',
    name: 'CoinDesk',
    url: 'https://www.coindesk.com/arc/outboundfeeds/rss/',
    kind: 'EDITORIAL',
    defaultReliability: 'MEDIA',
    enabled: true,
    custom: false,
  },
  {
    id: 'cointelegraph',
    name: 'Cointelegraph',
    url: 'https://cointelegraph.com/rss',
    kind: 'EDITORIAL',
    defaultReliability: 'MEDIA',
    enabled: true,
    custom: false,
  },
  {
    id: 'theblock',
    name: 'The Block',
    url: 'https://www.theblock.co/rss.xml',
    kind: 'EDITORIAL',
    defaultReliability: 'ALTA',
    enabled: true,
    custom: false,
  },
  {
    id: 'decrypt',
    name: 'Decrypt',
    url: 'https://decrypt.co/feed',
    kind: 'EDITORIAL',
    defaultReliability: 'MEDIA',
    enabled: true,
    custom: false,
  },
  {
    id: 'bitcoinmagazine',
    name: 'Bitcoin Magazine',
    url: 'https://bitcoinmagazine.com/.rss/full/',
    kind: 'EDITORIAL',
    defaultReliability: 'MEDIA',
    enabled: true,
    custom: false,
  },
  {
    id: 'esma',
    name: 'ESMA (UE)',
    url: 'https://www.esma.europa.eu/rss.xml',
    kind: 'REGULATOR',
    defaultReliability: 'ALTA',
    enabled: true,
    custom: false,
  },
  {
    id: 'eu_mica',
    name: 'Commissione Europea (MiCA)',
    url: 'https://ec.europa.eu/commission/presscorner/api/rss?language=en',
    kind: 'REGULATOR',
    defaultReliability: 'ALTA',
    enabled: true,
    custom: false,
  },
  {
    id: 'sec',
    name: 'SEC (USA)',
    url: 'https://www.sec.gov/news/pressreleases.rss',
    kind: 'REGULATOR',
    defaultReliability: 'ALTA',
    enabled: true,
    custom: false,
  },
  {
    id: 'bancaditalia',
    name: "Banca d'Italia",
    url: 'https://www.bancaditalia.it/util/index.rss.html?lingua=it',
    kind: 'REGULATOR',
    defaultReliability: 'ALTA',
    enabled: true,
    custom: false,
  },
  {
    id: 'consob',
    name: 'CONSOB',
    url: 'https://www.consob.it/web/area-pubblica/rss-comunicati',
    kind: 'REGULATOR',
    defaultReliability: 'ALTA',
    enabled: true,
    custom: false,
  },
];

export const DEFAULT_GEMINI_DAILY_LIMIT = 20;

export interface CryptoProviderStatusRecord {
  provider: string;
  status: CryptoProviderHealthStatus;
  detail: string;
}

export interface CryptoPortfolioSettings {
  ownerId: string;
  portfolioId?: 'crypto';
  initialCapital: number;
  startDate: string;
  tradingFeePct: number;
  maxSingleAssetPct: number;
  minBtcEthCorePct: number;
  minStableCashPct: number;
  defaultStopLossPct: number;
  defaultTakeProfitPct: number;
  minPositions: number;
  riskProfile: CryptoRiskProfile;
  preferredProvider?: CryptoDataProviderPreference;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CryptoAsset {
  id: string;
  ownerId: string;
  symbol: string;
  baseCode: string;
  coingeckoId: string;
  name: string;
  category: CryptoCategory;
  riskTier: CryptoRiskTier;
  riskLevel?: CryptoRiskLevel;
  active: boolean;
  inWatchlist: boolean;
  note: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CryptoAssetInput {
  symbol: string;
  baseCode: string;
  coingeckoId: string;
  name: string;
  category: CryptoCategory;
  riskTier: CryptoRiskTier;
  riskLevel?: CryptoRiskLevel;
  active: boolean;
  inWatchlist: boolean;
  note: string;
}

export interface CryptoTransaction {
  id: string;
  ownerId: string;
  portfolioId?: 'crypto';
  type: CryptoTransactionType;
  symbol: string;
  baseCode: string;
  assetName: string;
  category: CryptoCategory;
  currency: CryptoTradeCurrency;
  fxRateToEur: number;
  date: string;
  quantity: number;
  price: number;
  feeEur: number;
  note: string;
  source: 'MANUAL' | 'SUGGESTION';
  suggestionId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CryptoTransactionInput {
  type: CryptoTransactionType;
  symbol: string;
  baseCode: string;
  assetName: string;
  category: CryptoCategory;
  currency: CryptoTradeCurrency;
  fxRateToEur: number;
  date: string;
  quantity: number;
  price: number;
  feeEur: number;
  note: string;
  source: 'MANUAL' | 'SUGGESTION';
  suggestionId: string;
}

export interface CryptoPrefillTrade {
  suggestionKey?: string;
  type: CryptoTransactionType;
  symbol: string;
  baseCode: string;
  assetName: string;
  category: CryptoCategory;
  priceEur: number;
  quantity?: number;
  note?: string;
}

export interface CryptoQuote {
  id: string;
  ownerId: string;
  symbolKey: string;
  baseCode: string;
  priceEur: number;
  priceUsd: number;
  change24hPct: number;
  change7dPct: number;
  change30dPct?: number | null;
  change1yPct?: number | null;
  marketCapEur: number;
  volume24hEur: number;
  athEur: number;
  athChangePct: number;
  circulatingSupply?: number | null;
  maxSupply?: number | null;
  provider: string;
  fetchedAtIso: string;
  fetchedAtMs: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CryptoHistoryBar {
  date: string;
  close: number;
}

export interface CryptoHistorySeries {
  id: string;
  ownerId: string;
  symbolKey: string;
  currency: 'EUR';
  startDate: string;
  endDate: string;
  provider: string;
  fetchedAtIso: string;
  fetchedAtMs: number;
  bars: CryptoHistoryBar[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CryptoMarketPulse {
  id: string;
  ownerId: string;
  fearGreedValue: number;
  fearGreedLabel: string;
  btcDominancePct: number;
  ethDominancePct: number;
  totalMarketCapEur: number;
  marketCapChange24hPct: number;
  corrSp50030d?: number | null;
  corrNasdaq30d?: number | null;
  btcHashRateEhS?: number | null;
  btcActiveAddresses24h?: number | null;
  exchangeFlowsStatus?: string;
  providerStatuses?: CryptoProviderStatusRecord[];
  cycleRegime: CryptoCycleRegime;
  summary: string;
  drivers: string[];
  provider: string;
  updatedAtIso: string;
  updatedAtMs: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CryptoNewsItem {
  id: string;
  ownerId: string;
  contentHash?: string;
  title: string;
  summary: string;
  interpretation: string;
  portfolioImpactNote?: string;
  category: CryptoNewsCategory;
  topicTag?: CryptoNewsTopic;
  impactLevel: CryptoImpactLevel;
  sentiment: CryptoSentiment;
  horizon?: CryptoNewsHorizon;
  sourceReliability?: CryptoNewsReliability;
  newsType?: CryptoNewsType;
  isUnconfirmed?: boolean;
  publishedDate: string;
  publishedAtMs?: number;
  sourceName: string;
  sourceUrl: string;
  relatedAssets: string[];
  provider: 'GEMINI_LITE' | 'GEMINI_SEARCH' | 'RSS';
  fetchedAtIso: string;
  fetchedAtMs: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CryptoRssSourceConfig {
  id: string;
  name: string;
  url: string;
  kind: CryptoRssSourceKind;
  defaultReliability: CryptoNewsReliability;
  enabled: boolean;
  custom?: boolean;
}

export interface CryptoRssSourceStatus {
  sourceId: string;
  sourceName: string;
  url: string;
  kind: CryptoRssSourceKind;
  enabled: boolean;
  status: CryptoRssSourceHealthStatus;
  itemsFetched: number;
  lastAttemptIso: string;
  lastSuccessIso: string;
  detail: string;
}

export interface CryptoNewsMetaConfig {
  id?: string;
  ownerId: string;
  lastSyncAtIso: string;
  lastSyncAtMs: number;
  previousOpenedAtIso: string;
  previousOpenedAtMs: number;
  lastNewItemsCount: number;
  sources: CryptoRssSourceConfig[];
  sourceStatuses: CryptoRssSourceStatus[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GeminiQuotaRecord {
  id?: string;
  ownerId: string;
  dateIso: string;
  dailyLimit: number;
  usedCalls: number;
  titoliCalls: number;
  cryptoCalls: number;
  assistantCalls: number;
  lastCallIso: string;
  lastPortfolio: 'titoli' | 'crypto' | 'assistant' | 'none';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CryptoSearchCandidate {
  symbol: string;
  baseCode: string;
  coingeckoId: string;
  name: string;
  marketCapRank: number | null;
  provider: string;
}

export interface CryptoOpenPosition {
  symbolKey: string;
  baseCode: string;
  assetName: string;
  category: CryptoCategory;
  riskTier: CryptoRiskTier;
  quantity: number;
  avgCostEur: number;
  costBasisEur: number;
  currentPriceEur: number;
  currentPriceUsd: number;
  priceSource: 'LIVE_API' | 'LAST_EXECUTION';
  fetchedAtIso: string;
  provider: string;
  change24hPct: number | null;
  change7dPct: number | null;
  change30dPct?: number | null;
  change1yPct?: number | null;
  dailyPnlEur: number | null;
  athEur: number | null;
  athChangePct: number | null;
  marketValueEur: number;
  unrealizedPnlEur: number;
  unrealizedPnlPct: number;
  weightPct: number;
}

export interface CryptoRiskWarning {
  id: string;
  severity: 'warning' | 'info';
  title: string;
  detail: string;
}

export interface CryptoPortfolioSummary {
  initialCapital: number;
  cashEur: number;
  cashPct: number;
  stablecoinsEur: number;
  totalLiquidityEur: number;
  liquidityPct: number;
  investedValueEur: number;
  totalCostBasisEur: number;
  totalPortfolioValueEur: number;
  dailyPnlEur: number | null;
  unrealizedPnlEur: number;
  unrealizedPnlPct: number;
  realizedPnlEur: number;
  totalPnlEur: number;
  totalPnlPct: number;
  totalFeesEur: number;
  btcEthCorePct: number;
  altcoinPct: number;
  openPositions: CryptoOpenPosition[];
  warnings: CryptoRiskWarning[];
}

export interface CryptoTechnicalChartPoint {
  date: string;
  dateLabel: string;
  close: number;
  sma20: number | null;
  sma50: number | null;
  sma200: number | null;
  bbUpper: number | null;
  bbLower: number | null;
  rsi14: number | null;
  macd: number | null;
  macdSignal: number | null;
  macdHist: number | null;
}

export interface CryptoTechnicalAnalysis {
  symbolKey: string;
  barsCount: number;
  latestDate: string;
  latestPriceEur: number;
  return7D: number | null;
  return30D: number | null;
  return90D: number | null;
  return365D: number | null;
  sma20: number | null;
  sma50: number | null;
  sma200: number | null;
  distSma20Pct: number | null;
  distSma50Pct: number | null;
  distSma200Pct: number | null;
  rsi14: number | null;
  rsiState: 'ND' | 'IPERVENDUTO' | 'NEUTRALE' | 'IPERCOMPRATO';
  macdState: 'ND' | 'RIALZISTA' | 'NEUTRALE' | 'RIBASSISTA';
  volatilityAnn365Pct: number | null;
  high365d: number | null;
  low365d: number | null;
  drawdownFromHighPct: number | null;
  trendRegime: 'DATI_INSUFFICIENTI' | 'RIALZISTA' | 'LATERALE' | 'RIBASSISTA';
  technicalScore: number | null;
  factors: Array<{ label: string; impact: number; detail: string }>;
  series: CryptoTechnicalChartPoint[];
}

export interface CryptoStrategyPillars {
  technical: number;
  cycleSentiment: number;
  riskStructure: number;
  newsCatalyst: number;
}

export interface CryptoStrategyCandidateScore {
  symbolKey: string;
  baseCode: string;
  name: string;
  category: CryptoCategory;
  riskTier: CryptoRiskTier;
  riskLevel?: CryptoRiskLevel;
  inPortfolio: boolean;
  currentPriceEur: number;
  portfolioWeightPct: number;
  portfolioPnlPct: number;
  compositeScore: number;
  confidence: 'ALTA' | 'MEDIA' | 'BASSA';
  pillars: CryptoStrategyPillars;
  keyReasons: string[];
  strategyNote?: string;
}

export type CryptoStrategyDecisionStatus = 'PENDING' | 'APPLIED' | 'IGNORED';

export interface CryptoStrategySuggestion {
  suggestionKey: string;
  action: 'BUY' | 'INCREASE' | 'REDUCE' | 'SELL';
  symbol: string;
  baseCode: string;
  assetName: string;
  category: CryptoCategory;
  suggestedPriceEur: number;
  suggestedQuantity: number;
  suggestedAmountEur: number;
  estimatedFeeEur: number;
  compositeScore: number;
  confidence: 'ALTA' | 'MEDIA' | 'BASSA';
  pillars: CryptoStrategyPillars;
  rationale: string;
  riskNote: string;
  priorityOrder: number;
}

export interface CryptoStrategySuggestionRecord {
  id: string;
  ownerId: string;
  portfolioId?: 'crypto';
  suggestionKey: string;
  action: 'BUY' | 'INCREASE' | 'REDUCE' | 'SELL';
  symbol: string;
  baseCode: string;
  assetName: string;
  category: CryptoCategory;
  suggestedPriceEur: number;
  suggestedQuantity: number;
  suggestedAmountEur: number;
  estimatedFeeEur: number;
  compositeScore: number;
  confidence: 'ALTA' | 'MEDIA' | 'BASSA';
  rationale: string;
  riskNote: string;
  status: CryptoStrategyDecisionStatus;
  decisionNote: string;
  decidedAtIso: string;
  decidedAtMs: number;
  linkedTransactionId: string;
  createdAtIso: string;
  createdAtMs: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CryptoBacktestConfig {
  mode: CryptoBacktestMode;
  horizon: CryptoBacktestHorizon;
  rebalance: CryptoBacktestRebalance;
  initialCapital: number;
  minCashPct: number;
  feePct: number;
  stopLossPct: number;
  allocations: Array<{ symbol: string; weightPct: number }>;
}

export interface CryptoBacktestPoint {
  date: string;
  dateLabel: string;
  portfolioValueEur: number;
  portfolioBase100: number;
  btcBase100: number | null;
  ethBase100: number | null;
  drawdownPct: number;
}

export interface CryptoBacktestResult {
  canRun: boolean;
  errorMessage: string;
  startDate: string;
  endDate: string;
  daysCount: number;
  finalValueEur: number;
  totalReturnPct: number;
  btcReturnPct: number | null;
  ethReturnPct: number | null;
  alphaVsBtcPct: number | null;
  totalFeesEur: number;
  tradesCount: number;
  maxDrawdownPct: number;
  volatilityAnnPct: number;
  sharpeRatio: number | null;
  winDaysPct: number;
  points: CryptoBacktestPoint[];
}
