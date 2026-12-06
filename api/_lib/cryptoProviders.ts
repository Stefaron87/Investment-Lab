import { createHash } from 'node:crypto';
import { GoogleGenAI, Type } from '@google/genai';

export type CryptoDataProviderPref = 'AUTO' | 'COINGECKO' | 'KRAKEN' | 'COINBASE';
export type CryptoProviderHealthStatus =
  | 'OK'
  | 'RATE_LIMIT'
  | 'GEO_BLOCKED'
  | 'TIMEOUT'
  | 'ERROR'
  | 'SKIPPED';

export interface CryptoProviderStatusRecord {
  provider: string;
  status: CryptoProviderHealthStatus;
  detail: string;
}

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

export interface CryptoRssSourceConfigInput {
  id: string;
  name: string;
  url: string;
  kind: CryptoRssSourceKind;
  defaultReliability: CryptoNewsReliability;
  enabled: boolean;
  custom?: boolean;
}

export interface CryptoRssSourceStatusOutput {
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

export type CryptoImpactLevel = 'ALTO' | 'MEDIO' | 'BASSO';
export type CryptoSentiment = 'POSITIVO' | 'NEUTRALE' | 'NEGATIVO';
export type CryptoCycleRegime =
  | 'CAPITOLAZIONE'
  | 'ACCUMULO'
  | 'TREND_RIALZISTA'
  | 'EUFORIA_RISCHIO'
  | 'LATERALE';

export interface CryptoQuoteRequestItem {
  symbol: string;
  baseCode: string;
  coingeckoId?: string;
}

export interface NormalizedCryptoQuoteItem {
  symbolKey: string;
  baseCode: string;
  ok: boolean;
  priceEur: number;
  priceUsd: number;
  change24hPct: number;
  change7dPct: number;
  change30dPct: number | null;
  change1yPct: number | null;
  marketCapEur: number;
  volume24hEur: number;
  athEur: number;
  athChangePct: number;
  circulatingSupply: number | null;
  maxSupply: number | null;
  provider: string;
  fetchedAtIso: string;
  fetchedAtMs: number;
  error?: string;
}

export interface CryptoHistoricalBar {
  date: string;
  close: number;
}

export interface NormalizedCryptoHistorySeries {
  symbolKey: string;
  ok: boolean;
  currency: 'EUR';
  provider: string;
  bars: CryptoHistoricalBar[];
  error?: string;
}

export interface NormalizedCryptoPulse {
  fearGreedValue: number;
  fearGreedLabel: string;
  btcDominancePct: number;
  ethDominancePct: number;
  totalMarketCapEur: number;
  marketCapChange24hPct: number;
  corrSp50030d: number | null;
  corrNasdaq30d: number | null;
  btcHashRateEhS: number | null;
  btcActiveAddresses24h: number | null;
  exchangeFlowsStatus: string;
  providerStatuses: CryptoProviderStatusRecord[];
  cycleRegime: CryptoCycleRegime;
  summary: string;
  drivers: string[];
  provider: string;
  updatedAtIso: string;
  updatedAtMs: number;
}

export interface NormalizedCryptoNewsItem {
  contentHash: string;
  title: string;
  summary: string;
  interpretation: string;
  portfolioImpactNote: string;
  category: CryptoNewsCategory;
  topicTag: CryptoNewsTopic;
  impactLevel: CryptoImpactLevel;
  sentiment: CryptoSentiment;
  horizon: CryptoNewsHorizon;
  sourceReliability: CryptoNewsReliability;
  newsType: CryptoNewsType;
  isUnconfirmed: boolean;
  publishedDate: string;
  publishedAtMs: number;
  sourceName: string;
  sourceUrl: string;
  relatedAssets: string[];
  provider: 'GEMINI_LITE' | 'GEMINI_SEARCH' | 'RSS';
}

export interface CryptoSearchCandidate {
  symbol: string;
  baseCode: string;
  coingeckoId: string;
  name: string;
  marketCapRank: number | null;
  provider: string;
}

const KNOWN_COINGECKO_IDS: Record<string, string> = {
  BTC: 'bitcoin',
  ETH: 'ethereum',
  SOL: 'solana',
  BNB: 'binancecoin',
  XRP: 'ripple',
  ADA: 'cardano',
  AVAX: 'avalanche-2',
  LINK: 'chainlink',
  DOT: 'polkadot',
  LTC: 'litecoin',
  TON: 'the-open-network',
  POL: 'polygon-ecosystem-token',
  MATIC: 'matic-network',
  USDC: 'usd-coin',
  USDT: 'tether',
  EURC: 'euro-coin',
  DAI: 'dai',
  USDE: 'ethena-usde',
  PYUSD: 'paypal-usd',
  FDUSD: 'first-digital-usd',
  SUI: 'sui',
  ARB: 'arbitrum',
  OP: 'optimism',
  STRK: 'starknet',
  ZK: 'zksync',
  ZRO: 'layerzero',
  NEAR: 'near',
  AAVE: 'aave',
  UNI: 'uniswap',
  MKR: 'maker',
  LDO: 'lido-dao',
  ENA: 'ethena',
  ONDO: 'ondo-finance',
  RUNE: 'thorchain',
  EIGEN: 'eigenlayer',
  ETHFI: 'ether-fi',
  ENS: 'ethereum-name-service',
  CRV: 'curve-dao-token',
  COMP: 'compound-governance-token',
  SNX: 'havven',
  DYDX: 'dydx-chain',
  GMX: 'gmx',
  '1INCH': '1inch',
  SUSHI: 'sushi',
  CVX: 'convex-finance',
  CAKE: 'pancakeswap-token',
  JUP: 'jupiter-exchange-solana',
  RAY: 'raydium',
  ORCA: 'orca',
  AERO: 'aerodrome-finance',
  W: 'wormhole',
  PENDLE: 'pendle',
  PYTH: 'pyth-network',
  DOGE: 'dogecoin',
  SHIB: 'shiba-inu',
  PEPE: 'pepe',
  WIF: 'dogwifcoin',
  BONK: 'bonk',
  FLOKI: 'floki',
  PENGU: 'pudgy-penguins',
  SPX: 'spx6900',
  TAO: 'bittensor',
  RENDER: 'render-token',
  RNDR: 'render-token',
  FET: 'fetch-ai',
  WLD: 'worldcoin-wld',
  INJ: 'injective-protocol',
  BCH: 'bitcoin-cash',
  ATOM: 'cosmos',
  TIA: 'celestia',
  APT: 'aptos',
  SEI: 'sei-network',
  HBAR: 'hedera-hashgraph',
  HYPE: 'hyperliquid',
  ALGO: 'algorand',
  TRX: 'tron',
  XLM: 'stellar',
  FIL: 'filecoin',
  GRT: 'the-graph',
  STX: 'blockstack',
  ICP: 'internet-computer',
  VET: 'vechain',
  EGLD: 'elrond-erd-2',
  KAS: 'kaspa',
  XMR: 'monero',
  ETC: 'ethereum-classic',
  ZEC: 'zcash',
  DASH: 'dash',
  XDC: 'xdce-crowd-sale',
  BSV: 'bitcoin-cash-sv',
  IMX: 'immutable-x',
  AKT: 'akash-network',
  AR: 'arweave',
  HNT: 'helium',
  IOTX: 'iotex',
  THETA: 'theta-token',
  QNT: 'quant-network',
  GLM: 'golem',
  ANKR: 'ankr',
  XTZ: 'tezos',
  FLOW: 'flow',
  IOTA: 'iota',
  KAVA: 'kava',
  CORE: 'coredaoorg',
  CFX: 'conflux-token',
  CKB: 'nervos-network',
  ROSE: 'oasis-network',
  MINA: 'mina-protocol',
  MOVE: 'movement',
  AXS: 'axie-infinity',
  SAND: 'the-sandbox',
  MANA: 'decentraland',
  GALA: 'gala',
  APE: 'apecoin',
  BEAM: 'beam-2',
  CHZ: 'chiliz',
  CRO: 'crypto-com-chain',
  OKB: 'okb',
  BGB: 'bitget-token',
};

const KNOWN_YAHOO_CRYPTO_TICKERS: Record<string, Array<{ ticker: string; isEur: boolean }>> = {
  BTC: [
    { ticker: 'BTC-EUR', isEur: true },
    { ticker: 'BTC-USD', isEur: false },
  ],
  ETH: [
    { ticker: 'ETH-EUR', isEur: true },
    { ticker: 'ETH-USD', isEur: false },
  ],
  SOL: [
    { ticker: 'SOL-EUR', isEur: true },
    { ticker: 'SOL-USD', isEur: false },
  ],
  BNB: [
    { ticker: 'BNB-EUR', isEur: true },
    { ticker: 'BNB-USD', isEur: false },
  ],
  XRP: [
    { ticker: 'XRP-EUR', isEur: true },
    { ticker: 'XRP-USD', isEur: false },
  ],
  ADA: [
    { ticker: 'ADA-EUR', isEur: true },
    { ticker: 'ADA-USD', isEur: false },
  ],
  AVAX: [
    { ticker: 'AVAX-EUR', isEur: true },
    { ticker: 'AVAX-USD', isEur: false },
  ],
  LINK: [
    { ticker: 'LINK-EUR', isEur: true },
    { ticker: 'LINK-USD', isEur: false },
  ],
  DOT: [
    { ticker: 'DOT-EUR', isEur: true },
    { ticker: 'DOT-USD', isEur: false },
  ],
  LTC: [
    { ticker: 'LTC-EUR', isEur: true },
    { ticker: 'LTC-USD', isEur: false },
  ],
  TON: [
    { ticker: 'TON11419-EUR', isEur: true },
    { ticker: 'TON11419-USD', isEur: false },
    { ticker: 'TON-USD', isEur: false },
  ],
  POL: [
    { ticker: 'POL28321-EUR', isEur: true },
    { ticker: 'POL28321-USD', isEur: false },
    { ticker: 'POL-EUR', isEur: true },
    { ticker: 'POL-USD', isEur: false },
    { ticker: 'MATIC-EUR', isEur: true },
    { ticker: 'MATIC-USD', isEur: false },
  ],
  USDC: [
    { ticker: 'USDC-EUR', isEur: true },
    { ticker: 'USDC-USD', isEur: false },
  ],
  USDT: [
    { ticker: 'USDT-EUR', isEur: true },
    { ticker: 'USDT-USD', isEur: false },
  ],
};

const KRAKEN_BASE_ALIASES: Record<string, string[]> = {
  BTC: ['XBT', 'XXBT'],
  ETH: ['ETH', 'XETH'],
  LTC: ['LTC', 'XLTC'],
  XRP: ['XRP', 'XXRP'],
  XLM: ['XLM', 'XXLM'],
  DOGE: ['XDG', 'XXDG', 'DOGE'],
};

const VALID_NEWS_CATEGORIES = new Set<CryptoNewsCategory>([
  'BITCOIN_ETF',
  'DEFI_L2',
  'REGOLAMENTAZIONE',
  'MACRO_LIQUIDITA',
  'SICUREZZA',
  'MERCATO',
]);
const VALID_IMPACT = new Set<CryptoImpactLevel>(['ALTO', 'MEDIO', 'BASSO']);
const VALID_SENTIMENT = new Set<CryptoSentiment>(['POSITIVO', 'NEUTRALE', 'NEGATIVO']);

class HttpStatusError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'HttpStatusError';
    this.status = status;
  }
}

function classifyProviderError(err: unknown): {
  status: CryptoProviderHealthStatus;
  detail: string;
} {
  if (err instanceof HttpStatusError) {
    if (err.status === 403 || err.status === 451) {
      return {
        status: 'GEO_BLOCKED',
        detail: `Bloccata da IP/regione server (HTTP ${err.status})`,
      };
    }
    if (err.status === 429) {
      return {
        status: 'RATE_LIMIT',
        detail: 'Limite richieste piano gratuito (HTTP 429)',
      };
    }
    return { status: 'ERROR', detail: `Errore HTTP ${err.status}` };
  }
  if (err instanceof Error && err.name === 'AbortError') {
    return { status: 'TIMEOUT', detail: 'Timeout connessione fonte dati' };
  }
  const msg = err instanceof Error ? err.message : String(err || 'Errore sconosciuto');
  if (/403|451/i.test(msg)) {
    return { status: 'GEO_BLOCKED', detail: 'Richiesta bloccata da area geografica/WAF' };
  }
  if (/429|rate limit/i.test(msg)) {
    return { status: 'RATE_LIMIT', detail: 'Limite richieste piano gratuito raggiunto' };
  }
  return { status: 'ERROR', detail: msg.slice(0, 120) };
}

function normalizeBaseCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/-(EUR|USD|USDT|USDC)$/i, '')
    .slice(0, 16);
}

function normalizeSymbolKey(raw: string): string {
  return raw.trim().toUpperCase().slice(0, 24);
}

function sanitizeHttpUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500 || /\s/.test(trimmed)) return '';
  try {
    const u = new URL(trimmed);
    if (u.protocol === 'http:' || u.protocol === 'https:') {
      return u.toString().slice(0, 500);
    }
    return '';
  } catch {
    return '';
  }
}

