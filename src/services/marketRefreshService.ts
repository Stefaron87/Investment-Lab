import { auth } from '../lib/firebase';
import { getTodayIsoDate, normalizeSymbolKey } from '../lib/portfolioEngine';
import {
  CatalogAssetType,
  CatalogProduct,
  CurrencyCode,
  EventType,
  FundamentalSectorWeight,
  FundamentalTopHolding,
  GeopoliticalRiskLevel,
  HistoricalBar,
  MacroContext,
  MacroIndicatorItem,
  MacroRegimeLabel,
  MacroSourceItem,
  MarketConfig,
  MarketEventItem,
  MarketFundamental,
  MarketHistorySeries,
  MarketNewsItem,
  MarketOperatorSnapshot,
  MarketProviderPreference,
  MarketQuote,
  NewsCategory,
  NewsImpactLevel,
  NewsSentiment,
  OpenPosition,
  OperatorCoverageStatus,
  OperatorInsiderTradeItem,
  OperatorInstitutionItem,
  ProductSearchCandidate,
  RefreshProgressState,
  Transaction,
} from '../types/portfolio';
import {
  saveMarketQuotesBatch,
  updateCatalogProductFlags,
  updateMarketConfigState,
} from './firestoreCatalog';
import { upsertMarketFundamentalsBatch } from './firestoreFundamentals';
import { upsertMarketHistorySeries } from './firestoreHistory';
import { upsertMacroContext } from './firestoreMacroAlerts';
import { upsertMarketEventsBatch, upsertMarketNewsBatch } from './firestoreNews';
import { upsertOperatorHoldingsBatch } from './firestoreOperatorsReports';
import {
  ensureGeminiQuotaDaily,
  getRemainingGeminiCalls,
  recordGeminiQuotaCall,
} from './firestoreQuota';

const TEN_MINUTES_MS = 10 * 60 * 1000;
const AUTO_NEWS_TTL_MS = 4 * 60 * 60 * 1000;
const AUTO_MACRO_TTL_MS = 6 * 60 * 60 * 1000;
const STOCK_FUNDAMENTALS_TTL_MS = 24 * 60 * 60 * 1000;
const ETF_FUNDAMENTALS_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const BATCH_SIZE = 6;
const FUNDAMENTALS_BATCH_SIZE = 4;
const ROTATION_LIMIT = 5;

interface ApiQuoteItem {
  symbol: string;
  ok: boolean;
  price?: number;
  previousClose?: number;
  changePct?: number;
  currency?: CurrencyCode;
  marketState?: string;
  isDelayed?: boolean;
  priceDate?: string;
  exchangeName?: string;
  provider: string;
  error?: string;
}

interface QuotesApiResponse {
  fetchedAtIso: string;
  fetchedAtMs: number;
  fxRatesToEur: Record<string, number>;
  fxErrors: Record<string, string>;
  quotes: ApiQuoteItem[];
}

interface ApiHistoryItem {
  symbol: string;
  ok: boolean;
  currency?: CurrencyCode;
  bars: HistoricalBar[];
  provider: string;
  error?: string;
}

interface HistoryApiResponse {
  fetchedAtIso: string;
  fetchedAtMs: number;
  fromDate: string;
  toDate: string;
  series: ApiHistoryItem[];
}

interface ApiFundamentalItem {
  symbol: string;
  ok: boolean;
  currency: CurrencyCode;
  provider: string;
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
  error?: string;
}

interface FundamentalsApiResponse {
  fetchedAtIso: string;
  fetchedAtMs: number;
  fundamentals: ApiFundamentalItem[];
}

export interface ProvidersStatusResponse {
  providers: Record<
    'YAHOO' | 'TWELVEDATA' | 'ALPHAVANTAGE' | 'GEMINI',
    { configured: boolean; label: string; note: string }
  >;
}

interface NewsSyncApiResponse {
  fetchedAtIso: string;
  fetchedAtMs: number;
  geminiConfigured: boolean;
  geminiUsed: boolean;
  geminiCallsCount?: number;
  rssCount: number;
  groundingSources: Array<{ title: string; url: string }>;
  news: Array<{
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
  }>;
  events: Array<{
    title: string;
    eventDate: string;
    eventType: EventType;
    importance: NewsImpactLevel;
    region: string;
    ticker: string;
    description: string;
    sourceName: string;
    sourceUrl: string;
    provider: 'GEMINI_SEARCH';
  }>;
  warning: string;
}

interface MacroSyncApiResponse {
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
  geminiCallsCount?: number;
  fetchedAtIso: string;
  fetchedAtMs: number;
  warning: string;
}

async function getBearerToken(): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Sessione non attiva.');
  }
  return user.getIdToken();
}

async function callQuotesApi(
  symbols: string[],
  includeFx: boolean,
  provider: MarketProviderPreference
): Promise<QuotesApiResponse> {
  const token = await getBearerToken();
  const resp = await fetch('/api/market?action=quotes', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ symbols, includeFx, provider }),
  });

  if (!resp.ok) {
    const errBody = (await resp.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || `Errore API quotes (${resp.status}).`);
  }

  return (await resp.json()) as QuotesApiResponse;
}

async function callHistoryApi(
  symbols: string[],
  fromDate: string,
  toDate: string,
  provider: MarketProviderPreference
): Promise<HistoryApiResponse> {
  const token = await getBearerToken();
  const resp = await fetch('/api/market?action=history', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ symbols, fromDate, toDate, provider }),
  });

  if (!resp.ok) {
    const errBody = (await resp.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || `Errore API storici (${resp.status}).`);
  }

  return (await resp.json()) as HistoryApiResponse;
}

async function callFundamentalsApi(symbols: string[]): Promise<FundamentalsApiResponse> {
  const token = await getBearerToken();
  const resp = await fetch('/api/market?action=fundamentals', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ symbols }),
  });

  if (!resp.ok) {
    const errBody = (await resp.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || `Errore API fondamentali (${resp.status}).`);
  }

  return (await resp.json()) as FundamentalsApiResponse;
}