function stripCdataAndHtml(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 9500): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; InvestmentLabCrypto/2.0)',
        Accept: 'application/json, text/plain, */*',
      },
    });
    if (!res.ok) {
      throw new HttpStatusError(res.status, `HTTP ${res.status}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchTextWithTimeout(url: string, timeoutMs = 9000): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; InvestmentLabCrypto/2.0)',
        Accept: 'application/rss+xml, application/xml, text/xml, */*',
      },
    });
    if (!res.ok) {
      throw new HttpStatusError(res.status, `HTTP ${res.status}`);
    }
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

let cachedFxRate: { rate: number; fetchedAtMs: number } | null = null;

async function fetchEurUsdRate(): Promise<number> {
  const now = Date.now();
  if (cachedFxRate && now - cachedFxRate.fetchedAtMs < 5 * 60 * 1000) {
    return cachedFxRate.rate;
  }

  try {
    const data = await fetchJsonWithTimeout<{
      chart?: { result?: Array<{ meta?: { regularMarketPrice?: number } }> };
    }>('https://query1.finance.yahoo.com/v8/finance/chart/EURUSD=X?range=5d&interval=1d', 6000);
    const usdPerEur = data?.chart?.result?.[0]?.meta?.regularMarketPrice;
    if (typeof usdPerEur === 'number' && usdPerEur > 0.2) {
      const rate = 1 / usdPerEur;
      cachedFxRate = { rate, fetchedAtMs: now };
      return rate;
    }
  } catch {
    // fallback below
  }

  try {
    const cb = await fetchJsonWithTimeout<{ data?: { rates?: { EUR?: string } } }>(
      'https://api.coinbase.com/v2/exchange-rates?currency=USD',
      6000
    );
    const eur = cb?.data?.rates?.EUR ? parseFloat(cb.data.rates.EUR) : NaN;
    if (Number.isFinite(eur) && eur > 0.2 && eur < 5) {
      cachedFxRate = { rate: eur, fetchedAtMs: now };
      return eur;
    }
  } catch {
    // fallback below
  }

  try {
    const cg = await fetchJsonWithTimeout<{ tether?: { eur?: number } }>(
      'https://api.coingecko.com/api/v3/simple/price?ids=tether&vs_currencies=eur',
      6000
    );
    if (typeof cg?.tether?.eur === 'number' && cg.tether.eur > 0) {
      cachedFxRate = { rate: cg.tether.eur, fetchedAtMs: now };
      return cg.tether.eur;
    }
  } catch {
    // ignore
  }
  return cachedFxRate?.rate || 0.925;
}

function getProviderChain(pref: CryptoDataProviderPref = 'AUTO'): Array<'COINGECKO' | 'KRAKEN' | 'COINBASE' | 'YAHOO'> {
  if (pref === 'KRAKEN') return ['KRAKEN', 'COINGECKO', 'COINBASE', 'YAHOO'];
  if (pref === 'COINBASE') return ['COINBASE', 'COINGECKO', 'KRAKEN', 'YAHOO'];
  return ['COINGECKO', 'KRAKEN', 'COINBASE', 'YAHOO'];
}

function addOneUtcDay(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + 1));
  return dt.toISOString().slice(0, 10);
}

export function fillCalendarGaps247(
  rawBars: CryptoHistoricalBar[],
  boundedDays: number
): CryptoHistoricalBar[] {
  if (rawBars.length === 0) return [];
  const byDate = new Map<string, number>();
  for (const b of rawBars) {
    if (b.date && Number.isFinite(b.close) && b.close > 0) {
      byDate.set(b.date, Number(b.close.toFixed(6)));
    }
  }
  const sortedDates = Array.from(byDate.keys()).sort();
  if (sortedDates.length === 0) return [];

  const firstDate = sortedDates[0];
  const todayIso = new Date().toISOString().slice(0, 10);
  const lastTarget = sortedDates[sortedDates.length - 1] > todayIso ? sortedDates[sortedDates.length - 1] : todayIso;

  const filled: CryptoHistoricalBar[] = [];
  let cursor = firstDate;
  let lastClose = byDate.get(firstDate)!;
  let guard = 0;

  while (cursor <= lastTarget && guard < 420) {
    const exact = byDate.get(cursor);
    if (exact && exact > 0) {
      lastClose = exact;
    }
    filled.push({ date: cursor, close: lastClose });
    cursor = addOneUtcDay(cursor);
    guard += 1;
  }

  return filled.slice(-boundedDays);
}

// ---------- KRAKEN HELPERS (WITH CACHED ASSET PAIRS) ----------

interface KrakenPairMeta {
  pairKey: string;
  altname: string;
  base: string;
  quote: string;
  wsname?: string;
}

let cachedKrakenPairs: {
  byBaseEur: Map<string, KrakenPairMeta>;
  byBaseUsd: Map<string, KrakenPairMeta>;
  fetchedAtMs: number;
} | null = null;

function cleanKrakenBase(rawBase: string, wsname?: string): string {
  if (wsname && wsname.includes('/')) {
    return wsname.split('/')[0].toUpperCase();
  }
  const upper = rawBase.toUpperCase();
  if (upper === 'XXBT' || upper === 'XBT') return 'BTC';
  if (upper === 'XETH') return 'ETH';
  if (upper === 'XLTC') return 'LTC';
  if (upper === 'XXRP') return 'XRP';
  if (upper === 'XXLM') return 'XLM';
  if (upper === 'XXDG' || upper === 'XDG') return 'DOGE';
  if (upper.startsWith('X') && upper.length === 4) return upper.slice(1);
  if (upper.startsWith('Z') && upper.length === 4) return upper.slice(1);
  return upper;
}

async function getKrakenPairIndex(): Promise<{
  byBaseEur: Map<string, KrakenPairMeta>;
  byBaseUsd: Map<string, KrakenPairMeta>;
}> {
  const now = Date.now();
  if (cachedKrakenPairs && now - cachedKrakenPairs.fetchedAtMs < 60 * 60 * 1000) {
    return cachedKrakenPairs;
  }
  const data = await fetchJsonWithTimeout<{
    error?: string[];
    result?: Record<
      string,
      { altname?: string; base?: string; quote?: string; wsname?: string }
    >;
  }>('https://api.kraken.com/0/public/AssetPairs', 8000);

  if (data.error && data.error.length > 0 && !data.result) {
    throw new Error(data.error.join('; '));
  }

  const byBaseEur = new Map<string, KrakenPairMeta>();
  const byBaseUsd = new Map<string, KrakenPairMeta>();

  for (const [pairKey, info] of Object.entries(data.result || {})) {
    if (!info || pairKey.includes('.d')) continue;
    const altname = info.altname || pairKey;
    const ws = info.wsname || '';
    const quoteNorm = ws.includes('/')
      ? ws.split('/')[1].toUpperCase()
      : (info.quote || '').replace(/^Z/, '').toUpperCase();
    const baseNorm = cleanKrakenBase(info.base || '', ws);

    const meta: KrakenPairMeta = {
      pairKey,
      altname,
      base: baseNorm,
      quote: quoteNorm,
      wsname: ws,
    };

    if (quoteNorm === 'EUR' && !byBaseEur.has(baseNorm)) {
      byBaseEur.set(baseNorm, meta);
    } else if (quoteNorm === 'USD' && !byBaseUsd.has(baseNorm)) {
      byBaseUsd.set(baseNorm, meta);
    }
  }

  cachedKrakenPairs = { byBaseEur, byBaseUsd, fetchedAtMs: now };
  return cachedKrakenPairs;
}

function findKrakenMeta(
  baseCode: string,
  index: { byBaseEur: Map<string, KrakenPairMeta>; byBaseUsd: Map<string, KrakenPairMeta> }
): { meta: KrakenPairMeta; isEur: boolean } | null {
  const eurDirect = index.byBaseEur.get(baseCode);
  if (eurDirect) return { meta: eurDirect, isEur: true };
  for (const alias of KRAKEN_BASE_ALIASES[baseCode] || []) {
    const m = index.byBaseEur.get(alias);
    if (m) return { meta: m, isEur: true };
  }
  const usdDirect = index.byBaseUsd.get(baseCode);
  if (usdDirect) return { meta: usdDirect, isEur: false };
  for (const alias of KRAKEN_BASE_ALIASES[baseCode] || []) {
    const m = index.byBaseUsd.get(alias);
    if (m) return { meta: m, isEur: false };
  }
  return null;
}

interface KrakenTickerEntry {
  c?: [string, string];
  v?: [string, string];
  o?: string;
}

async function fetchKrakenBatchQuotes(
  items: CryptoQuoteRequestItem[],
  usdToEur: number
): Promise<{
  results: Map<
    string,
    {
      priceEur: number;
      priceUsd: number;
      change24hPct: number;
      volume24hEur: number;
    }
  >;
  status: CryptoProviderStatusRecord;
}> {
  const out = new Map<
    string,
    { priceEur: number; priceUsd: number; change24hPct: number; volume24hEur: number }
  >();
  if (items.length === 0) {
    return {
      results: out,
      status: { provider: 'Kraken', status: 'SKIPPED', detail: 'Non necessaria (nessun asset)' },
    };
  }

  try {
    const index = await getKrakenPairIndex();
    const targets: Array<{ symbolKey: string; meta: KrakenPairMeta; isEur: boolean }> = [];
    const pairTokens: string[] = [];

    for (const item of items) {
      const symbolKey = normalizeSymbolKey(item.symbol);
      const baseCode = normalizeBaseCode(item.baseCode || symbolKey);
      const found = findKrakenMeta(baseCode, index);
      if (found) {
        targets.push({ symbolKey, ...found });
        if (!pairTokens.includes(found.meta.pairKey)) {
          pairTokens.push(found.meta.pairKey);
        }
      }
    }

    if (pairTokens.length === 0) {
      return {
        results: out,
        status: { provider: 'Kraken', status: 'OK', detail: 'Nessuna coppia compatibile da interrogare' },
      };
    }

    const url = `https://api.kraken.com/0/public/Ticker?pair=${encodeURIComponent(pairTokens.join(','))}`;
    const tickerRes = await fetchJsonWithTimeout<{
      error?: string[];
      result?: Record<string, KrakenTickerEntry>;
    }>(url, 8500);

    if (tickerRes.error && tickerRes.error.length > 0 && !tickerRes.result) {
      return {
        results: out,
        status: { provider: 'Kraken', status: 'ERROR', detail: tickerRes.error.join('; ').slice(0, 140) },
      };
    }

    const resultMap = tickerRes.result || {};
    for (const t of targets) {
      const entry = resultMap[t.meta.pairKey] || resultMap[t.meta.altname];
      if (!entry?.c?.[0]) continue;
      const last = parseFloat(entry.c[0]);
      if (!Number.isFinite(last) || last <= 0) continue;

      const open = entry.o ? parseFloat(entry.o) : NaN;
      const change24hPct =
        Number.isFinite(open) && open > 0 ? ((last - open) / open) * 100 : 0;
      const volBase24h = entry.v?.[1] ? parseFloat(entry.v[1]) : 0;

      const priceEur = t.isEur ? last : last * usdToEur;
      const priceUsd = t.isEur ? last / Math.max(0.1, usdToEur) : last;
      const volume24hEur = Number.isFinite(volBase24h) && volBase24h > 0 ? volBase24h * priceEur : 0;

      out.set(t.symbolKey, {
        priceEur,
        priceUsd,
        change24hPct: Number(change24hPct.toFixed(2)),
        volume24hEur: Number(volume24hEur.toFixed(0)),
      });
    }

    return {
      results: out,
      status: {
        provider: 'Kraken',
        status: 'OK',
        detail: `${out.size}/${items.length} coppie risolte (${targets.some((t) => t.isEur) ? 'EUR/USD' : 'USD'})`,
      },
    };
  } catch (err) {
    const classified = classifyProviderError(err);
    return {
      results: out,
      status: { provider: 'Kraken', ...classified },
    };
  }
}

async function fetchKrakenHistory(
  baseCode: string,
  usdToEur: number,
  boundedDays: number
): Promise<CryptoHistoricalBar[] | null> {
  try {
    const index = await getKrakenPairIndex();
    const found = findKrakenMeta(baseCode, index);
    if (!found) return null;

    const sinceSec = Math.floor(Date.now() / 1000) - (boundedDays + 5) * 86400;
    const url = `https://api.kraken.com/0/public/OHLC?pair=${encodeURIComponent(found.meta.pairKey)}&interval=1440&since=${sinceSec}`;
    const res = await fetchJsonWithTimeout<{
      error?: string[];
      result?: Record<string, unknown>;
    }>(url, 8500);

    const rows =
      (res.result?.[found.meta.pairKey] as Array<Array<string | number>> | undefined) ||
      (res.result?.[found.meta.altname] as Array<Array<string | number>> | undefined);
    if (!Array.isArray(rows) || rows.length === 0) return null;

    const mult = found.isEur ? 1 : usdToEur;
    const rawBars: CryptoHistoricalBar[] = [];
    for (const r of rows) {
      if (!Array.isArray(r) || r.length < 5) continue;
      const ts = Number(r[0]);
      const close = parseFloat(String(r[4]));
      if (Number.isFinite(ts) && Number.isFinite(close) && close > 0) {
        rawBars.push({
          date: new Date(ts * 1000).toISOString().slice(0, 10),
          close: close * mult,
        });
      }
    }
    const filled = fillCalendarGaps247(rawBars, boundedDays);
    return filled.length >= 10 ? filled : null;
  } catch {
    return null;
  }
}

// ---------- COINBASE EXCHANGE PUBLIC HELPERS ----------

async function fetchCoinbaseSingleQuote(
  baseCode: string,
  usdToEur: number
): Promise<{
  priceEur: number;
  priceUsd: number;
  change24hPct: number;
  volume24hEur: number;
} | null> {
  const candidates: Array<{ productId: string; isEur: boolean }> = [
    { productId: `${baseCode}-EUR`, isEur: true },
    { productId: `${baseCode}-USD`, isEur: false },
  ];

  for (const cand of candidates) {
    try {
      const stats = await fetchJsonWithTimeout<{
        open?: string;
        high?: string;
        low?: string;
        volume?: string;
        last?: string;
      }>(`https://api.exchange.coinbase.com/products/${encodeURIComponent(cand.productId)}/stats`, 6500);

      const last = stats?.last ? parseFloat(stats.last) : NaN;
      if (!Number.isFinite(last) || last <= 0) continue;

      const open = stats?.open ? parseFloat(stats.open) : NaN;
      const change24hPct = Number.isFinite(open) && open > 0 ? ((last - open) / open) * 100 : 0;
      const volBase = stats?.volume ? parseFloat(stats.volume) : 0;

      const priceEur = cand.isEur ? last : last * usdToEur;
      const priceUsd = cand.isEur ? last / Math.max(0.1, usdToEur) : last;
      const volume24hEur = Number.isFinite(volBase) && volBase > 0 ? volBase * priceEur : 0;

      return {
        priceEur,
        priceUsd,
        change24hPct: Number(change24hPct.toFixed(2)),
        volume24hEur: Number(volume24hEur.toFixed(0)),
      };
    } catch (err) {
      if (err instanceof HttpStatusError && (err.status === 403 || err.status === 429 || err.status === 451)) {
        throw err;
      }
    }
  }
  return null;
}

async function fetchCoinbaseBatchQuotes(
  items: CryptoQuoteRequestItem[],
  usdToEur: number
): Promise<{
  results: Map<
    string,
    { priceEur: number; priceUsd: number; change24hPct: number; volume24hEur: number }
  >;
  status: CryptoProviderStatusRecord;
}> {
  const out = new Map<
    string,
    { priceEur: number; priceUsd: number; change24hPct: number; volume24hEur: number }
  >();
  if (items.length === 0) {
    return {
      results: out,
      status: { provider: 'Coinbase', status: 'SKIPPED', detail: 'Non necessaria (nessun asset)' },
    };
  }

  let fatalErr: unknown = null;
  const concurrency = 4;

  for (let i = 0; i < items.length; i += concurrency) {
    if (fatalErr) break;
    const slice = items.slice(i, i + concurrency);
    await Promise.all(
      slice.map(async (item) => {
        if (fatalErr) return;
        const symbolKey = normalizeSymbolKey(item.symbol);
        const baseCode = normalizeBaseCode(item.baseCode || symbolKey);
        try {
          const res = await fetchCoinbaseSingleQuote(baseCode, usdToEur);
          if (res) out.set(symbolKey, res);
        } catch (err) {
          fatalErr = err;
        }
      })
    );
  }

  if (fatalErr && out.size === 0) {
    const classified = classifyProviderError(fatalErr);
    return { results: out, status: { provider: 'Coinbase', ...classified } };
  }

  return {
    results: out,
    status: {
      provider: 'Coinbase',
      status: fatalErr ? 'RATE_LIMIT' : 'OK',
      detail: `${out.size}/${items.length} prodotti risolti su Coinbase Exchange`,
    },
  };
}

async function fetchCoinbaseHistory(
  baseCode: string,
  usdToEur: number,
  boundedDays: number
): Promise<CryptoHistoricalBar[] | null> {
  const candidates: Array<{ productId: string; isEur: boolean }> = [
    { productId: `${baseCode}-EUR`, isEur: true },
    { productId: `${baseCode}-USD`, isEur: false },
  ];

  const nowMs = Date.now();
  const windows: Array<{ startIso: string; endIso: string }> = [];
  if (boundedDays > 280) {
    const midMs = nowMs - 185 * 86400_000;
    const startMs = nowMs - boundedDays * 86400_000;
    windows.push(
      { startIso: new Date(startMs).toISOString(), endIso: new Date(midMs).toISOString() },
      { startIso: new Date(midMs).toISOString(), endIso: new Date(nowMs).toISOString() }
    );
  } else {
    windows.push({
      startIso: new Date(nowMs - boundedDays * 86400_000).toISOString(),
      endIso: new Date(nowMs).toISOString(),
    });
  }

  for (const cand of candidates) {
    try {
      const mult = cand.isEur ? 1 : usdToEur;
      const rawBars: CryptoHistoricalBar[] = [];
      for (const w of windows) {
        const url = `https://api.exchange.coinbase.com/products/${encodeURIComponent(cand.productId)}/candles?granularity=86400&start=${encodeURIComponent(w.startIso)}&end=${encodeURIComponent(w.endIso)}`;
        const rows = await fetchJsonWithTimeout<Array<[number, number, number, number, number, number]>>(url, 8000);
        if (Array.isArray(rows)) {
          for (const r of rows) {
            if (Array.isArray(r) && r.length >= 5 && r[4] > 0) {
              rawBars.push({
                date: new Date(r[0] * 1000).toISOString().slice(0, 10),
                close: r[4] * mult,
              });
            }
          }
        }
      }
      if (rawBars.length >= 15) {
        return fillCalendarGaps247(rawBars, boundedDays);
      }
    } catch {
      // try USD pair
    }
  }
  return null;
}

// ---------- YAHOO FINANCE HELPERS ----------

interface YahooChartMeta {
  regularMarketPrice?: number;
  chartPreviousClose?: number;
  previousClose?: number;
  fiftyTwoWeekHigh?: number;
  regularMarketVolume?: number;
}

interface YahooChartResponse {
  chart?: {
    result?: Array<{
      meta?: YahooChartMeta;
      timestamp?: number[];
      indicators?: {
        quote?: Array<{ close?: Array<number | null> }>;
      };
    }>;
  };
}

function pctChangeFromBars(bars: CryptoHistoricalBar[], currentPrice: number, daysBack: number): number | null {
  if (bars.length <= daysBack) return null;
  const ref = bars[bars.length - 1 - daysBack]?.close;
  if (!ref || ref <= 0) return null;
  return Number((((currentPrice - ref) / ref) * 100).toFixed(2));
}

async function fetchYahooSingleCrypto(
  symbolKey: string,
  baseCode: string,
  usdToEur: number
): Promise<{
  priceEur: number;
  priceUsd: number;
  change24hPct: number;
  change7dPct: number;
  change30dPct: number | null;
  change1yPct: number | null;
  athEur: number;
  athChangePct: number;
  volume24hEur: number;
  bars: CryptoHistoricalBar[];
} | null> {
  const mapped = KNOWN_YAHOO_CRYPTO_TICKERS[baseCode];
  const candidates: Array<{ ticker: string; isEur: boolean }> = mapped
    ? mapped
    : [
        { ticker: `${baseCode}-EUR`, isEur: true },
        { ticker: `${baseCode}-USD`, isEur: false },
      ];

  for (const cand of candidates) {
    try {
      const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(cand.ticker)}?range=1y&interval=1d`;
      const data = await fetchJsonWithTimeout<YahooChartResponse>(url, 8000);
      const res = data?.chart?.result?.[0];
      if (!res?.meta) continue;
      const rawPrice = res.meta.regularMarketPrice;
      if (typeof rawPrice !== 'number' || !Number.isFinite(rawPrice) || rawPrice <= 0) {
        continue;
      }

      const multToEur = cand.isEur ? 1 : usdToEur;
      const multToUsd = cand.isEur ? 1 / Math.max(0.1, usdToEur) : 1;

      const priceEur = rawPrice * multToEur;
      const priceUsd = rawPrice * multToUsd;

      const timestamps = res.timestamp || [];
      const closes = res.indicators?.quote?.[0]?.close || [];
      const rawBars: CryptoHistoricalBar[] = [];

      for (let i = 0; i < timestamps.length; i++) {
        const ts = timestamps[i];
        const cl = closes[i];
        if (typeof ts === 'number' && typeof cl === 'number' && Number.isFinite(cl) && cl > 0) {
          rawBars.push({
            date: new Date(ts * 1000).toISOString().slice(0, 10),
            close: Number((cl * multToEur).toFixed(6)),
          });
        }
      }

      const todayIso = new Date().toISOString().slice(0, 10);
      rawBars.push({ date: todayIso, close: Number(priceEur.toFixed(6)) });

      const bars = fillCalendarGaps247(rawBars, 365);

      const prevClose = res.meta.chartPreviousClose || res.meta.previousClose;
      let change24hPct = 0;
      if (typeof prevClose === 'number' && prevClose > 0) {
        change24hPct = ((rawPrice - prevClose) / prevClose) * 100;
      } else if (bars.length >= 2) {
        const prevBar = bars[bars.length - 2].close;
        if (prevBar > 0) change24hPct = ((priceEur - prevBar) / prevBar) * 100;
      }

      const change7dPct = pctChangeFromBars(bars, priceEur, 7) ?? 0;
      const change30dPct = pctChangeFromBars(bars, priceEur, 30);
      const change1yPct = pctChangeFromBars(bars, priceEur, Math.min(364, bars.length - 1));

      const high52wRaw = res.meta.fiftyTwoWeekHigh || 0;
      const highBars = bars.reduce((m, b) => (b.close > m ? b.close : m), 0);
      const athEur = Math.max(priceEur, high52wRaw * multToEur, highBars);
      const athChangePct = athEur > 0 ? ((priceEur - athEur) / athEur) * 100 : 0;

      const volRaw = res.meta.regularMarketVolume || 0;
      const volume24hEur = volRaw > 0 ? volRaw * multToEur : 0;

      return {
        priceEur,
        priceUsd,
        change24hPct,
        change7dPct,
        change30dPct,
        change1yPct,
        athEur,
        athChangePct,
        volume24hEur,
        bars,
      };
    } catch {
      // try next candidate
    }
  }
  return null;
}

// ---------- COINGECKO BATCH QUOTES ----------

interface CoinGeckoMarketCoin {
  id: string;
  symbol: string;
  name: string;
  current_price: number;
  market_cap: number;
  total_volume: number;
  price_change_percentage_24h?: number | null;
  price_change_percentage_7d_in_currency?: number | null;
  price_change_percentage_30d_in_currency?: number | null;
  price_change_percentage_1y_in_currency?: number | null;
  ath?: number | null;
  ath_change_percentage?: number | null;
  circulating_supply?: number | null;
  max_supply?: number | null;
}

async function fetchCoinGeckoBatch(
  items: CryptoQuoteRequestItem[],
  eurPerUsd: number
): Promise<{
  results: Map<string, NormalizedCryptoQuoteItem>;
  status: CryptoProviderStatusRecord;
}> {
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const results = new Map<string, NormalizedCryptoQuoteItem>();

  const resolvedIds = new Map<string, string>();
  for (const item of items) {
    const base = normalizeBaseCode(item.baseCode || item.symbol);
    const cgId = (item.coingeckoId || KNOWN_COINGECKO_IDS[base] || '').trim().toLowerCase();
    if (cgId) resolvedIds.set(normalizeSymbolKey(item.symbol), cgId);
  }

  const uniqueIds = Array.from(new Set(resolvedIds.values()));
  if (uniqueIds.length === 0) {
    return {
      results,
      status: { provider: 'CoinGecko', status: 'SKIPPED', detail: 'Nessun CoinGecko ID disponibile' },
    };
  }

  try {
    const cgById = new Map<string, CoinGeckoMarketCoin>();
    for (let i = 0; i < Math.min(uniqueIds.length, 240); i += 80) {
      const idsParam = uniqueIds.slice(i, i + 80).join(',');
      const url = `https://api.coingecko.com/api/v3/coins/markets?vs_currency=eur&ids=${encodeURIComponent(idsParam)}&order=market_cap_desc&per_page=100&page=1&sparkline=false&price_change_percentage=24h,7d,30d,1y`;
      const rows = await fetchJsonWithTimeout<CoinGeckoMarketCoin[]>(url, 9500);
      if (Array.isArray(rows)) {
        for (const r of rows) {
          if (r && r.id && typeof r.current_price === 'number') {
            cgById.set(r.id, r);
          }
        }
      }
    }

    for (const item of items) {
      const symbolKey = normalizeSymbolKey(item.symbol);
      const baseCode = normalizeBaseCode(item.baseCode || symbolKey);
      const cgId = resolvedIds.get(symbolKey);
      const cgRow = cgId ? cgById.get(cgId) : undefined;
      if (!cgRow || cgRow.current_price <= 0) continue;

      const priceEur = Number(cgRow.current_price);
      const priceUsd = Number((priceEur / Math.max(0.1, eurPerUsd)).toFixed(6));

      results.set(symbolKey, {
        symbolKey,
        baseCode,
        ok: true,
        priceEur,
        priceUsd,
        change24hPct: Number((cgRow.price_change_percentage_24h || 0).toFixed(2)),
        change7dPct: Number((cgRow.price_change_percentage_7d_in_currency || 0).toFixed(2)),
        change30dPct:
          typeof cgRow.price_change_percentage_30d_in_currency === 'number' &&
          Number.isFinite(cgRow.price_change_percentage_30d_in_currency)
            ? Number(cgRow.price_change_percentage_30d_in_currency.toFixed(2))
            : null,
        change1yPct:
          typeof cgRow.price_change_percentage_1y_in_currency === 'number' &&
          Number.isFinite(cgRow.price_change_percentage_1y_in_currency)
            ? Number(cgRow.price_change_percentage_1y_in_currency.toFixed(2))
            : null,
        marketCapEur: Number((cgRow.market_cap || 0).toFixed(0)),
        volume24hEur: Number((cgRow.total_volume || 0).toFixed(0)),
        athEur: Number((cgRow.ath || priceEur).toFixed(6)),
        athChangePct: Number((cgRow.ath_change_percentage || 0).toFixed(2)),
        circulatingSupply:
          typeof cgRow.circulating_supply === 'number' && cgRow.circulating_supply >= 0
            ? Math.round(cgRow.circulating_supply)
            : null,
        maxSupply:
          typeof cgRow.max_supply === 'number' && cgRow.max_supply > 0
            ? Math.round(cgRow.max_supply)
            : null,
        provider: 'CoinGecko',
        fetchedAtIso: nowIso,
        fetchedAtMs: nowMs,
      });
    }

    return {
      results,
      status: {
        provider: 'CoinGecko',
        status: 'OK',
        detail: `${results.size}/${items.length} asset ricevuti in batch EUR`,
      },
    };
  } catch (err) {
    const classified = classifyProviderError(err);
    return {
      results,
      status: { provider: 'CoinGecko', ...classified },
    };
  }
}