async function callNewsSyncApi(
  tickers: string[],
  sectors: string[],
  allowGemini = true
): Promise<NewsSyncApiResponse> {
  const token = await getBearerToken();
  const resp = await fetch('/api/news/sync', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ tickers, sectors, allowGemini }),
  });

  if (!resp.ok) {
    const errBody = (await resp.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || `Errore API notizie ed eventi (${resp.status}).`);
  }

  return (await resp.json()) as NewsSyncApiResponse;
}

async function callMacroSyncApi(
  tickers: string[],
  sectors: string[],
  assetTypes: string[],
  allowGemini = true
): Promise<MacroSyncApiResponse> {
  const token = await getBearerToken();
  const resp = await fetch('/api/macro/sync', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ tickers, sectors, assetTypes, allowGemini }),
  });

  if (!resp.ok) {
    const errBody = (await resp.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || `Errore API contesto macro (${resp.status}).`);
  }

  return (await resp.json()) as MacroSyncApiResponse;
}

export async function searchCatalogProductsApi(
  queryStr: string
): Promise<ProductSearchCandidate[]> {
  const token = await getBearerToken();
  const resp = await fetch(
    `/api/market?action=search&q=${encodeURIComponent(queryStr.trim())}`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }
  );
  if (!resp.ok) {
    const errBody = (await resp.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || `Errore ricerca prodotti (${resp.status}).`);
  }
  const data = (await resp.json()) as { results?: ProductSearchCandidate[] };
  return data.results || [];
}