export async function fetchCryptoQuotes(
  items: CryptoQuoteRequestItem[],
  preferredProvider: CryptoDataProviderPref = 'AUTO'
): Promise<{
  fetchedAtIso: string;
  fetchedAtMs: number;
  eurPerUsd: number;
  quotes: NormalizedCryptoQuoteItem[];
  providerStatuses: CryptoProviderStatusRecord[];
}> {
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const eurPerUsd = await fetchEurUsdRate();
  const chain = getProviderChain(preferredProvider);

  const resolvedMap = new Map<string, NormalizedCryptoQuoteItem>();
  const providerStatuses: CryptoProviderStatusRecord[] = [];
  let yahooSuccess = 0;
  let yahooAttempted = 0;

  // Optional CoinGecko supplementary data (mcap, ATH, supply, 30d/1y) if primary wasn't CoinGecko
  let cgSupplementary = new Map<string, NormalizedCryptoQuoteItem>();

  for (const prov of chain) {
    const remaining = items.filter((item) => !resolvedMap.has(normalizeSymbolKey(item.symbol)));
    if (remaining.length === 0) {
      if (prov !== 'YAHOO') {
        providerStatuses.push({
          provider: prov === 'COINGECKO' ? 'CoinGecko' : prov === 'KRAKEN' ? 'Kraken' : 'Coinbase',
          status: 'SKIPPED',
          detail: 'Copertura completata dalla fonte prioritaria',
        });
      }
      continue;
    }

    if (prov === 'COINGECKO') {
      const cg = await fetchCoinGeckoBatch(remaining, eurPerUsd);
      providerStatuses.push(cg.status);
      for (const [sym, quote] of cg.results.entries()) {
        resolvedMap.set(sym, quote);
      }
      cgSupplementary = cg.results;
    } else if (prov === 'KRAKEN') {
      const kr = await fetchKrakenBatchQuotes(remaining, eurPerUsd);
      providerStatuses.push(kr.status);
      for (const [sym, row] of kr.results.entries()) {
        const baseCode = normalizeBaseCode(sym);
        resolvedMap.set(sym, {
          symbolKey: sym,
          baseCode,
          ok: true,
          priceEur: Number(row.priceEur.toFixed(6)),
          priceUsd: Number(row.priceUsd.toFixed(6)),
          change24hPct: row.change24hPct,
          change7dPct: 0,
          change30dPct: null,
          change1yPct: null,
          marketCapEur: 0,
          volume24hEur: row.volume24hEur,
          athEur: Number(row.priceEur.toFixed(6)),
          athChangePct: 0,
          circulatingSupply: null,
          maxSupply: null,
          provider: 'Kraken',
          fetchedAtIso: nowIso,
          fetchedAtMs: nowMs,
        });
      }
    } else if (prov === 'COINBASE') {
      const cb = await fetchCoinbaseBatchQuotes(remaining, eurPerUsd);
      providerStatuses.push(cb.status);
      for (const [sym, row] of cb.results.entries()) {
        const baseCode = normalizeBaseCode(sym);
        resolvedMap.set(sym, {
          symbolKey: sym,
          baseCode,
          ok: true,
          priceEur: Number(row.priceEur.toFixed(6)),
          priceUsd: Number(row.priceUsd.toFixed(6)),
          change24hPct: row.change24hPct,
          change7dPct: 0,
          change30dPct: null,
          change1yPct: null,
          marketCapEur: 0,
          volume24hEur: row.volume24hEur,
          athEur: Number(row.priceEur.toFixed(6)),
          athChangePct: 0,
          circulatingSupply: null,
          maxSupply: null,
          provider: 'Coinbase',
          fetchedAtIso: nowIso,
          fetchedAtMs: nowMs,
        });
      }
    } else if (prov === 'YAHOO') {
      yahooAttempted = remaining.length;
      for (const item of remaining) {
        const symbolKey = normalizeSymbolKey(item.symbol);
        const baseCode = normalizeBaseCode(item.baseCode || symbolKey);
        const yahoo = await fetchYahooSingleCrypto(symbolKey, baseCode, eurPerUsd);
        if (yahoo) {
          yahooSuccess += 1;
          resolvedMap.set(symbolKey, {
            symbolKey,
            baseCode,
            ok: true,
            priceEur: Number(yahoo.priceEur.toFixed(6)),
            priceUsd: Number(yahoo.priceUsd.toFixed(6)),
            change24hPct: Number(yahoo.change24hPct.toFixed(2)),
            change7dPct: Number(yahoo.change7dPct.toFixed(2)),
            change30dPct: yahoo.change30dPct,
            change1yPct: yahoo.change1yPct,
            marketCapEur: 0,
            volume24hEur: Number(yahoo.volume24hEur.toFixed(0)),
            athEur: Number(yahoo.athEur.toFixed(6)),
            athChangePct: Number(yahoo.athChangePct.toFixed(2)),
            circulatingSupply: null,
            maxSupply: null,
            provider: 'Yahoo Finance',
            fetchedAtIso: nowIso,
            fetchedAtMs: nowMs,
          });
        }
      }
      providerStatuses.push({
        provider: 'Yahoo Finance',
        status: yahooAttempted === 0 ? 'SKIPPED' : yahooSuccess > 0 ? 'OK' : 'ERROR',
        detail:
          yahooAttempted === 0
            ? 'Non necessaria'
            : `${yahooSuccess}/${yahooAttempted} asset residui risolti`,
      });
    }
  }

  // Enrich Kraken/Coinbase quotes with CoinGecko metadata (mcap, supply, ATH, 30d/1y) in 1 lightweight call if needed
  const needMetadata = Array.from(resolvedMap.values()).filter(
    (q) => q.ok && q.provider !== 'CoinGecko' && q.marketCapEur === 0 && cgSupplementary.size === 0
  );
  if (needMetadata.length > 0 && preferredProvider !== 'AUTO') {
    const cgMeta = await fetchCoinGeckoBatch(
      items.filter((it) => needMetadata.some((m) => m.symbolKey === normalizeSymbolKey(it.symbol))),
      eurPerUsd
    );
    cgSupplementary = cgMeta.results;
  }

  const quotes: NormalizedCryptoQuoteItem[] = items.map((item) => {
    const symbolKey = normalizeSymbolKey(item.symbol);
    const baseCode = normalizeBaseCode(item.baseCode || symbolKey);
    const q = resolvedMap.get(symbolKey);
    if (!q) {
      return {
        symbolKey,
        baseCode,
        ok: false,
        priceEur: 0,
        priceUsd: 0,
        change24hPct: 0,
        change7dPct: 0,
        change30dPct: null,
        change1yPct: null,
        marketCapEur: 0,
        volume24hEur: 0,
        athEur: 0,
        athChangePct: 0,
        circulatingSupply: null,
        maxSupply: null,
        provider: 'ND',
        fetchedAtIso: nowIso,
        fetchedAtMs: nowMs,
        error: `Quotazione crypto non disponibile su tutte le fonti per ${symbolKey}`,
      };
    }

    const sup = cgSupplementary.get(symbolKey);
    if (sup && q.provider !== 'CoinGecko') {
      return {
        ...q,
        change7dPct: q.change7dPct === 0 ? sup.change7dPct : q.change7dPct,
        change30dPct: q.change30dPct ?? sup.change30dPct,
        change1yPct: q.change1yPct ?? sup.change1yPct,
        marketCapEur: q.marketCapEur > 0 ? q.marketCapEur : sup.marketCapEur,
        athEur: sup.athEur > q.athEur ? sup.athEur : q.athEur,
        athChangePct: sup.athEur > 0 ? Number((((q.priceEur - sup.athEur) / sup.athEur) * 100).toFixed(2)) : q.athChangePct,
        circulatingSupply: q.circulatingSupply ?? sup.circulatingSupply,
        maxSupply: q.maxSupply ?? sup.maxSupply,
      };
    }
    return q;
  });

  return {
    fetchedAtIso: nowIso,
    fetchedAtMs: nowMs,
    eurPerUsd: Number(eurPerUsd.toFixed(4)),
    quotes,
    providerStatuses,
  };
}

export async function fetchCryptoHistory(
  items: CryptoQuoteRequestItem[],
  days = 365,
  preferredProvider: CryptoDataProviderPref = 'AUTO'
): Promise<{
  fetchedAtIso: string;
  fetchedAtMs: number;
  rateLimited: boolean;
  series: NormalizedCryptoHistorySeries[];
}> {
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const eurPerUsd = await fetchEurUsdRate();
  const boundedDays = Math.max(30, Math.min(365, Math.round(days)));
  const chain = getProviderChain(preferredProvider);

  const series: NormalizedCryptoHistorySeries[] = [];
  let coinGeckoRateLimited = false;
  let coinGeckoCallsInBatch = 0;

  for (const item of items) {
    const symbolKey = normalizeSymbolKey(item.symbol);
    const baseCode = normalizeBaseCode(item.baseCode || symbolKey);
    const cgId = (item.coingeckoId || KNOWN_COINGECKO_IDS[baseCode] || '').trim().toLowerCase();

    let fetchedBars: CryptoHistoricalBar[] = [];
    let resolvedProvider = 'ND';
    let sawRateLimitForAsset = false;

    for (const prov of chain) {
      if (fetchedBars.length >= 15) break;

      if (prov === 'COINGECKO' && cgId) {
        if (coinGeckoRateLimited) {
          sawRateLimitForAsset = true;
          continue;
        }
        if (coinGeckoCallsInBatch > 0) {
          await new Promise((resolve) => setTimeout(resolve, 160));
        }
        coinGeckoCallsInBatch++;
        try {
          const url = `https://api.coingecko.com/api/v3/coins/${encodeURIComponent(cgId)}/market_chart?vs_currency=eur&days=${boundedDays}&interval=daily`;
          const data = await fetchJsonWithTimeout<{ prices?: Array<[number, number]> }>(url, 9000);
          const rawBars: CryptoHistoricalBar[] = [];
          for (const pt of data?.prices || []) {
            if (Array.isArray(pt) && pt.length >= 2 && pt[1] > 0) {
              rawBars.push({
                date: new Date(pt[0]).toISOString().slice(0, 10),
                close: Number(pt[1].toFixed(6)),
              });
            }
          }
          const filled = fillCalendarGaps247(rawBars, boundedDays);
          if (filled.length >= 15) {
            fetchedBars = filled;
            resolvedProvider = 'CoinGecko';
          }
        } catch (err) {
          if (err instanceof HttpStatusError && err.status === 429) {
            coinGeckoRateLimited = true;
            sawRateLimitForAsset = true;
          }
        }
      } else if (prov === 'KRAKEN') {
        const krBars = await fetchKrakenHistory(baseCode, eurPerUsd, boundedDays);
        if (krBars && krBars.length >= 15) {
          fetchedBars = krBars;
          resolvedProvider = 'Kraken';
        }
      } else if (prov === 'COINBASE') {
        const cbBars = await fetchCoinbaseHistory(baseCode, eurPerUsd, boundedDays);
        if (cbBars && cbBars.length >= 15) {
          fetchedBars = cbBars;
          resolvedProvider = 'Coinbase';
        }
      } else if (prov === 'YAHOO') {
        const yahoo = await fetchYahooSingleCrypto(symbolKey, baseCode, eurPerUsd);
        if (yahoo && yahoo.bars.length > 0) {
          fetchedBars = yahoo.bars.slice(-boundedDays);
          resolvedProvider = 'Yahoo Finance';
        }
      }
    }

    if (fetchedBars.length > 0) {
      series.push({
        symbolKey,
        ok: true,
        currency: 'EUR',
        provider: resolvedProvider,
        bars: fetchedBars,
      });
    } else {
      series.push({
        symbolKey,
        ok: false,
        currency: 'EUR',
        provider: 'ND',
        bars: [],
        error: sawRateLimitForAsset
          ? `Limite richieste CoinGecko (429) per ${symbolKey}`
          : `Serie storica crypto non disponibile per ${symbolKey}`,
      });
    }
  }

  return {
    fetchedAtIso: nowIso,
    fetchedAtMs: nowMs,
    rateLimited: coinGeckoRateLimited,
    series,
  };
}

// ---------- GLOBAL PULSE + CORRELATIONS + FREE ON-CHAIN ----------

async function fetchYahooDailyCloseMap(ticker: string, range = '3mo'): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?range=${range}&interval=1d`;
    const data = await fetchJsonWithTimeout<YahooChartResponse>(url, 7000);
    const res = data?.chart?.result?.[0];
    const ts = res?.timestamp || [];
    const closes = res?.indicators?.quote?.[0]?.close || [];
    for (let i = 0; i < ts.length; i++) {
      const t = ts[i];
      const c = closes[i];
      if (typeof t === 'number' && typeof c === 'number' && Number.isFinite(c) && c > 0) {
        map.set(new Date(t * 1000).toISOString().slice(0, 10), c);
      }
    }
  } catch {
    // empty map
  }
  return map;
}

function computeAlignedReturnCorrelation(
  seriesA: Map<string, number>,
  seriesB: Map<string, number>,
  lookbackPairs = 30
): number | null {
  const commonDates = Array.from(seriesA.keys())
    .filter((d) => seriesB.has(d))
    .sort()
    .slice(-(lookbackPairs + 1));

  if (commonDates.length < 12) return null;

  const rA: number[] = [];
  const rB: number[] = [];
  for (let i = 1; i < commonDates.length; i++) {
    const pA0 = seriesA.get(commonDates[i - 1])!;
    const pA1 = seriesA.get(commonDates[i])!;
    const pB0 = seriesB.get(commonDates[i - 1])!;
    const pB1 = seriesB.get(commonDates[i])!;
    if (pA0 > 0 && pB0 > 0) {
      rA.push((pA1 - pA0) / pA0);
      rB.push((pB1 - pB0) / pB0);
    }
  }

  if (rA.length < 10) return null;
  const meanA = rA.reduce((s, v) => s + v, 0) / rA.length;
  const meanB = rB.reduce((s, v) => s + v, 0) / rB.length;

  let cov = 0;
  let varA = 0;
  let varB = 0;
  for (let i = 0; i < rA.length; i++) {
    const dA = rA[i] - meanA;
    const dB = rB[i] - meanB;
    cov += dA * dB;
    varA += dA * dA;
    varB += dB * dB;
  }
  const denom = Math.sqrt(varA * varB);
  if (!Number.isFinite(denom) || denom <= 1e-12) return null;
  const corr = Math.max(-1, Math.min(1, cov / denom));
  return Number(corr.toFixed(2));
}

async function fetchFreeBtcOnChainMetrics(): Promise<{
  btcHashRateEhS: number | null;
  btcActiveAddresses24h: number | null;
}> {
  let btcHashRateEhS: number | null = null;
  let btcActiveAddresses24h: number | null = null;

  await Promise.all([
    (async () => {
      try {
        // Blockchain.info stats: hash_rate is reported in GH/s
        const stats = await fetchJsonWithTimeout<{ hash_rate?: number }>(
          'https://api.blockchain.info/stats',
          6500
        );
        const gh = stats?.hash_rate;
        if (typeof gh === 'number' && Number.isFinite(gh) && gh > 1e6) {
          const eh = gh / 1e9;
          if (eh >= 1 && eh <= 100000) {
            btcHashRateEhS = Number(eh.toFixed(1));
            return;
          }
        }
      } catch {
        // fallback mempool.space
      }

      try {
        const mp = await fetchJsonWithTimeout<{ currentHashrate?: number }>(
          'https://mempool.space/api/v1/mining/hashrate/1w',
          6500
        );
        const hs = mp?.currentHashrate;
        if (typeof hs === 'number' && Number.isFinite(hs) && hs > 1e15) {
          const eh = hs / 1e18;
          if (eh >= 1 && eh <= 100000) {
            btcHashRateEhS = Number(eh.toFixed(1));
          }
        }
      } catch {
        // remain null
      }
    })(),
    (async () => {
      try {
        const chart = await fetchJsonWithTimeout<{
          values?: Array<{ x?: number; y?: number }>;
        }>('https://api.blockchain.info/charts/n-unique-addresses?timespan=7days&format=json', 6500);
        const vals = chart?.values || [];
        const latest = vals[vals.length - 1]?.y;
        if (typeof latest === 'number' && Number.isFinite(latest) && latest > 1000 && latest < 100000000) {
          btcActiveAddresses24h = Math.round(latest);
        }
      } catch {
        // remain null
      }
    })(),
  ]);

  return { btcHashRateEhS, btcActiveAddresses24h };
}

export async function fetchCryptoGlobalPulse(
  providerStatuses: CryptoProviderStatusRecord[] = []
): Promise<NormalizedCryptoPulse> {
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  let fearGreedValue = 50;
  let fearGreedLabel = 'Neutrale';
  let fngOk = false;

  let btcDominancePct = 0;
  let ethDominancePct = 0;
  let totalMarketCapEur = 0;
  let marketCapChange24hPct = 0;
  let cgOk = false;

  const [fngRes, globalRes, btcMap, sp500Map, nasdaqMap, onChain] = await Promise.all([
    fetchJsonWithTimeout<{
      data?: Array<{ value?: string; value_classification?: string }>;
    }>('https://api.alternative.me/fng/?limit=1', 7000).catch(() => null),
    fetchJsonWithTimeout<{
      data?: {
        market_cap_percentage?: Record<string, number>;
        total_market_cap?: Record<string, number>;
        market_cap_change_percentage_24h_usd?: number;
      };
    }>('https://api.coingecko.com/api/v3/global', 7000).catch(() => null),
    fetchYahooDailyCloseMap('BTC-USD', '3mo'),
    fetchYahooDailyCloseMap('^GSPC', '3mo'),
    fetchYahooDailyCloseMap('^IXIC', '3mo'),
    fetchFreeBtcOnChainMetrics(),
  ]);

  const first = fngRes?.data?.[0];
  const parsedVal = first?.value ? parseInt(first.value, 10) : NaN;
  if (Number.isFinite(parsedVal) && parsedVal >= 0 && parsedVal <= 100) {
    fearGreedValue = parsedVal;
    const cls = (first?.value_classification || '').toLowerCase();
    fearGreedLabel = cls.includes('extreme fear')
      ? 'Paura Estrema'
      : cls.includes('fear')
        ? 'Paura'
        : cls.includes('extreme greed')
          ? 'Euforia Estrema'
          : cls.includes('greed')
            ? 'Avidità'
            : 'Neutrale';
    fngOk = true;
  }

  const g = globalRes?.data;
  if (g) {
    btcDominancePct = Number((g.market_cap_percentage?.btc || 0).toFixed(2));
    ethDominancePct = Number((g.market_cap_percentage?.eth || 0).toFixed(2));
    totalMarketCapEur = Number((g.total_market_cap?.eur || 0).toFixed(0));
    marketCapChange24hPct = Number((g.market_cap_change_percentage_24h_usd || 0).toFixed(2));
    cgOk = btcDominancePct > 0 || totalMarketCapEur > 0;
  }

  const corrSp50030d = computeAlignedReturnCorrelation(btcMap, sp500Map, 30);
  const corrNasdaq30d = computeAlignedReturnCorrelation(btcMap, nasdaqMap, 30);

  let cycleRegime: CryptoCycleRegime = 'LATERALE';
  if (fearGreedValue <= 24) {
    cycleRegime = 'CAPITOLAZIONE';
  } else if (fearGreedValue >= 76) {
    cycleRegime = 'EUFORIA_RISCHIO';
  } else if (fearGreedValue >= 56 && marketCapChange24hPct >= -1) {
    cycleRegime = 'TREND_RIALZISTA';
  } else if (fearGreedValue <= 44) {
    cycleRegime = 'ACCUMULO';
  }

  const drivers: string[] = [];
  if (fngOk) {
    drivers.push(`Fear & Greed Index a ${fearGreedValue}/100 (${fearGreedLabel}).`);
  }
  if (btcDominancePct > 0) {
    drivers.push(
      `Dominance BTC al ${btcDominancePct.toFixed(1)}% · ETH al ${ethDominancePct.toFixed(1)}% (${btcDominancePct >= 56 ? 'fase difensiva su Bitcoin' : 'rotazione verso Altcoin attiva'}).`
    );
  }
  if (totalMarketCapEur > 0) {
    const tril = totalMarketCapEur / 1e12;
    drivers.push(
      `Capitalizzazione globale crypto ~${tril.toFixed(2)} T€ (${marketCapChange24hPct >= 0 ? '+' : ''}${marketCapChange24hPct.toFixed(2)}% nelle ultime 24h).`
    );
  }
  if (corrNasdaq30d !== null || corrSp50030d !== null) {
    drivers.push(
      `Correlazione BTC 30gg: Nasdaq ${corrNasdaq30d !== null ? corrNasdaq30d.toFixed(2) : 'N/D'} · S&P 500 ${corrSp50030d !== null ? corrSp50030d.toFixed(2) : 'N/D'}.`
    );
  }
  if (onChain.btcHashRateEhS !== null || onChain.btcActiveAddresses24h !== null) {
    drivers.push(
      `On-chain BTC: Hash rate ${onChain.btcHashRateEhS !== null ? `${onChain.btcHashRateEhS} EH/s` : 'N/D'} · Indirizzi attivi 24h ${onChain.btcActiveAddresses24h !== null ? onChain.btcActiveAddresses24h.toLocaleString('it-IT') : 'N/D'}.`
    );
  }
  if (drivers.length === 0) {
    drivers.push(
      'Dati di sentiment globale temporaneamente parziali: usare prezzi e medie tecniche come riferimento primario.'
    );
  }

  const summaryByRegime: Record<CryptoCycleRegime, string> = {
    CAPITOLAZIONE:
      'Sentiment depresso (paura estrema): fase ad alta volatilità favorevole ad accumuli graduali solo su asset Core (BTC/ETH) senza usare leva.',
    ACCUMULO:
      'Sentiment cauto/neutrale: contesto adatto a ingressi frazionati (DCA) privilegiando Bitcoin, Ethereum e progetti ad alta liquidità.',
    LATERALE:
      'Mercato cripto in consolidamento senza eccessi direzionali: rispettare i tetti di peso e mantenere la riserva di cassa.',
    TREND_RIALZISTA:
      'Propensione al rischio costruttiva con flussi positivi sul mercato: seguire il trend mantenendo stop loss e ribilanciamenti.',
    EUFORIA_RISCHIO:
      'Avidità elevata: rischio di correzioni improvvise su altcoin. Evitare inseguimenti aggressivi e valutare prese di profitto parziali.',
  };

  return {
    fearGreedValue,
    fearGreedLabel,
    btcDominancePct,
    ethDominancePct,
    totalMarketCapEur,
    marketCapChange24hPct,
    corrSp50030d,
    corrNasdaq30d,
    btcHashRateEhS: onChain.btcHashRateEhS,
    btcActiveAddresses24h: onChain.btcActiveAddresses24h,
    exchangeFlowsStatus: 'Non disponibile (API gratuita senza dati exchange flow)',
    providerStatuses: providerStatuses.slice(0, 8),
    cycleRegime,
    summary: summaryByRegime[cycleRegime],
    drivers: drivers.slice(0, 8),
    provider: fngOk && cgOk ? 'Alternative.me + CoinGecko' : fngOk ? 'Alternative.me' : cgOk ? 'CoinGecko' : 'Stima Tecnica',
    updatedAtIso: nowIso,
    updatedAtMs: nowMs,
  };
}

const DEFAULT_CRYPTO_RSS_SOURCES: CryptoRssSourceConfigInput[] = [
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

const VALID_NEWS_TOPICS = new Set<CryptoNewsTopic>([
  'REGOLAMENTAZIONE_MICA',
  'ETF_FLUSSI',
  'HACK_EXPLOIT',
  'EXCHANGE_RISCHI',
  'STABLECOIN_PEG',
  'UPGRADE_HALVING',
  'TOKEN_UNLOCK',
  'FED_BCE_LIQUIDITA',
  'GEOPOLITICA',
  'ADOZIONE_ISTITUZIONALE',
  'SENTIMENT_WHALE',
  'MERCATO',
]);
const VALID_HORIZONS = new Set<CryptoNewsHorizon>(['BREVE', 'MEDIO', 'LUNGO']);
const VALID_RELIABILITY = new Set<CryptoNewsReliability>(['ALTA', 'MEDIA', 'BASSA']);
const VALID_NEWS_TYPES = new Set<CryptoNewsType>([
  'FATTO',
  'INDISCREZIONE',
  'OPINIONE',
  'COMUNICATO_UFFICIALE',
]);

interface RawCryptoRssItem {
  contentHash: string;
  title: string;
  link: string;
  pubDate: string;
  publishedDate: string;
  publishedAtMs: number;
  sourceId: string;
  sourceName: string;
  sourceKind: CryptoRssSourceKind;
  defaultReliability: CryptoNewsReliability;
  description: string;
}

function isSafePublicRssUrl(rawUrl: string): boolean {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length < 10 || trimmed.length > 300 || /\s/.test(trimmed)) {
    return false;
  }
  try {
    const u = new URL(trimmed);
    if (u.protocol !== 'https:') return false;
    if (u.username || u.password) return false;
    const host = u.hostname.toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.endsWith('.localhost') ||
      host.includes(':') ||
      host.startsWith('[')
    ) {
      return false;
    }
    if (/^127\./.test(host) || /^10\./.test(host) || /^0\./.test(host) || /^169\.254\./.test(host) || /^192\.168\./.test(host)) {
      return false;
    }
    const m172 = host.match(/^172\.(\d{1,3})\./);
    if (m172) {
      const second = Number(m172[1]);
      if (second >= 16 && second <= 31) return false;
    }
    if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) return false;
    return host.includes('.');
  } catch {
    return false;
  }
}

async function fetchRssFeedShortTimeout(
  url: string,
  kind: CryptoRssSourceKind,
  timeoutMs = 3500
): Promise<string> {
  if (!isSafePublicRssUrl(url)) {
    throw new HttpStatusError(400, 'URL feed RSS non consentito o non sicuro');
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const userAgent =
      kind === 'REGULATOR'
        ? 'InvestmentLab/2.0 (Educational Crypto Portfolio Simulator; contact@investmentlab.local)'
        : 'Mozilla/5.0 (compatible; InvestmentLabCrypto/2.0)';
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': userAgent,
        Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
      },
    });
    if (!res.ok) {
      throw new HttpStatusError(res.status, `HTTP ${res.status}`);
    }
    const text = await res.text();
    if (/cf-browser-verification|Attention Required! \| Cloudflare/i.test(text.slice(0, 1200))) {
      throw new HttpStatusError(403, 'Challenge Cloudflare');
    }
    return text;
  } finally {
    clearTimeout(timer);
  }
}

function classifyRssErrorStatus(err: unknown): {
  status: CryptoRssSourceHealthStatus;
  detail: string;
} {
  if (err instanceof HttpStatusError) {
    if (err.status === 401 || err.status === 403 || err.status === 429 || err.status === 451) {
      return {
        status: 'BLOCKED',
        detail: `Fonte bloccata/limitata (HTTP ${err.status})`,
      };
    }
    return { status: 'ERROR', detail: `Errore HTTP ${err.status}` };
  }
  if (err instanceof Error && err.name === 'AbortError') {
    return { status: 'TIMEOUT', detail: 'Timeout oltre 3,5s' };
  }
  const msg = err instanceof Error ? err.message : String(err || 'Errore connessione');
  if (/403|401|429|451|cloudflare/i.test(msg)) {
    return { status: 'BLOCKED', detail: 'Accesso bloccato da WAF o regione server' };
  }
  if (/abort|timeout/i.test(msg)) {
    return { status: 'TIMEOUT', detail: 'Timeout risposta fonte' };
  }
  return { status: 'ERROR', detail: msg.slice(0, 120) };
}

function parseRssTimestamp(raw: string, fallbackMs: number): {
  publishedDate: string;
  publishedAtMs: number;
} {
  if (raw) {
    const parsed = new Date(raw.trim());
    const ms = parsed.getTime();
    if (!Number.isNaN(ms) && ms > 946684800000) {
      return {
        publishedDate: parsed.toISOString().slice(0, 10),
        publishedAtMs: ms,
      };
    }
  }
  return {
    publishedDate: new Date(fallbackMs).toISOString().slice(0, 10),
    publishedAtMs: fallbackMs,
  };
}

function computeNewsContentHash(sourceId: string, link: string, title: string): string {
  const key = link
    ? link.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/[?#].*$/, '')
    : `${sourceId}:${title.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
  const digest = createHash('sha256').update(key).digest('hex').slice(0, 24);
  return `cn_${digest}`;
}