export async function fetchMarketProvidersStatus(): Promise<ProvidersStatusResponse> {
  const token = await getBearerToken();
  const resp = await fetch('/api/market?action=status', {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  if (!resp.ok) {
    throw new Error('Impossibile leggere lo stato delle API di mercato.');
  }
  return (await resp.json()) as ProvidersStatusResponse;
}

function chunkArray<T>(arr: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    chunks.push(arr.slice(i, i + size));
  }
  return chunks;
}

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map((v) => parseInt(v, 10));
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function extractCachedFxRates(quotes: MarketQuote[]): Record<string, number> {
  const rates: Record<string, number> = { EUR: 1 };
  for (const q of quotes) {
    if (q.symbolKey === 'FX_USD' && q.fxRateToEur > 0) rates.USD = q.fxRateToEur;
    if (q.symbolKey === 'FX_GBP' && q.fxRateToEur > 0) rates.GBP = q.fxRateToEur;
    if (q.symbolKey === 'FX_CHF' && q.fxRateToEur > 0) rates.CHF = q.fxRateToEur;
    if (q.symbolKey === 'FX_DKK' && q.fxRateToEur > 0) rates.DKK = q.fxRateToEur;
  }
  return rates;
}

function buildFundamentalPayload(
  item: ApiFundamentalItem,
  assetType: CatalogAssetType,
  catItem: CatalogProduct | undefined,
  fetchedAtIso: string,
  fetchedAtMs: number,
  existingCached?: MarketFundamental
): Omit<MarketFundamental, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> {
  const sym = normalizeSymbolKey(item.symbol);
  const terFromCat = catItem && catItem.terPct >= 0 ? catItem.terPct : null;
  const keepCached =
    existingCached && (item.provider === 'YAHOO_META' || item.provider === 'ALPHAVANTAGE')
      ? existingCached
      : undefined;

  return {
    symbolKey: sym,
    assetType,
    currency: item.currency || catItem?.currency || keepCached?.currency || 'EUR',
    provider: item.provider || 'YAHOO',
    fetchedAtIso,
    fetchedAtMs,
    peTrailing: item.peTrailing ?? keepCached?.peTrailing ?? null,
    peForward: item.peForward ?? keepCached?.peForward ?? null,
    pbRatio: item.pbRatio ?? keepCached?.pbRatio ?? null,
    roePct: item.roePct ?? keepCached?.roePct ?? null,
    profitMarginPct: item.profitMarginPct ?? keepCached?.profitMarginPct ?? null,
    operatingMarginPct: item.operatingMarginPct ?? keepCached?.operatingMarginPct ?? null,
    debtToEbitda: item.debtToEbitda ?? keepCached?.debtToEbitda ?? null,
    revenueGrowthPct: item.revenueGrowthPct ?? keepCached?.revenueGrowthPct ?? null,
    earningsGrowthPct: item.earningsGrowthPct ?? keepCached?.earningsGrowthPct ?? null,
    dividendYieldPct: item.dividendYieldPct ?? keepCached?.dividendYieldPct ?? null,
    marketCap: item.marketCap ?? keepCached?.marketCap ?? null,
    nextEarningsDate: item.nextEarningsDate || keepCached?.nextEarningsDate || '',
    sector: item.sector || keepCached?.sector || catItem?.sector || '',
    industry: item.industry || keepCached?.industry || '',
    country: item.country || keepCached?.country || catItem?.geography || '',
    fundFamily: item.fundFamily || keepCached?.fundFamily || '',
    fundCategory: item.fundCategory || keepCached?.fundCategory || '',
    terPct: item.terPct ?? keepCached?.terPct ?? terFromCat,
    totalAssets: item.totalAssets ?? keepCached?.totalAssets ?? null,
    topHoldings:
      item.topHoldings && item.topHoldings.length > 0
        ? item.topHoldings
        : keepCached?.topHoldings || [],
    sectorWeights:
      item.sectorWeights && item.sectorWeights.length > 0
        ? item.sectorWeights
        : keepCached?.sectorWeights || [],
    errorMessage: item.ok ? '' : item.error || '',
  };
}

function collectNewsContext(
  openPositions: OpenPosition[],
  catalog: CatalogProduct[]
): { tickers: string[]; sectors: string[] } {
  const tickersSet = new Set<string>();
  const sectorsSet = new Set<string>();

  for (const pos of openPositions) {
    tickersSet.add(normalizeSymbolKey(pos.ticker));
  }
  for (const item of catalog) {
    if (item.inWatchlist && item.active) {
      tickersSet.add(normalizeSymbolKey(item.ticker));
    }
    if ((item.inWatchlist || item.active) && item.sector && item.sector !== 'Ampio Mercato') {
      sectorsSet.add(item.sector);
    }
  }
  tickersSet.add('^GSPC');
  tickersSet.add('CSSPX.MI');
  tickersSet.add('SWDA.MI');

  return {
    tickers: Array.from(tickersSet).slice(0, 18),
    sectors: Array.from(sectorsSet).slice(0, 10),
  };
}

function collectMacroContextPayload(
  openPositions: OpenPosition[],
  catalog: CatalogProduct[]
): { tickers: string[]; sectors: string[]; assetTypes: string[] } {
  const base = collectNewsContext(openPositions, catalog);
  const assetTypesSet = new Set<string>();
  for (const pos of openPositions) {
    assetTypesSet.add(pos.assetType);
  }
  for (const item of catalog) {
    if (item.inWatchlist && item.active && item.assetType !== 'INDICE') {
      assetTypesSet.add(item.assetType);
    }
  }
  return {
    ...base,
    assetTypes: Array.from(assetTypesSet).slice(0, 8),
  };
}

export async function runMarketRefreshSequence(params: {
  userId: string;
  forceManual: boolean;
  marketConfig: MarketConfig | null;
  openPositions: OpenPosition[];
  transactions: Transaction[];
  portfolioStartDate: string;
  catalog: CatalogProduct[];
  existingQuotes: MarketQuote[];
  existingHistory: MarketHistorySeries[];
  existingFundamentals: MarketFundamental[];
  existingNews?: MarketNewsItem[];
  existingMacro?: MacroContext | null;
  onProgress: (state: RefreshProgressState) => void;
}): Promise<{ skippedRecent: boolean; errors: string[] }> {
  const {
    userId,
    forceManual,
    marketConfig,
    openPositions,
    transactions,
    portfolioStartDate,
    catalog,
    existingQuotes,
    existingHistory,
    existingFundamentals,
    existingNews = [],
    existingMacro = null,
    onProgress,
  } = params;

  const nowMs = Date.now();
  const today = getTodayIsoDate();

  // Compute historical window needed (at least ~390 days for SMA 200 & 52W High/Low)
  let earliestDate = portfolioStartDate || today;
  for (const tx of transactions) {
    if (tx.date && tx.date < earliestDate) {
      earliestDate = tx.date;
    }
  }
  const defaultLookback = shiftIsoDate(today, -390);
  const maxSafeLookback = shiftIsoDate(today, -580);
  let neededFromDate = earliestDate < defaultLookback ? earliestDate : defaultLookback;
  if (neededFromDate < maxSafeLookback) {
    neededFromDate = maxSafeLookback;
  }

  const catalogByTicker = new Map<string, CatalogProduct>();
  for (const item of catalog) {
    catalogByTicker.set(normalizeSymbolKey(item.ticker), item);
  }

  // Symbols needing historical closing prices: benchmarks + transactions + open positions + watchlist
  const historySymbolsSet = new Set<string>(['^GSPC', 'CSSPX.MI', 'SWDA.MI', 'EURUSD=X']);
  const currenciesUsed = new Set<CurrencyCode>(['USD']);
  for (const tx of transactions) {
    historySymbolsSet.add(normalizeSymbolKey(tx.ticker));
    if (tx.currency !== 'EUR') currenciesUsed.add(tx.currency);
  }
  for (const pos of openPositions) {
    historySymbolsSet.add(normalizeSymbolKey(pos.ticker));
    if (pos.currency !== 'EUR') currenciesUsed.add(pos.currency);
  }
  for (const item of catalog) {
    if (item.inWatchlist && item.active) {
      historySymbolsSet.add(normalizeSymbolKey(item.ticker));
      if (item.currency !== 'EUR') currenciesUsed.add(item.currency);
    }
  }
  if (currenciesUsed.has('GBP')) historySymbolsSet.add('EURGBP=X');
  if (currenciesUsed.has('CHF')) historySymbolsSet.add('EURCHF=X');
  if (currenciesUsed.has('DKK')) historySymbolsSet.add('EURDKK=X');

  const historyBySymbol = new Map<string, MarketHistorySeries>();
  for (const h of existingHistory) {
    historyBySymbol.set(normalizeSymbolKey(h.symbolKey), h);
  }

  const fullHistorySymbols: string[] = [];
  const incrementalGroups = new Map<string, string[]>();

  for (const sym of historySymbolsSet) {
    const cached = historyBySymbol.get(sym);
    if (!cached || cached.bars.length === 0 || cached.startDate > neededFromDate) {
      fullHistorySymbols.push(sym);
    } else if (cached.endDate < today) {
      const incFrom = shiftIsoDate(cached.endDate, -4);
      const list = incrementalGroups.get(incFrom) || [];
      list.push(sym);
      incrementalGroups.set(incFrom, list);
    }
  }

  // Fundamentals low-frequency cache check (open positions + watchlist, max 8 per refresh)
  const fundamentalsBySymbol = new Map<string, MarketFundamental>();
  for (const f of existingFundamentals) {
    fundamentalsBySymbol.set(normalizeSymbolKey(f.symbolKey), f);
  }
  const fundamentalTargetSet = new Set<string>();
  for (const pos of openPositions) {
    fundamentalTargetSet.add(normalizeSymbolKey(pos.ticker));
  }
  for (const item of catalog) {
    if (item.inWatchlist && item.active && item.assetType !== 'INDICE') {
      fundamentalTargetSet.add(normalizeSymbolKey(item.ticker));
    }
  }
  const staleFundamentalSymbols: string[] = [];
  for (const sym of fundamentalTargetSet) {
    const cat = catalogByTicker.get(sym);
    if (cat?.assetType === 'INDICE') continue;
    const cached = fundamentalsBySymbol.get(sym);
    const assetType: CatalogAssetType = cat?.assetType || 'AZIONE';
    const ttl =
      assetType === 'AZIONE' ? STOCK_FUNDAMENTALS_TTL_MS : ETF_FUNDAMENTALS_TTL_MS;
    if (!cached || nowMs - cached.fetchedAtMs >= ttl) {
      staleFundamentalSymbols.push(sym);
    }
  }
  const fundamentalsToFetch = staleFundamentalSymbols.slice(0, 8);

  const latestNewsFetchedMs = existingNews.reduce(
    (max, item) => Math.max(max, item.fetchedAtMs || 0),
    0
  );
  const shouldSyncNews =
    existingNews.length === 0 ||
    (forceManual
      ? nowMs - latestNewsFetchedMs >= TEN_MINUTES_MS
      : nowMs - latestNewsFetchedMs >= AUTO_NEWS_TTL_MS);

  const shouldSyncMacro =
    !existingMacro ||
    (forceManual
      ? nowMs - existingMacro.fetchedAtMs >= TEN_MINUTES_MS
      : nowMs - existingMacro.fetchedAtMs >= AUTO_MACRO_TTL_MS);

  const hasMissingHistory = fullHistorySymbols.length > 0;
  const hasMissingFundamentals = fundamentalsToFetch.length > 0;

  if (
    !forceManual &&
    !hasMissingHistory &&
    !hasMissingFundamentals &&
    !shouldSyncNews &&
    !shouldSyncMacro &&
    marketConfig &&
    marketConfig.lastRefreshAtMs > 0 &&
    nowMs - marketConfig.lastRefreshAtMs < TEN_MINUTES_MS
  ) {
    return { skippedRecent: true, errors: [] };
  }

  const provider = marketConfig?.preferredProvider || 'AUTO';

  // Priority 1: Open positions + Benchmarks
  const prioritySet = new Set<string>(['^GSPC', 'CSSPX.MI', 'SWDA.MI']);
  for (const pos of openPositions) {
    prioritySet.add(normalizeSymbolKey(pos.ticker));
  }
  for (const item of catalog) {
    if (item.isBenchmark) {
      prioritySet.add(normalizeSymbolKey(item.ticker));
    }
  }

  // Priority 2: Watchlist items
  const watchlistList: string[] = [];
  for (const item of catalog) {
    const sym = normalizeSymbolKey(item.ticker);
    if (item.inWatchlist && !prioritySet.has(sym)) {
      watchlistList.push(sym);
    }
  }

  // Priority 3: Rotation of active non-watchlist catalog items (max 5)
  const watchlistSet = new Set(watchlistList);
  const rotationCandidates = catalog
    .filter((item) => {
      const sym = normalizeSymbolKey(item.ticker);
      return item.active && !prioritySet.has(sym) && !watchlistSet.has(sym);
    })
    .sort((a, b) => a.lastCheckedAtMs - b.lastCheckedAtMs)
    .slice(0, ROTATION_LIMIT)
    .map((item) => normalizeSymbolKey(item.ticker));

  const quoteBatches: Array<{ label: string; symbols: string[]; includeFx: boolean }> = [];
  chunkArray(Array.from(prioritySet), BATCH_SIZE).forEach((syms, idx) => {
    quoteBatches.push({
      label:
        idx === 0
          ? 'Fase A: Recupero cambi EUR, posizioni aperte e benchmark...'
          : 'Fase A: Aggiornamento posizioni e benchmark...',
      symbols: syms,
      includeFx: idx === 0,
    });
  });
  chunkArray(watchlistList, BATCH_SIZE).forEach((syms) => {
    quoteBatches.push({
      label: 'Fase A: Aggiornamento prodotti in watchlist...',
      symbols: syms,
      includeFx: false,
    });
  });
  chunkArray(rotationCandidates, BATCH_SIZE).forEach((syms) => {
    quoteBatches.push({
      label: 'Fase A: Verifica a rotazione del catalogo prodotti...',
      symbols: syms,
      includeFx: false,
    });
  });

  if (quoteBatches.length === 0) {
    quoteBatches.push({
      label: 'Fase A: Recupero tassi di cambio EUR...',
      symbols: [],
      includeFx: true,
    });
  }

  const historyBatches: Array<{
    label: string;
    symbols: string[];
    fromDate: string;
    toDate: string;
  }> = [];
  chunkArray(fullHistorySymbols, BATCH_SIZE).forEach((syms) => {
    historyBatches.push({
      label: 'Fase B: Recupero storico giornaliero titoli, cambi e benchmark...',
      symbols: syms,
      fromDate: neededFromDate,
      toDate: today,
    });
  });
  for (const [incFrom, syms] of incrementalGroups.entries()) {
    chunkArray(syms, BATCH_SIZE).forEach((chunk) => {
      historyBatches.push({
        label: 'Fase B: Riempimento chiusure giornaliere dall’ultimo aggiornamento...',
        symbols: chunk,
        fromDate: incFrom,
        toDate: today,
      });
    });
  }

  const fundamentalBatches = chunkArray(fundamentalsToFetch, FUNDAMENTALS_BATCH_SIZE);

  const totalSteps =
    quoteBatches.length +
    historyBatches.length +
    fundamentalBatches.length +
    (shouldSyncNews ? 1 : 0) +
    (shouldSyncMacro ? 1 : 0) +
    1;
  let currentStep = 0;
  const errors: string[] = [];
  const fxRates: Record<string, number> = extractCachedFxRates(existingQuotes);
  let successCount = 0;
  let totalRequested = 0;

  // Step A: Spot Quotes & FX
  for (let i = 0; i < quoteBatches.length; i++) {
    const batch = quoteBatches[i];
    currentStep += 1;
    onProgress({
      running: true,
      step: currentStep,
      totalSteps,
      pct: Math.round(((currentStep - 0.5) / totalSteps) * 100),
      label: batch.label,
      errors: [...errors],
    });

    totalRequested += batch.symbols.length;

    try {
      const resp = await callQuotesApi(batch.symbols, batch.includeFx, provider);

      if (batch.includeFx) {
        const fxQuotesToSave: Array<
          Omit<MarketQuote, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
        > = [];
        for (const [cur, rate] of Object.entries(resp.fxRatesToEur)) {
          if (cur !== 'EUR' && rate > 0) {
            fxRates[cur] = rate;
            fxQuotesToSave.push({
              symbolKey: `FX_${cur}`,
              price: Number((1 / rate).toFixed(6)),
              previousClose: Number((1 / rate).toFixed(6)),
              changePct: 0,
              currency: cur as CurrencyCode,
              priceEur: rate,
              fxRateToEur: rate,
              marketState: 'FX',
              isDelayed: false,
              priceDate: getTodayIsoDate(),
              fetchedAtIso: resp.fetchedAtIso,
              fetchedAtMs: resp.fetchedAtMs,
              provider: 'YAHOO',
              exchangeName: 'FX',
              errorMessage: '',
            });
          }
        }
        for (const [cur, errText] of Object.entries(resp.fxErrors || {})) {
          errors.push(`Cambio EUR/${cur}: ${errText} (usato ultimo valore salvato se disponibile)`);
        }
        if (fxQuotesToSave.length > 0) {
          await saveMarketQuotesBatch(userId, fxQuotesToSave);
        }
      }

      const quotesToSave: Array<
        Omit<MarketQuote, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
      > = [];

      for (const q of resp.quotes) {
        const sym = normalizeSymbolKey(q.symbol);
        const catItem = catalogByTicker.get(sym);

        if (q.ok && typeof q.price === 'number' && q.price > 0) {
          successCount += 1;
          const quoteCur = (q.currency || catItem?.currency || 'EUR') as CurrencyCode;
          const fx = quoteCur === 'EUR' ? 1 : fxRates[quoteCur] || 1;
          const priceEur = Number((q.price * fx).toFixed(4));

          quotesToSave.push({
            symbolKey: sym,
            price: q.price,
            previousClose: q.previousClose ?? q.price,
            changePct: q.changePct ?? 0,
            currency: quoteCur,
            priceEur,
            fxRateToEur: fx,
            marketState: q.marketState || 'CLOSED',
            isDelayed: q.isDelayed ?? true,
            priceDate: q.priceDate || getTodayIsoDate(),
            fetchedAtIso: resp.fetchedAtIso,
            fetchedAtMs: resp.fetchedAtMs,
            provider: q.provider,
            exchangeName: q.exchangeName || catItem?.exchange || '',
            errorMessage: '',
          });

          if (catItem) {
            await updateCatalogProductFlags(userId, catItem.id, {
              dataQuality: 'OK',
              lastCheckedAtMs: resp.fetchedAtMs,
            });
          }
        } else {
          const errMsg = q.error || 'Quotazione non disponibile.';
          errors.push(`${sym}: ${errMsg}`);
          if (catItem) {
            await updateCatalogProductFlags(userId, catItem.id, {
              dataQuality: 'LIMITED',
              lastCheckedAtMs: Date.now(),
            });
          }
        }
      }

      if (quotesToSave.length > 0) {
        await saveMarketQuotesBatch(userId, quotesToSave);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Errore chiamate di mercato.';
      errors.push(msg);
    }
  }

  // Step B: Incremental Historical Closing Prices
  let historyUpdatedCount = 0;
  for (let i = 0; i < historyBatches.length; i++) {
    const hBatch = historyBatches[i];
    currentStep += 1;
    onProgress({
      running: true,
      step: currentStep,
      totalSteps,
      pct: Math.round(((currentStep - 0.5) / totalSteps) * 100),
      label: hBatch.label,
      errors: [...errors],
    });

    try {
      const histResp = await callHistoryApi(
        hBatch.symbols,
        hBatch.fromDate,
        hBatch.toDate,
        provider
      );

      for (const s of histResp.series) {
        const sym = normalizeSymbolKey(s.symbol);
        if (s.ok) {
          historyUpdatedCount += 1;
          const catItem = catalogByTicker.get(sym);
          const inferredCur: CurrencyCode =
            sym.startsWith('EUR') && sym.endsWith('=X')
              ? (sym.slice(3, 6) as CurrencyCode)
              : s.currency || catItem?.currency || 'EUR';

          await upsertMarketHistorySeries(userId, {
            symbolKey: sym,
            currency: inferredCur,
            startDate: hBatch.fromDate,
            endDate: hBatch.toDate,
            provider: s.provider,
            fetchedAtIso: histResp.fetchedAtIso,
            fetchedAtMs: histResp.fetchedAtMs,
            bars: s.bars,
          });
        } else {
          errors.push(`Storico ${sym}: ${s.error || 'serie non disponibile'}`);
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Errore recupero storici giornalieri.';
      errors.push(msg);
    }
  }

  // Step C: Low-frequency Fundamentals (24h stocks, 7d ETF/funds)
  for (let i = 0; i < fundamentalBatches.length; i++) {
    const fBatch = fundamentalBatches[i];
    currentStep += 1;
    onProgress({
      running: true,
      step: currentStep,
      totalSteps,
      pct: Math.round(((currentStep - 0.5) / totalSteps) * 100),
      label: 'Fase C: Aggiornamento fondamentali e composizione ETF/aziende...',
      errors: [...errors],
    });

    try {
      const fundResp = await callFundamentalsApi(fBatch);
      const toSave: Array<
        Omit<MarketFundamental, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
      > = [];

      for (const item of fundResp.fundamentals) {
        const sym = normalizeSymbolKey(item.symbol);
        const catItem = catalogByTicker.get(sym);
        const assetType: CatalogAssetType = catItem?.assetType || 'AZIONE';

        if (item.ok) {
          toSave.push(
            buildFundamentalPayload(
              item,
              assetType,
              catItem,
              fundResp.fetchedAtIso,
              fundResp.fetchedAtMs,
              fundamentalsBySymbol.get(sym)
            )
          );
        } else {
          errors.push(`Fondamentali ${sym}: ${item.error || 'dati non disponibili'}`);
        }
      }

      if (toSave.length > 0) {
        await upsertMarketFundamentalsBatch(userId, toSave);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Errore recupero dati fondamentali.';
      errors.push(msg);
    }
  }

  // Step D: News & Calendar Events with Gemini Search Grounding (quota-aware)
  let newsUpdatedCount = 0;
  let ranNewsSync = false;
  if (shouldSyncNews) {
    ranNewsSync = true;
    currentStep += 1;
    onProgress({
      running: true,
      step: currentStep,
      totalSteps,
      pct: Math.round(((currentStep - 0.5) / totalSteps) * 100),
      label: 'Fase D: Raccolta notizie, analisi Gemini Search e calendario eventi...',
      errors: [...errors],
    });

    try {
      const quotaDoc = await ensureGeminiQuotaDaily(userId).catch(() => null);
      const allowGemini = getRemainingGeminiCalls(quotaDoc) > 0;
      const ctx = collectNewsContext(openPositions, catalog);
      const newsResp = await callNewsSyncApi(ctx.tickers, ctx.sectors, allowGemini);
      const callsSpent =
        typeof newsResp.geminiCallsCount === 'number'
          ? newsResp.geminiCallsCount
          : newsResp.geminiUsed
            ? 1
            : 0;
      if (callsSpent > 0) {
        await recordGeminiQuotaCall(userId, 'titoli', callsSpent).catch(() => null);
      }
      if (newsResp.news.length > 0) {
        await upsertMarketNewsBatch(
          userId,
          newsResp.news.map((n) => ({
            ...n,
            fetchedAtIso: newsResp.fetchedAtIso,
            fetchedAtMs: newsResp.fetchedAtMs,
          }))
        );
        newsUpdatedCount = newsResp.news.length;
      }
      if (newsResp.events.length > 0) {
        await upsertMarketEventsBatch(
          userId,
          newsResp.events.map((ev) => ({
            ...ev,
            fetchedAtIso: newsResp.fetchedAtIso,
            fetchedAtMs: newsResp.fetchedAtMs,
          }))
        );
      }
      // Only treat as refresh error if zero news were retrieved and a warning was returned
      if (newsResp.news.length === 0 && newsResp.warning) {
        errors.push(newsResp.warning);
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Errore raccolta notizie ed eventi.';
      errors.push(msg);
    }
  }

  // Step E: Macroeconomic Context & Proxies with Gemini Search Grounding (quota-aware)
  let macroUpdated = false;
  if (shouldSyncMacro) {
    if (ranNewsSync) {
      // Space out Gemini API calls to stay comfortably within free-tier RPM burst limits
      await new Promise((resolve) => setTimeout(resolve, 1400));
    }

    currentStep += 1;
    onProgress({
      running: true,
      step: currentStep,
      totalSteps,
      pct: Math.round(((currentStep - 0.5) / totalSteps) * 100),
      label: 'Fase E: Contesto macroeconomico, banche centrali e rischio geopolitico...',
      errors: [...errors],
    });

    try {
      const quotaDoc = await ensureGeminiQuotaDaily(userId).catch(() => null);
      const allowGemini = getRemainingGeminiCalls(quotaDoc) > 0;
      const mCtx = collectMacroContextPayload(openPositions, catalog);
      const macroResp = await callMacroSyncApi(
        mCtx.tickers,
        mCtx.sectors,
        mCtx.assetTypes,
        allowGemini
      );
      const callsSpent =
        typeof macroResp.geminiCallsCount === 'number'
          ? macroResp.geminiCallsCount
          : macroResp.provider === 'GEMINI_SEARCH'
            ? 1
            : 0;
      if (callsSpent > 0) {
        await recordGeminiQuotaCall(userId, 'titoli', callsSpent).catch(() => null);
      }
      await upsertMacroContext(userId, macroResp);
      macroUpdated = true;
      // Only treat as refresh error if neither Search grounding nor market indicators succeeded
      if (
        macroResp.provider === 'MARKET_ONLY' &&
        macroResp.indicators.length === 0 &&
        macroResp.warning
      ) {
        errors.push(macroResp.warning);
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Errore aggiornamento quadro macroeconomico.';
      errors.push(msg);
    }
  }

  onProgress({
    running: true,
    step: totalSteps,
    totalSteps,
    pct: 95,
    label: 'Salvataggio cache e stato aggiornamento...',
    errors: [...errors],
  });

  const finishedMs = Date.now();
  const finishedIso = new Date(finishedMs).toISOString();
  const status =
    errors.length === 0
      ? 'OK'
      : successCount > 0 ||
          historyUpdatedCount > 0 ||
          newsUpdatedCount > 0 ||
          macroUpdated ||
          totalRequested === 0
        ? 'PARTIAL'
        : 'ERROR';
  const summaryMessage =
    errors.length === 0
      ? newsUpdatedCount > 0 || macroUpdated
        ? `Aggiornati ${successCount} titoli, cambi EUR, ${historyUpdatedCount} storici${newsUpdatedCount > 0 ? `, ${newsUpdatedCount} notizie` : ''}${macroUpdated ? ' e quadro macro' : ''}.`
        : `Aggiornati ${successCount} titoli, cambi EUR e ${historyUpdatedCount} serie storiche.`
      : `Aggiornati ${successCount}/${totalRequested} titoli (${errors.length} avvisi).`;

  await updateMarketConfigState(userId, {
    lastRefreshAtMs: finishedMs,
    lastRefreshIso: finishedIso,
    lastRefreshStatus: status,
    lastRefreshMessage: summaryMessage.slice(0, 300),
  });

  onProgress({
    running: false,
    step: totalSteps,
    totalSteps,
    pct: 100,
    label: summaryMessage,
    errors,
  });

  return { skippedRecent: false, errors };
}

export async function refreshSingleProductAnalysis(params: {
  userId: string;
  symbol: string;
  assetType: CatalogAssetType;
  catalogProduct?: CatalogProduct;
  provider: MarketProviderPreference;
}): Promise<{ warnings: string[] }> {
  const { userId, symbol, assetType, catalogProduct, provider } = params;
  const sym = normalizeSymbolKey(symbol);
  const today = getTodayIsoDate();
  const fromDate = shiftIsoDate(today, -390);
  const warnings: string[] = [];

  const [histRes, fundRes] = await Promise.allSettled([
    callHistoryApi([sym], fromDate, today, provider),
    assetType !== 'INDICE' ? callFundamentalsApi([sym]) : Promise.resolve(null),
  ]);

  if (histRes.status === 'fulfilled') {
    const s = histRes.value.series[0];
    if (s && s.ok) {
      await upsertMarketHistorySeries(userId, {
        symbolKey: sym,
        currency: s.currency || catalogProduct?.currency || 'EUR',
        startDate: fromDate,
        endDate: today,
        provider: s.provider,
        fetchedAtIso: histRes.value.fetchedAtIso,
        fetchedAtMs: histRes.value.fetchedAtMs,
        bars: s.bars,
      });
    } else {
      warnings.push(s?.error || `Storico prezzi non disponibile per ${sym}.`);
    }
  } else {
    warnings.push(
      histRes.reason instanceof Error
        ? histRes.reason.message
        : `Errore recupero storico per ${sym}.`
    );
  }

  if (fundRes.status === 'fulfilled' && fundRes.value) {
    const f = fundRes.value.fundamentals[0];
    if (f && f.ok) {
      await upsertMarketFundamentalsBatch(userId, [
        buildFundamentalPayload(
          f,
          assetType,
          catalogProduct,
          fundRes.value.fetchedAtIso,
          fundRes.value.fetchedAtMs
        ),
      ]);
    } else {
      warnings.push(f?.error || `Fondamentali non disponibili per ${sym}.`);
    }
  } else if (fundRes.status === 'rejected') {
    warnings.push(
      fundRes.reason instanceof Error
        ? fundRes.reason.message
        : `Errore recupero fondamentali per ${sym}.`
    );
  }

  return { warnings };
}

export async function refreshNewsAndEventsOnly(params: {
  userId: string;
  openPositions: OpenPosition[];
  catalog: CatalogProduct[];
}): Promise<{
  fetchedAtIso: string;
  newsCount: number;
  eventsCount: number;
  geminiUsed: boolean;
  groundingSources: Array<{ title: string; url: string }>;
  warning: string;
}> {
  const { userId, openPositions, catalog } = params;
  const quotaDoc = await ensureGeminiQuotaDaily(userId).catch(() => null);
  const allowGemini = getRemainingGeminiCalls(quotaDoc) > 0;
  const ctx = collectNewsContext(openPositions, catalog);
  const resp = await callNewsSyncApi(ctx.tickers, ctx.sectors, allowGemini);
  const callsSpent =
    typeof resp.geminiCallsCount === 'number'
      ? resp.geminiCallsCount
      : resp.geminiUsed
        ? 1
        : 0;
  if (callsSpent > 0) {
    await recordGeminiQuotaCall(userId, 'titoli', callsSpent).catch(() => null);
  }

  if (resp.news.length > 0) {
    await upsertMarketNewsBatch(
      userId,
      resp.news.map((n) => ({
        ...n,
        fetchedAtIso: resp.fetchedAtIso,
        fetchedAtMs: resp.fetchedAtMs,
      }))
    );
  }

  if (resp.events.length > 0) {
    await upsertMarketEventsBatch(
      userId,
      resp.events.map((ev) => ({
        ...ev,
        fetchedAtIso: resp.fetchedAtIso,
        fetchedAtMs: resp.fetchedAtMs,
      }))
    );
  }

  return {
    fetchedAtIso: resp.fetchedAtIso,
    newsCount: resp.news.length,
    eventsCount: resp.events.length,
    geminiUsed: resp.geminiUsed,
    groundingSources: resp.groundingSources,
    warning: resp.warning,
  };
}

export async function refreshMacroContextOnly(params: {
  userId: string;
  openPositions: OpenPosition[];
  catalog: CatalogProduct[];
}): Promise<{
  fetchedAtIso: string;
  provider: 'GEMINI_SEARCH' | 'MARKET_ONLY';
  warning: string;
}> {
  const { userId, openPositions, catalog } = params;
  const quotaDoc = await ensureGeminiQuotaDaily(userId).catch(() => null);
  const allowGemini = getRemainingGeminiCalls(quotaDoc) > 0;
  const ctx = collectMacroContextPayload(openPositions, catalog);
  const resp = await callMacroSyncApi(ctx.tickers, ctx.sectors, ctx.assetTypes, allowGemini);
  const callsSpent =
    typeof resp.geminiCallsCount === 'number'
      ? resp.geminiCallsCount
      : resp.provider === 'GEMINI_SEARCH'
        ? 1
        : 0;
  if (callsSpent > 0) {
    await recordGeminiQuotaCall(userId, 'titoli', callsSpent).catch(() => null);
  }
  await upsertMacroContext(userId, resp);

  return {
    fetchedAtIso: resp.fetchedAtIso,
    provider: resp.provider,
    warning: resp.warning,
  };
}

export async function syncHistoryForBacktestSymbols(params: {
  userId: string;
  symbols: string[];
  catalog: CatalogProduct[];
  existingHistory: MarketHistorySeries[];
  preferredProvider?: MarketProviderPreference;
}): Promise<{ fetchedSymbols: string[]; warnings: string[] }> {
  const {
    userId,
    symbols,
    catalog,
    existingHistory,
    preferredProvider = 'AUTO',
  } = params;

  const today = getTodayIsoDate();
  const fromDate = shiftIsoDate(today, -580);
  const catalogByTicker = new Map<string, CatalogProduct>();
  for (const c of catalog) {
    catalogByTicker.set(normalizeSymbolKey(c.ticker), c);
  }
  const histBySym = new Map<string, MarketHistorySeries>();
  for (const h of existingHistory) {
    histBySym.set(normalizeSymbolKey(h.symbolKey), h);
  }

  const targetSet = new Set<string>(['^GSPC', 'CSSPX.MI', 'SWDA.MI', 'EURUSD=X']);
  const currencies = new Set<CurrencyCode>(['USD']);
  for (const s of symbols) {
    const clean = normalizeSymbolKey(s);
    if (!clean) continue;
    targetSet.add(clean);
    const cat = catalogByTicker.get(clean);
    if (cat && cat.currency !== 'EUR') currencies.add(cat.currency);
  }
  if (currencies.has('GBP')) targetSet.add('EURGBP=X');
  if (currencies.has('CHF')) targetSet.add('EURCHF=X');
  if (currencies.has('DKK')) targetSet.add('EURDKK=X');

  const toFetch: string[] = [];
  for (const sym of targetSet) {
    const cached = histBySym.get(sym);
    if (
      !cached ||
      cached.bars.length < 180 ||
      cached.endDate < shiftIsoDate(today, -5) ||
      cached.startDate > shiftIsoDate(today, -450)
    ) {
      toFetch.push(sym);
    }
  }

  const fetchedSymbols: string[] = [];
  const warnings: string[] = [];

  for (const batch of chunkArray(toFetch, BATCH_SIZE)) {
    try {
      const resp = await callHistoryApi(batch, fromDate, today, preferredProvider);
      for (const s of resp.series) {
        const sym = normalizeSymbolKey(s.symbol);
        if (s.ok && s.bars.length > 0) {
          const catItem = catalogByTicker.get(sym);
          const currency: CurrencyCode = sym.startsWith('EUR')
            ? 'EUR'
            : s.currency || catItem?.currency || 'EUR';
          await upsertMarketHistorySeries(userId, {
            symbolKey: sym,
            currency,
            startDate: resp.fromDate,
            endDate: resp.toDate,
            provider: s.provider,
            fetchedAtIso: resp.fetchedAtIso,
            fetchedAtMs: resp.fetchedAtMs,
            bars: s.bars,
          });
          fetchedSymbols.push(sym);
        } else {
          warnings.push(`${sym}: ${s.error || 'storico non disponibile'}`);
        }
      }
    } catch (err) {
      warnings.push(
        err instanceof Error ? err.message : 'Errore recupero serie storiche.'
      );
    }
  }

  return { fetchedSymbols, warnings };
}

interface ApiOperatorItem {
  symbol: string;
  productName: string;
  ok: boolean;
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
  error?: string;
}

interface OperatorsApiResponse {
  fetchedAtIso: string;
  fetchedAtMs: number;
  operators: ApiOperatorItem[];
}

export async function refreshOperatorHoldings(params: {
  userId: string;
  items: Array<{ symbol: string; productName: string }>;
  includeSearchSummary?: boolean;
}): Promise<{ updatedSymbols: string[]; warnings: string[] }> {
  const { userId, items, includeSearchSummary = false } = params;
  const deduped: Array<{ symbol: string; productName: string }> = [];
  const seen = new Set<string>();
  for (const it of items) {
    const sym = normalizeSymbolKey(it.symbol);
    if (!sym || seen.has(sym)) continue;
    seen.add(sym);
    deduped.push({ symbol: sym, productName: (it.productName || sym).trim().slice(0, 140) });
  }

  if (deduped.length === 0) {
    return { updatedSymbols: [], warnings: [] };
  }

  const token = await getBearerToken();
  const updatedSymbols: string[] = [];
  const warnings: string[] = [];

  for (const batch of chunkArray(deduped, 3)) {
    try {
      const resp = await fetch('/api/market?action=operators', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          items: batch,
          includeSearchSummary: includeSearchSummary && batch.length === 1,
        }),
      });

      if (!resp.ok) {
        const errBody = (await resp.json().catch(() => ({}))) as { error?: string };
        warnings.push(errBody.error || `Errore API operatori (${resp.status}).`);
        continue;
      }

      const data = (await resp.json()) as OperatorsApiResponse;
      const toSave: Array<
        Omit<MarketOperatorSnapshot, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
      > = [];

      for (const op of data.operators) {
        if (op.error) {
          warnings.push(`${op.symbol}: ${op.error}`);
        }
        toSave.push({
          symbolKey: normalizeSymbolKey(op.symbol),
          productName: op.productName,
          coverageStatus: op.coverageStatus,
          coverageNote: op.coverageNote,
          provider: op.provider,
          institutionsPercentHeld: op.institutionsPercentHeld,
          insidersPercentHeld: op.insidersPercentHeld,
          floatPercentHeld: op.floatPercentHeld,
          institutionsCount: op.institutionsCount,
          netInsiderBuysCount: op.netInsiderBuysCount,
          netInsiderSellsCount: op.netInsiderSellsCount,
          netInsiderShares: op.netInsiderShares,
          insiderPeriod: op.insiderPeriod,
          topInstitutions: op.topInstitutions,
          recentInsiders: op.recentInsiders,
          secSearchSummary: op.secSearchSummary,
          fetchedAtIso: data.fetchedAtIso,
          fetchedAtMs: data.fetchedAtMs,
        });
        updatedSymbols.push(normalizeSymbolKey(op.symbol));
      }

      if (toSave.length > 0) {
        await upsertOperatorHoldingsBatch(userId, toSave);
      }
    } catch (err) {
      warnings.push(
        err instanceof Error ? err.message : 'Errore recupero dati istituzionali/insider.'
      );
    }
  }

  return { updatedSymbols, warnings };
}