function extractXmlTag(block: string, tags: string[]): string {
  for (const tag of tags) {
    const escaped = tag.replace(':', '\\:');
    const re = new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, 'i');
    const match = block.match(re);
    if (match && match[1]) {
      return stripCdataAndHtml(match[1]);
    }
  }
  return '';
}

function parseRssOrAtomItems(
  xml: string,
  src: CryptoRssSourceConfigInput,
  fallbackNowMs: number,
  limit = 10
): RawCryptoRssItem[] {
  const out: RawCryptoRssItem[] = [];
  const rssItems = xml.match(/<item[\s\S]*?<\/item>/gi) || [];
  const atomEntries = rssItems.length === 0 ? xml.match(/<entry[\s\S]*?<\/entry>/gi) || [] : [];
  const blocks = (rssItems.length > 0 ? rssItems : atomEntries).slice(0, limit);

  for (const raw of blocks) {
    const title = extractXmlTag(raw, ['title']).slice(0, 190);
    if (!title) continue;

    let link = sanitizeHttpUrl(extractXmlTag(raw, ['link', 'guid']));
    if (!link) {
      const atomLinkMatch = raw.match(/<link[^>]+href=["']([^"']+)["'][^>]*\/?>/i);
      if (atomLinkMatch?.[1]) {
        link = sanitizeHttpUrl(atomLinkMatch[1]);
      }
    }

    const pubDate = extractXmlTag(raw, ['pubDate', 'dc:date', 'published', 'updated', 'date']);
    const { publishedDate, publishedAtMs } = parseRssTimestamp(pubDate, fallbackNowMs);
    const description = extractXmlTag(raw, [
      'description',
      'summary',
      'content:encoded',
      'content',
    ]).slice(0, 400);

    const contentHash = computeNewsContentHash(src.id, link, title);
    out.push({
      contentHash,
      title,
      link,
      pubDate,
      publishedDate,
      publishedAtMs,
      sourceId: src.id,
      sourceName: src.name.slice(0, 80),
      sourceKind: src.kind,
      defaultReliability: src.defaultReliability,
      description,
    });
  }
  return out;
}

function detectRelatedAssetsFromText(
  text: string,
  heldCodes: string[],
  catalogCodes: string[]
): string[] {
  const upper = text.toUpperCase();
  const candidates = Array.from(
    new Set([
      ...heldCodes.map(normalizeBaseCode),
      ...catalogCodes.map(normalizeBaseCode),
      'BTC',
      'ETH',
      'SOL',
      'XRP',
      'BNB',
      'ADA',
      'AVAX',
      'LINK',
      'DOT',
      'LTC',
      'TON',
      'POL',
      'USDC',
      'USDT',
    ])
  );
  const nameHints: Array<[RegExp, string]> = [
    [/\bBITCOIN\b|\bBTC\b/, 'BTC'],
    [/\bETHEREUM\b|\bETHER\b|\bETH\b/, 'ETH'],
    [/\bSOLANA\b|\bSOL\b/, 'SOL'],
    [/\bRIPPLE\b|\bXRP\b/, 'XRP'],
    [/\bBINANCE\b|\bBNB\b/, 'BNB'],
    [/\bCARDANO\b|\bADA\b/, 'ADA'],
    [/\bCHAINLINK\b|\bLINK\b/, 'LINK'],
    [/\bAVALANCHE\b|\bAVAX\b/, 'AVAX'],
    [/\bPOLKADOT\b|\bDOT\b/, 'DOT'],
    [/\bLITECOIN\b|\bLTC\b/, 'LTC'],
    [/\bTONCOIN\b|\bTON\b/, 'TON'],
    [/\bPOLYGON\b|\bMATIC\b|\bPOL\b/, 'POL'],
    [/\bUSDC\b|\bCIRCLE\b/, 'USDC'],
    [/\bTETHER\b|\bUSDT\b/, 'USDT'],
  ];

  const found = new Set<string>();
  for (const [re, code] of nameHints) {
    if (re.test(upper)) found.add(code);
  }
  for (const code of candidates) {
    if (code.length >= 2 && new RegExp(`\\b${code}\\b`).test(upper)) {
      found.add(code);
    }
  }
  return Array.from(found).slice(0, 8);
}

function inferTopicAndCategory(
  combinedLower: string,
  kind: CryptoRssSourceKind
): { topicTag: CryptoNewsTopic; category: CryptoNewsCategory } {
  if (/hack|exploit|breach|stolen|drain|vulnerability|phishing|rug pull/.test(combinedLower)) {
    return { topicTag: 'HACK_EXPLOIT', category: 'SICUREZZA' };
  }
  if (/depeg|stablecoin|usdt|usdc|tether|circle reserve|peg/.test(combinedLower)) {
    return { topicTag: 'STABLECOIN_PEG', category: 'SICUREZZA' };
  }
  if (/bankrupt|insolvenc|exchange outage|binance|coinbase|kraken|ftx|withdraw|suspension/.test(combinedLower)) {
    return { topicTag: 'EXCHANGE_RISCHI', category: 'SICUREZZA' };
  }
  if (/mica|esma|consob|banca d'italia|sec\b|cftc|regulat|lawsuit|ban\b|tax|tassa|compliance|crypto-asset/.test(combinedLower) || kind === 'REGULATOR') {
    return { topicTag: 'REGOLAMENTAZIONE_MICA', category: 'REGOLAMENTAZIONE' };
  }
  if (/etf|blackrock|fidelity|inflow|outflow|spot bitcoin|spot eth|grayscale|institutional flow/.test(combinedLower)) {
    return { topicTag: 'ETF_FLUSSI', category: 'BITCOIN_ETF' };
  }
  if (/unlock|vesting|token unlock|cliff|emission/.test(combinedLower)) {
    return { topicTag: 'TOKEN_UNLOCK', category: 'MERCATO' };
  }
  if (/halving|upgrade|hard fork|pectra|eip-|layer 2|layer-2|rollup|validator|mainnet/.test(combinedLower)) {
    return { topicTag: 'UPGRADE_HALVING', category: 'DEFI_L2' };
  }
  if (/fed\b|fomc|ecb\b|bce\b|interest rate|inflation|cpi|pce|liquidity|quantitative|yield|treasury|dollar/.test(combinedLower)) {
    return { topicTag: 'FED_BCE_LIQUIDITA', category: 'MACRO_LIQUIDITA' };
  }
  if (/geopolit|war|sanction|tariff|china|russia|middle east|trump|election/.test(combinedLower)) {
    return { topicTag: 'GEOPOLITICA', category: 'MACRO_LIQUIDITA' };
  }
  if (/corporate treasury|microstrategy|strategy|sovereign|government adoption|pension|bank custody|visa|mastercard/.test(combinedLower)) {
    return { topicTag: 'ADOZIONE_ISTITUZIONALE', category: 'MERCATO' };
  }
  if (/whale|social sentiment|x post|reddit|open interest|short squeeze|long liquidation/.test(combinedLower)) {
    return { topicTag: 'SENTIMENT_WHALE', category: 'MERCATO' };
  }
  return { topicTag: 'MERCATO', category: 'MERCATO' };
}

function buildPortfolioImpactNoteLocal(params: {
  relatedAssets: string[];
  heldCodes: string[];
  catalogCodes: string[];
  topicTag: CryptoNewsTopic;
  sentiment: CryptoSentiment;
}): string {
  const { relatedAssets, heldCodes, catalogCodes, topicTag, sentiment } = params;
  const heldSet = new Set(heldCodes.map(normalizeBaseCode));
  const catSet = new Set(catalogCodes.map(normalizeBaseCode));
  const exposedHeld = relatedAssets.filter((a) => heldSet.has(normalizeBaseCode(a)));
  const exposedCatalog = relatedAssets.filter((a) => catSet.has(normalizeBaseCode(a)));

  if (exposedHeld.length > 0) {
    return `Posizioni esposte in portafoglio: ${exposedHeld.join(', ')} (tema ${topicTag.replace(/_/g, ' ').toLowerCase()}, bias ${sentiment.toLowerCase()}).`;
  }
  if (exposedCatalog.length > 0) {
    return `Asset in catalogo interessati: ${exposedCatalog.join(', ')} (nessuna posizione aperta diretta al momento).`;
  }
  return 'Impatto trasversale sul mercato cripto e sulle regole operative in EUR (esposizione indiretta su BTC/ETH e stablecoin).';
}

function scoreAndFilterRssCandidate(
  item: RawCryptoRssItem,
  heldCodes: string[],
  catalogCodes: string[],
  sinceMs: number
): { keep: boolean; priority: number } {
  if (sinceMs > 0 && item.publishedAtMs > 0 && item.publishedAtMs < sinceMs - 3600 * 1000) {
    return { keep: false, priority: 0 };
  }

  const combined = `${item.title} ${item.description}`.toLowerCase();
  const hasCryptoOrMacroKeyword =
    /bitcoin|btc|ethereum|eth|crypto|cripto|blockchain|stablecoin|mica|usdt|usdc|solana|xrp|defi|etf|digital euro|euro digitale|dlt|token|fed|fomc|ecb|bce|inflation|rate|liquidity|sanction|hack|exploit/.test(
      combined
    );

  // Institutional feeds publish many general equity/administrative notices: keep only crypto/MiCA/macro liquidity items
  if (item.sourceKind === 'REGULATOR' && !hasCryptoOrMacroKeyword) {
    return { keep: false, priority: 0 };
  }

  const related = detectRelatedAssetsFromText(combined, heldCodes, catalogCodes);
  const heldSet = new Set(heldCodes.map(normalizeBaseCode));
  const matchesHeld = related.some((a) => heldSet.has(normalizeBaseCode(a)));
  const matchesMajor = related.some((a) => a === 'BTC' || a === 'ETH' || a === 'SOL' || a === 'USDC' || a === 'USDT');

  let priority = 10;
  if (matchesHeld) priority += 55;
  if (matchesMajor) priority += 25;
  if (related.length > 0) priority += 12;
  if (item.sourceKind === 'REGULATOR') priority += 22;
  if (/hack|exploit|depeg|insolven|mica|etf|fed|bce|ecb|sec\b|halving/.test(combined)) {
    priority += 18;
  }
  if (item.defaultReliability === 'ALTA') priority += 8;

  // Prefer recent articles
  const ageHours = Math.max(0, (Date.now() - item.publishedAtMs) / (3600 * 1000));
  if (ageHours <= 12) priority += 10;
  else if (ageHours <= 48) priority += 5;

  return { keep: true, priority };
}

function classifyRssItemDeterministic(
  item: RawCryptoRssItem,
  heldCodes: string[],
  catalogCodes: string[]
): NormalizedCryptoNewsItem {
  const combined = `${item.title} ${item.description}`.toLowerCase();
  const { topicTag, category } = inferTopicAndCategory(combined, item.sourceKind);

  let sentiment: CryptoSentiment = 'NEUTRALE';
  if (/surge|rally|record|inflow|approv|adoption|gain|breakout|bull|partnership|upgrade|launch|support|relief/.test(combined)) {
    sentiment = 'POSITIVO';
  } else if (/crash|plunge|hack|exploit|sues|lawsuit|outflow|ban|drop|liquidation|selloff|warning|depeg|breach|insolven|fine|sanction/.test(combined)) {
    sentiment = 'NEGATIVO';
  }

  const isRumor = /rumor|rumour|unconfirmed|reportedly|alleged|sources say|whisper|leak|speculat|indiscrezione|voci/.test(
    combined
  );
  const isOpinion = /opinion|editorial|commentary|analysis:|why i think|prediction|price prediction/.test(
    combined
  );

  let newsType: CryptoNewsType = 'FATTO';
  if (item.sourceKind === 'REGULATOR') newsType = 'COMUNICATO_UFFICIALE';
  else if (isRumor) newsType = 'INDISCREZIONE';
  else if (isOpinion) newsType = 'OPINIONE';

  let sourceReliability: CryptoNewsReliability = item.defaultReliability;
  if (isRumor) sourceReliability = 'BASSA';

  let impactLevel: CryptoImpactLevel = 'MEDIO';
  if (
    topicTag === 'HACK_EXPLOIT' ||
    topicTag === 'STABLECOIN_PEG' ||
    topicTag === 'EXCHANGE_RISCHI' ||
    topicTag === 'REGOLAMENTAZIONE_MICA' ||
    topicTag === 'ETF_FLUSSI' ||
    topicTag === 'FED_BCE_LIQUIDITA'
  ) {
    impactLevel = isRumor ? 'MEDIO' : 'ALTO';
  } else if (isOpinion) {
    impactLevel = 'BASSO';
  }

  let horizon: CryptoNewsHorizon = 'BREVE';
  if (
    topicTag === 'REGOLAMENTAZIONE_MICA' ||
    topicTag === 'ADOZIONE_ISTITUZIONALE' ||
    topicTag === 'UPGRADE_HALVING'
  ) {
    horizon = 'LUNGO';
  } else if (topicTag === 'ETF_FLUSSI' || topicTag === 'FED_BCE_LIQUIDITA') {
    horizon = 'MEDIO';
  }

  const relatedAssets = detectRelatedAssetsFromText(
    `${item.title} ${item.description}`,
    heldCodes,
    catalogCodes
  );

  const summaryBase = item.description
    ? `${item.title}. ${item.description}`
    : item.title;
  const summary =
    isRumor
      ? `Voce non confermata (${item.sourceName}): ${summaryBase}`.slice(0, 480)
      : summaryBase.slice(0, 480);

  const portfolioImpactNote = buildPortfolioImpactNoteLocal({
    relatedAssets,
    heldCodes,
    catalogCodes,
    topicTag,
    sentiment,
  });

  const interpretation = isRumor
    ? `Segnale preliminare da verificare: nessuna modifica automatica alla strategia finché non arriva conferma ufficiale.`
    : sentiment === 'POSITIVO'
      ? `Catalizzatore favorevole sul tema ${topicTag.replace(/_/g, ' ').toLowerCase()}: verifica i livelli tecnici prima di aumentare l'esposizione.`
      : sentiment === 'NEGATIVO'
        ? `Fattore di rischio (${topicTag.replace(/_/g, ' ').toLowerCase()}): controlla il peso delle posizioni esposte e la riserva stablecoin/EUR.`
        : `Aggiornamento di contesto su ${topicTag.replace(/_/g, ' ').toLowerCase()}; monitora gli sviluppi senza operazioni impulsive.`;

  return {
    contentHash: item.contentHash,
    title: item.title.slice(0, 200),
    summary,
    interpretation: interpretation.slice(0, 340),
    portfolioImpactNote: portfolioImpactNote.slice(0, 340),
    category,
    topicTag,
    impactLevel,
    sentiment,
    horizon,
    sourceReliability,
    newsType,
    isUnconfirmed: isRumor,
    publishedDate: item.publishedDate,
    publishedAtMs: item.publishedAtMs,
    sourceName: item.sourceName.slice(0, 80),
    sourceUrl: item.link,
    relatedAssets,
    provider: 'RSS',
  };
}

export async function syncCryptoNewsFeed(params: {
  heldCodes: string[];
  catalogCodes?: string[];
  sources?: CryptoRssSourceConfigInput[];
  previousStatuses?: CryptoRssSourceStatusOutput[];
  existingHashes?: string[];
  sinceMs?: number;
  allowGemini?: boolean;
  preferHighPriorityOnly?: boolean;
}): Promise<{
  fetchedAtIso: string;
  fetchedAtMs: number;
  geminiUsed: boolean;
  geminiCallsCount: number;
  rssCount: number;
  dedupedCount: number;
  news: NormalizedCryptoNewsItem[];
  sourceStatuses: CryptoRssSourceStatusOutput[];
  warning: string;
}> {
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  const heldCodes = Array.from(new Set(params.heldCodes.map(normalizeBaseCode).filter(Boolean))).slice(0, 20);
  const catalogCodes = Array.from(
    new Set((params.catalogCodes || []).map(normalizeBaseCode).filter(Boolean))
  ).slice(0, 30);

  const requestedSources =
    Array.isArray(params.sources) && params.sources.length > 0
      ? params.sources.slice(0, 20)
      : DEFAULT_CRYPTO_RSS_SOURCES;

  const prevStatusById = new Map<string, CryptoRssSourceStatusOutput>(
    (params.previousStatuses || []).map((s) => [s.sourceId, s])
  );

  // 1. Parallel fetch with short 3.5s timeout and per-source health tracking
  const fetchOutcomes = await Promise.all(
    requestedSources.map(async (src) => {
      const prevSuccess = prevStatusById.get(src.id)?.lastSuccessIso || '';
      if (!src.enabled) {
        return {
          items: [] as RawCryptoRssItem[],
          status: {
            sourceId: src.id,
            sourceName: src.name.slice(0, 80),
            url: src.url.slice(0, 300),
            kind: src.kind,
            enabled: false,
            status: 'SKIPPED' as CryptoRssSourceHealthStatus,
            itemsFetched: 0,
            lastAttemptIso: nowIso,
            lastSuccessIso: prevSuccess,
            detail: 'Fonte disattivata nelle impostazioni',
          },
        };
      }

      try {
        const xml = await fetchRssFeedShortTimeout(src.url, src.kind, 3500);
        const items = parseRssOrAtomItems(xml, src, nowMs, 10);
        return {
          items,
          status: {
            sourceId: src.id,
            sourceName: src.name.slice(0, 80),
            url: src.url.slice(0, 300),
            kind: src.kind,
            enabled: true,
            status: 'OK' as CryptoRssSourceHealthStatus,
            itemsFetched: items.length,
            lastAttemptIso: nowIso,
            lastSuccessIso: nowIso,
            detail: items.length > 0 ? `${items.length} notizie lette` : 'Feed raggiungibile (0 voci recenti)',
          },
        };
      } catch (err) {
        const classified = classifyRssErrorStatus(err);
        return {
          items: [] as RawCryptoRssItem[],
          status: {
            sourceId: src.id,
            sourceName: src.name.slice(0, 80),
            url: src.url.slice(0, 300),
            kind: src.kind,
            enabled: true,
            status: classified.status,
            itemsFetched: 0,
            lastAttemptIso: nowIso,
            lastSuccessIso: prevSuccess,
            detail: classified.detail,
          },
        };
      }
    })
  );

  const sourceStatuses = fetchOutcomes.map((o) => o.status);
  const allRawItems = fetchOutcomes.flatMap((o) => o.items);

  // 2. Code-side deduplication by contentHash + normalized title prefix BEFORE Gemini
  const existingHashSet = new Set(params.existingHashes || []);
  const seenLocalHashes = new Set<string>();
  const seenTitleKeys = new Set<string>();
  const unseenFiltered: Array<{ item: RawCryptoRssItem; priority: number }> = [];
  const sinceMs = typeof params.sinceMs === 'number' && params.sinceMs > 0 ? params.sinceMs : 0;

  for (const item of allRawItems) {
    if (seenLocalHashes.has(item.contentHash)) continue;
    const titleKey = item.title
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
      .slice(0, 48);
    if (!titleKey || seenTitleKeys.has(titleKey)) continue;

    seenLocalHashes.add(item.contentHash);
    seenTitleKeys.add(titleKey);

    if (existingHashSet.has(item.contentHash)) continue;

    const scored = scoreAndFilterRssCandidate(item, heldCodes, catalogCodes, sinceMs);
    if (!scored.keep) continue;

    unseenFiltered.push({ item, priority: scored.priority });
  }

  unseenFiltered.sort(
    (a, b) => b.priority - a.priority || b.item.publishedAtMs - a.item.publishedAtMs
  );

  const maxBatch = params.preferHighPriorityOnly ? 10 : 16;
  const candidateSlice = unseenFiltered.slice(0, maxBatch).map((x) => x.item);
  const deterministicNews = candidateSlice.map((r) =>
    classifyRssItemDeterministic(r, heldCodes, catalogCodes)
  );

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const canCallGemini = Boolean(apiKey) && params.allowGemini !== false && candidateSlice.length > 0;

  if (!canCallGemini) {
    let warning = '';
    if (allRawItems.length === 0) {
      warning = 'Nessuna fonte RSS cripto raggiungibile in questo tentativo (vedi tabella stato fonti).';
    } else if (candidateSlice.length === 0) {
      warning = 'Nessuna nuova notizia crypto rilevante dall’ultimo controllo.';
    } else if (!apiKey) {
      warning = 'Chiave Gemini non configurata sul server: notizie classificate localmente dai feed RSS.';
    } else if (params.allowGemini === false) {
      warning = 'Budget giornaliero Gemini raggiunto o analisi AI disattivata: classificate localmente dai feed RSS.';
    }
    return {
      fetchedAtIso: nowIso,
      fetchedAtMs: nowMs,
      geminiUsed: false,
      geminiCallsCount: 0,
      rssCount: allRawItems.length,
      dedupedCount: candidateSlice.length,
      news: deterministicNews,
      sourceStatuses,
      warning,
    };
  }

  // 3. Single batched call with lightweight model gemini-3.1-flash-lite (NO retries)
  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const inputList = candidateSlice
      .map(
        (r, idx) =>
          `[${idx}] Fonte: ${r.sourceName} (${r.sourceKind}) | Data: ${r.publishedDate} | Titolo: ${r.title}${
            r.description ? ` | Estratto: ${r.description.slice(0, 220)}` : ''
          }`
      )
      .join('\n');

    const heldStr = heldCodes.length > 0 ? heldCodes.join(', ') : 'Nessuna posizione aperta al momento';
    const catStr =
      catalogCodes.length > 0
        ? catalogCodes.join(', ')
        : 'BTC, ETH, SOL, BNB, XRP, ADA, AVAX, LINK, DOT, LTC, TON, POL, USDC, USDT';

    const prompt = `Sei un analista del mercato criptovalute per un investitore privato italiano con conto in EUR.
Posizioni attualmente aperte in portafoglio: ${heldStr}.
Monete attive nel catalogo crypto: ${catStr}.
Data odierna: ${nowIso.slice(0, 10)}.

Analizza in blocco SOLO questi ${candidateSlice.length} articoli reali già filtrati per rilevanza (restituisci 1 record per ogni indice presente):
${inputList}

Regole tassative:
1. Scrivi titolo chiaro in italiano e un riassunto di 2-3 righe in italiano CON PAROLE TUE (mai copiare o incollare frasi identiche dagli estratti).
2. In "portfolioImpactNote" indica esattamente quali monete del catalogo e quali posizioni aperte dell'utente sono esposte all'evento e perché.
3. Imposta "newsType" = "COMUNICATO_UFFICIALE" per ESMA, Commissione Europea, SEC, Banca d'Italia, CONSOB o annunci protocollari ufficiali; "INDISCREZIONE" se si tratta di rumor, fonti anonime o voci non verificate ("isUnconfirmed": true, "sourceReliability": "BASSA"); "OPINIONE" per editoriali/previsioni; "FATTO" per fatti confermati.
4. Scegli "topicTag" esattamente tra i valori consentiti dello schema (regolamentazione MiCA, ETF/flussi, hack/exploit, exchange, stablecoin peg, upgrade/halving, token unlock, Fed/BCE/liquidità, geopolitica, adozione aziende/governi, sentiment/whale, mercato).
5. Usa gli esatti indici numerici "idx" della lista sopra.`;

    const response = await ai.models.generateContent({
      model: 'gemini-3.1-flash-lite',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            items: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  idx: { type: Type.INTEGER },
                  title: { type: Type.STRING },
                  summary: { type: Type.STRING },
                  interpretation: { type: Type.STRING },
                  portfolioImpactNote: { type: Type.STRING },
                  category: {
                    type: Type.STRING,
                    enum: [
                      'BITCOIN_ETF',
                      'DEFI_L2',
                      'REGOLAMENTAZIONE',
                      'MACRO_LIQUIDITA',
                      'SICUREZZA',
                      'MERCATO',
                    ],
                  },
                  topicTag: {
                    type: Type.STRING,
                    enum: [
                      'REGOLAMENTAZIONE_MICA',
                      'ETF_FLUSSI',
                      'HACK_EXPLOIT',
                      'EXCHANGE_RISCHI',
                      'STABLECOIN_PEG',
                      'UPGRADE_HALVING',
                      'TOKEN_UNLOCK',
                      'FED_BCE_LIQUIDITA',
                      'GEOPOLITICA',
                      'ADOZIONE_ISTITUZIONALE',
                      'SENTIMENT_WHALE',
                      'MERCATO',
                    ],
                  },
                  impactLevel: { type: Type.STRING, enum: ['ALTO', 'MEDIO', 'BASSO'] },
                  sentiment: { type: Type.STRING, enum: ['POSITIVO', 'NEUTRALE', 'NEGATIVO'] },
                  horizon: { type: Type.STRING, enum: ['BREVE', 'MEDIO', 'LUNGO'] },
                  sourceReliability: { type: Type.STRING, enum: ['ALTA', 'MEDIA', 'BASSA'] },
                  newsType: {
                    type: Type.STRING,
                    enum: ['FATTO', 'INDISCREZIONE', 'OPINIONE', 'COMUNICATO_UFFICIALE'],
                  },
                  isUnconfirmed: { type: Type.BOOLEAN },
                  relatedAssets: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                },
                required: [
                  'idx',
                  'title',
                  'summary',
                  'interpretation',
                  'portfolioImpactNote',
                  'category',
                  'topicTag',
                  'impactLevel',
                  'sentiment',
                  'horizon',
                  'sourceReliability',
                  'newsType',
                  'isUnconfirmed',
                  'relatedAssets',
                ],
              },
            },
          },
          required: ['items'],
        },
      },
    });

    const rawJson = (response.text || '').trim();
    const parsed = JSON.parse(
      rawJson.replace(/^```json\s*/i, '').replace(/```$/i, '').trim()
    ) as { items?: Array<Record<string, unknown>> };

    const geminiOut: NormalizedCryptoNewsItem[] = [];
    const seenIdx = new Set<number>();

    for (const raw of parsed.items || []) {
      const idx = typeof raw.idx === 'number' ? Math.trunc(raw.idx) : -1;
      if (idx < 0 || idx >= candidateSlice.length || seenIdx.has(idx)) continue;
      seenIdx.add(idx);

      const srcItem = candidateSlice[idx];
      const fallback = deterministicNews[idx];
      const title =
        typeof raw.title === 'string' && raw.title.trim()
          ? raw.title.trim().slice(0, 200)
          : fallback.title;
      const summary =
        typeof raw.summary === 'string' && raw.summary.trim()
          ? raw.summary.trim().slice(0, 500)
          : fallback.summary;
      const interpretation =
        typeof raw.interpretation === 'string' && raw.interpretation.trim()
          ? raw.interpretation.trim().slice(0, 340)
          : fallback.interpretation;

      const category = VALID_NEWS_CATEGORIES.has(raw.category as CryptoNewsCategory)
        ? (raw.category as CryptoNewsCategory)
        : fallback.category;
      const topicTag = VALID_NEWS_TOPICS.has(raw.topicTag as CryptoNewsTopic)
        ? (raw.topicTag as CryptoNewsTopic)
        : fallback.topicTag;
      const impactLevel = VALID_IMPACT.has(raw.impactLevel as CryptoImpactLevel)
        ? (raw.impactLevel as CryptoImpactLevel)
        : fallback.impactLevel;
      const sentiment = VALID_SENTIMENT.has(raw.sentiment as CryptoSentiment)
        ? (raw.sentiment as CryptoSentiment)
        : fallback.sentiment;
      const horizon = VALID_HORIZONS.has(raw.horizon as CryptoNewsHorizon)
        ? (raw.horizon as CryptoNewsHorizon)
        : fallback.horizon;
      const newsType = VALID_NEWS_TYPES.has(raw.newsType as CryptoNewsType)
        ? (raw.newsType as CryptoNewsType)
        : fallback.newsType;
      const isUnconfirmed =
        typeof raw.isUnconfirmed === 'boolean'
          ? raw.isUnconfirmed || newsType === 'INDISCREZIONE'
          : newsType === 'INDISCREZIONE';
      const sourceReliability = VALID_RELIABILITY.has(raw.sourceReliability as CryptoNewsReliability)
        ? isUnconfirmed && raw.sourceReliability === 'ALTA'
          ? 'MEDIA'
          : (raw.sourceReliability as CryptoNewsReliability)
        : fallback.sourceReliability;

      const relatedAssetsRaw = Array.isArray(raw.relatedAssets)
        ? raw.relatedAssets
            .filter((x): x is string => typeof x === 'string')
            .map(normalizeBaseCode)
            .filter(Boolean)
            .slice(0, 8)
        : [];
      const relatedAssets = relatedAssetsRaw.length > 0 ? relatedAssetsRaw : fallback.relatedAssets;

      const portfolioImpactNote =
        typeof raw.portfolioImpactNote === 'string' && raw.portfolioImpactNote.trim()
          ? raw.portfolioImpactNote.trim().slice(0, 340)
          : buildPortfolioImpactNoteLocal({
              relatedAssets,
              heldCodes,
              catalogCodes,
              topicTag,
              sentiment,
            });

      geminiOut.push({
        contentHash: srcItem.contentHash,
        title,
        summary,
        interpretation,
        portfolioImpactNote,
        category,
        topicTag,
        impactLevel: isUnconfirmed && impactLevel === 'ALTO' ? 'MEDIO' : impactLevel,
        sentiment,
        horizon,
        sourceReliability,
        newsType,
        isUnconfirmed,
        publishedDate: srcItem.publishedDate,
        publishedAtMs: srcItem.publishedAtMs,
        sourceName: srcItem.sourceName,
        sourceUrl: srcItem.link,
        relatedAssets,
        provider: 'GEMINI_LITE',
      });
    }

    // Fill any candidate omitted by LLM with deterministic classification so nothing is lost
    for (let i = 0; i < deterministicNews.length; i++) {
      if (!seenIdx.has(i)) {
        geminiOut.push(deterministicNews[i]);
      }
    }

    return {
      fetchedAtIso: nowIso,
      fetchedAtMs: nowMs,
      geminiUsed: geminiOut.some((g) => g.provider === 'GEMINI_LITE'),
      geminiCallsCount: 1,
      rssCount: allRawItems.length,
      dedupedCount: candidateSlice.length,
      news: geminiOut.slice(0, 16),
      sourceStatuses,
      warning: '',
    };
  } catch {
    // Immediate clean fallback without retry bursts
    return {
      fetchedAtIso: nowIso,
      fetchedAtMs: nowMs,
      geminiUsed: false,
      geminiCallsCount: 0,
      rssCount: allRawItems.length,
      dedupedCount: candidateSlice.length,
      news: deterministicNews,
      sourceStatuses,
      warning:
        'Analisi Gemini temporaneamente non disponibile o quota esaurita: notizie classificate localmente dai feed RSS.',
    };
  }
}

export async function searchCryptoAssets(queryStr: string): Promise<CryptoSearchCandidate[]> {
  const q = queryStr.trim();
  if (!q) return [];

  try {
    const cg = await fetchJsonWithTimeout<{
      coins?: Array<{
        id?: string;
        symbol?: string;
        name?: string;
        market_cap_rank?: number | null;
      }>;
    }>(`https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(q)}`, 7000);

    const out: CryptoSearchCandidate[] = [];
    const seen = new Set<string>();
    for (const c of (cg?.coins || []).slice(0, 14)) {
      const code = normalizeBaseCode(c.symbol || '');
      const name = (c.name || '').trim();
      const cgId = (c.id || '').trim().toLowerCase();
      if (!code || !name || !cgId || seen.has(code)) continue;
      seen.add(code);
      out.push({
        symbol: `${code}-EUR`,
        baseCode: code,
        coingeckoId: cgId,
        name: name.slice(0, 120),
        marketCapRank: typeof c.market_cap_rank === 'number' ? c.market_cap_rank : null,
        provider: 'CoinGecko',
      });
    }
    if (out.length > 0) return out;
  } catch {
    // Fallback to Yahoo / Kraken search below
  }

  try {
    const y = await fetchJsonWithTimeout<{
      quotes?: Array<{
        symbol?: string;
        shortname?: string;
        longname?: string;
        quoteType?: string;
      }>;
    }>(
      `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=15&newsCount=0`,
      7000
    );
    const out: CryptoSearchCandidate[] = [];
    const seen = new Set<string>();
    for (const row of y?.quotes || []) {
      if (row.quoteType !== 'CRYPTOCURRENCY' || !row.symbol) continue;
      const baseCode = normalizeBaseCode(row.symbol);
      if (!baseCode || seen.has(baseCode)) continue;
      seen.add(baseCode);
      out.push({
        symbol: `${baseCode}-EUR`,
        baseCode,
        coingeckoId: KNOWN_COINGECKO_IDS[baseCode] || '',
        name: (row.longname || row.shortname || baseCode).slice(0, 120),
        marketCapRank: null,
        provider: 'Yahoo Finance',
      });
    }
    if (out.length > 0) return out;
  } catch {
    // Fallback to Kraken pairs
  }

  try {
    const idx = await getKrakenPairIndex();
    const upperQ = q.toUpperCase();
    const out: CryptoSearchCandidate[] = [];
    const seen = new Set<string>();
    for (const [base, meta] of [...idx.byBaseEur.entries(), ...idx.byBaseUsd.entries()]) {
      if (seen.has(base)) continue;
      if (base.includes(upperQ) || meta.altname.includes(upperQ)) {
        seen.add(base);
        out.push({
          symbol: `${base}-EUR`,
          baseCode: base,
          coingeckoId: KNOWN_COINGECKO_IDS[base] || '',
          name: base,
          marketCapRank: null,
          provider: 'Kraken',
        });
        if (out.length >= 12) break;
      }
    }
    return out;
  } catch {
    return [];
  }
}

export async function fetchTopCryptoAssets(
  limit = 60,
  page = 1
): Promise<CryptoSearchCandidate[]> {
  const perPage = Math.max(10, Math.min(100, Math.round(limit)));
  const pageNum = Math.max(1, Math.min(5, Math.round(page)));

  try {
    const rows = await fetchJsonWithTimeout<
      Array<{
        id?: string;
        symbol?: string;
        name?: string;
        market_cap_rank?: number | null;
      }>
    >(
      `https://api.coingecko.com/api/v3/coins/markets?vs_currency=eur&order=market_cap_desc&per_page=${perPage}&page=${pageNum}&sparkline=false`,
      9000
    );
    const out: CryptoSearchCandidate[] = [];
    const seen = new Set<string>();
    for (const c of rows || []) {
      const code = normalizeBaseCode(c.symbol || '');
      const name = (c.name || '').trim();
      const cgId = (c.id || '').trim().toLowerCase();
      if (!code || !name || !cgId || seen.has(code)) continue;
      seen.add(code);
      out.push({
        symbol: `${code}-EUR`,
        baseCode: code,
        coingeckoId: cgId,
        name: name.slice(0, 120),
        marketCapRank: typeof c.market_cap_rank === 'number' ? c.market_cap_rank : null,
        provider: 'CoinGecko Top',
      });
    }
    if (out.length > 0) return out;
  } catch {
    // Fallback to curated known map + Kraken EUR pairs
  }

  try {
    const idx = await getKrakenPairIndex();
    const out: CryptoSearchCandidate[] = [];
    const seen = new Set<string>();
    for (const [base, cgId] of Object.entries(KNOWN_COINGECKO_IDS)) {
      if (seen.has(base)) continue;
      seen.add(base);
      out.push({
        symbol: `${base}-EUR`,
        baseCode: base,
        coingeckoId: cgId,
        name: base,
        marketCapRank: null,
        provider: 'Catalogo Fallback',
      });
    }
    for (const [base] of idx.byBaseEur.entries()) {
      if (seen.has(base)) continue;
      seen.add(base);
      out.push({
        symbol: `${base}-EUR`,
        baseCode: base,
        coingeckoId: KNOWN_COINGECKO_IDS[base] || '',
        name: base,
        marketCapRank: null,
        provider: 'Kraken EUR',
      });
      if (out.length >= perPage) break;
    }
    return out.slice(0, perPage);
  } catch {
    return Object.entries(KNOWN_COINGECKO_IDS)
      .slice(0, perPage)
      .map(([base, cgId]) => ({
        symbol: `${base}-EUR`,
        baseCode: base,
        coingeckoId: cgId,
        name: base,
        marketCapRank: null,
        provider: 'Mappa Integrata',
      }));
  }
}
