export type MarketProviderPreference = 'AUTO' | 'YAHOO' | 'TWELVEDATA' | 'ALPHAVANTAGE';

export interface ProviderQuoteResult {
  symbol: string;
  resolvedSymbol?: string;
  ok: boolean;
  price?: number;
  previousClose?: number;
  changePct?: number;
  currency?: 'EUR' | 'USD' | 'GBP' | 'CHF' | 'DKK';
  marketState?: string;
  isDelayed?: boolean;
  priceDate?: string;
  exchangeName?: string;
  provider: string;
  error?: string;
}

export interface ProductSearchCandidate {
  name: string;
  ticker: string;
  isin: string;
  assetType: 'ETF' | 'AZIONE' | 'OBBLIGAZIONE' | 'FONDO' | 'ETC' | 'INDICE';
  currency: 'EUR' | 'USD' | 'GBP' | 'CHF' | 'DKK';
  exchange: string;
  provider: string;
}

const VALID_SYMBOL_REGEX = /^[A-Za-z0-9.\-_:=^\^]{1,24}$/;

const EUROPEAN_EXCHANGE_SUFFIXES = [
  '.MI',
  '.DE',
  '.PA',
  '.AS',
  '.BR',
  '.MC',
  '.SW',
  '.L',
];

const YAHOO_SYMBOL_ALIASES: Record<string, string[]> = {
  'EQAC.DE': ['EQAC.MI', 'EQQB.DE', 'EQQQ.DE', 'EQEU.DE'],
  'EQQB.DE': ['EQAC.MI', 'EQQQ.DE'],
  'VWCE.DE': ['VWCE.MI'],
  'SWDA.DE': ['SWDA.MI', 'EUNL.DE', 'IWDA.AS'],
  'EUNL.DE': ['SWDA.MI', 'IWDA.AS'],
  'CSSPX.DE': ['CSSPX.MI', 'SXR8.DE', 'CSPX.L'],
  'SXR8.DE': ['CSSPX.MI', 'CSPX.L'],
  'EMIM.DE': ['EIMI.MI', 'EMIM.L'],
  'EIMI.DE': ['EIMI.MI', 'EMIM.L'],
  'AGGH.DE': ['AGGH.MI', 'EUNA.DE'],
  'EUNA.DE': ['AGGH.MI', 'AGGH.DE'],
};

export function getYahooSymbolCandidates(symbol: string): string[] {
  const upper = symbol.trim().toUpperCase();
  const list: string[] = [upper];
  const aliases = YAHOO_SYMBOL_ALIASES[upper] || [];
  list.push(...aliases);

  const dotIdx = upper.lastIndexOf('.');
  if (dotIdx > 0 && !upper.includes('=') && !upper.startsWith('^')) {
    const root = upper.slice(0, dotIdx);
    const currentSuffix = upper.slice(dotIdx);
    if (/^[A-Z0-9]{1,8}$/.test(root) && /^\.[A-Z]{1,3}$/.test(currentSuffix)) {
      for (const suffix of EUROPEAN_EXCHANGE_SUFFIXES) {
        if (suffix !== currentSuffix) {
          list.push(`${root}${suffix}`);
        }
      }
    }
  }

  return Array.from(new Set(list));
}

async function discoverYahooFallbackCandidates(
  symbol: string,
  alreadyTried: Set<string>
): Promise<string[]> {
  const upper = symbol.trim().toUpperCase();
  if (upper.includes('=') || upper.startsWith('^')) return [];
  const dotIdx = upper.lastIndexOf('.');
  const root = dotIdx > 0 ? upper.slice(0, dotIdx) : upper;
  if (!/^[A-Z0-9]{2,8}$/.test(root)) return [];

  try {
    const yahooUrl = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(
      root
    )}&quotesCount=10&newsCount=0`;
    const resp = await fetchWithTimeout(yahooUrl, {}, 4500);
    if (!resp.ok) return [];
    const data = (await resp.json()) as {
      quotes?: Array<{ symbol?: string; quoteType?: string }>;
    };

    const suffixRank = (sym: string): number => {
      const idx = sym.lastIndexOf('.');
      const sfx = idx > 0 ? sym.slice(idx) : '';
      const pos = EUROPEAN_EXCHANGE_SUFFIXES.indexOf(sfx);
      return pos >= 0 ? pos : 99;
    };

    return (data.quotes || [])
      .filter((q) => {
        if (!q.symbol || !VALID_SYMBOL_REGEX.test(q.symbol)) return false;
        const qt = (q.quoteType || '').toUpperCase();
        if (['OPTION', 'FUTURE', 'CRYPTOCURRENCY'].includes(qt)) return false;
        const candidate = q.symbol.toUpperCase();
        if (alreadyTried.has(candidate)) return false;
        return candidate.startsWith(root.slice(0, 3)) && suffixRank(candidate) < 99;
      })
      .map((q) => q.symbol!.toUpperCase())
      .sort((a, b) => suffixRank(a) - suffixRank(b))
      .slice(0, 3);
  } catch {
    return [];
  }
}

function toIsoDateFromUnix(unixSec?: number): string {
  const date = unixSec ? new Date(unixSec * 1000) : new Date();
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function normalizeCurrency(
  raw?: string
): 'EUR' | 'USD' | 'GBP' | 'CHF' | 'DKK' {
  const up = (raw || 'EUR').toUpperCase();
  if (up === 'USD' || up === 'GBP' || up === 'CHF' || up === 'DKK' || up === 'EUR') {
    return up;
  }
  // London Stock Exchange GBp (pence) -> handled separately when detected
  return 'EUR';
}

function mapYahooQuoteType(
  qt?: string
): 'ETF' | 'AZIONE' | 'OBBLIGAZIONE' | 'FONDO' | 'ETC' | 'INDICE' {
  switch ((qt || '').toUpperCase()) {
    case 'ETF':
      return 'ETF';
    case 'MUTUALFUND':
      return 'FONDO';
    case 'INDEX':
      return 'INDICE';
    default:
      return 'AZIONE';
  }
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = 6500
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; InvestmentLab/1.0)',
        Accept: 'application/json',
        ...(options.headers || {}),
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchYahooQuoteSingle(symbol: string): Promise<ProviderQuoteResult> {
  if (!VALID_SYMBOL_REGEX.test(symbol)) {
    return { symbol, ok: false, provider: 'YAHOO', error: 'Simbolo non valido.' };
  }

  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
    symbol
  )}?interval=1d&range=5d`;

  try {
    const resp = await fetchWithTimeout(url);
    if (resp.status === 429) {
      return {
        symbol,
        ok: false,
        provider: 'YAHOO',
        error: 'Limite richieste Yahoo Finance raggiunto (429).',
      };
    }
    if (!resp.ok) {
      return {
        symbol,
        ok: false,
        provider: 'YAHOO',
        error: `Risposta HTTP ${resp.status} da Yahoo Finance.`,
      };
    }

    const data = (await resp.json()) as {
      chart?: {
        result?: Array<{
          meta?: {
            currency?: string;
            regularMarketPrice?: number;
            chartPreviousClose?: number;
            previousClose?: number;
            regularMarketTime?: number;
            exchangeName?: string;
            marketState?: string;
          };
        }>;
        error?: { description?: string };
      };
    };

    const meta = data.chart?.result?.[0]?.meta;
    if (!meta || typeof meta.regularMarketPrice !== 'number') {
      return {
        symbol,
        ok: false,
        provider: 'YAHOO',
        error: data.chart?.error?.description || 'Quotazione non trovata su Yahoo Finance.',
      };
    }

    // Handle LSE pence (GBp / GBX) -> GBP
    const rawCurrency = meta.currency || 'EUR';
    const isPence = rawCurrency === 'GBp' || rawCurrency === 'GBX';
    const divisor = isPence ? 100 : 1;

    const price = meta.regularMarketPrice / divisor;
    const prev = (meta.chartPreviousClose ?? meta.previousClose ?? meta.regularMarketPrice) / divisor;
    const changePct = prev > 0 ? ((price - prev) / prev) * 100 : 0;
    const marketState = (meta.marketState || 'CLOSED').toUpperCase();
    const isDelayed = marketState !== 'REGULAR';

    return {
      symbol,
      ok: true,
      price: Number(price.toFixed(4)),
      previousClose: Number(prev.toFixed(4)),
      changePct: Number(changePct.toFixed(2)),
      currency: isPence ? 'GBP' : normalizeCurrency(rawCurrency),
      marketState,
      isDelayed,
      priceDate: toIsoDateFromUnix(meta.regularMarketTime),
      exchangeName: meta.exchangeName || '',
      provider: 'YAHOO',
    };
  } catch (err) {
    return {
      symbol,
      ok: false,
      provider: 'YAHOO',
      error:
        err instanceof Error && err.name === 'AbortError'
          ? 'Timeout connessione Yahoo Finance.'
          : 'Errore di rete verso Yahoo Finance.',
    };
  }
}

export async function fetchYahooQuote(symbol: string): Promise<ProviderQuoteResult> {
  if (!VALID_SYMBOL_REGEX.test(symbol)) {
    return { symbol, ok: false, provider: 'YAHOO', error: 'Simbolo non valido.' };
  }

  const normalizedSymbol = symbol.trim().toUpperCase();
  const candidates = getYahooSymbolCandidates(normalizedSymbol);
  const tried = new Set<string>();
  let lastResult: ProviderQuoteResult = {
    symbol: normalizedSymbol,
    ok: false,
    provider: 'YAHOO',
    error: 'Quotazione non trovata su Yahoo Finance.',
  };

  for (const candidate of candidates) {
    tried.add(candidate);
    const res = await fetchYahooQuoteSingle(candidate);
    if (res.ok) {
      const viaFallback = candidate !== normalizedSymbol;
      return {
        ...res,
        symbol: normalizedSymbol,
        resolvedSymbol: candidate,
        exchangeName: viaFallback
          ? `${res.exchangeName ? `${res.exchangeName} · ` : ''}via ${candidate}`
          : res.exchangeName,
      };
    }
    lastResult = { ...res, symbol: normalizedSymbol };
    if (res.error && res.error.includes('(429)')) {
      return lastResult;
    }
  }

  const discovered = await discoverYahooFallbackCandidates(normalizedSymbol, tried);
  for (const candidate of discovered) {
    const res = await fetchYahooQuoteSingle(candidate);
    if (res.ok) {
      return {
        ...res,
        symbol: normalizedSymbol,
        resolvedSymbol: candidate,
        exchangeName: `${res.exchangeName ? `${res.exchangeName} · ` : ''}via ${candidate}`,
      };
    }
    if (res.error && res.error.includes('(429)')) {
      return { ...res, symbol: normalizedSymbol };
    }
  }

  return lastResult;
}

function toTwelveDataSymbol(symbol: string): string {
  // Twelve Data uses EXCHANGE suffix or bare symbol (e.g. AAPL, VWCE:XETR, ENI:MIL)
  if (symbol === 'EURUSD=X') return 'EUR/USD';
  if (symbol === 'EURGBP=X') return 'EUR/GBP';
  if (symbol === 'EURCHF=X') return 'EUR/CHF';
  if (symbol === 'EURDKK=X') return 'EUR/DKK';
  if (symbol.endsWith('.MI')) return `${symbol.slice(0, -3)}:MIL`;
  if (symbol.endsWith('.DE')) return `${symbol.slice(0, -3)}:XETR`;
  if (symbol.endsWith('.AS')) return `${symbol.slice(0, -3)}:EAMS`;
  if (symbol.endsWith('.PA')) return `${symbol.slice(0, -3)}:EPA`;
  if (symbol.endsWith('.L')) return `${symbol.slice(0, -2)}:LSE`;
  if (symbol.endsWith('.SW')) return `${symbol.slice(0, -3)}:SWX`;
  return symbol;
}

export async function fetchTwelveDataQuote(symbol: string): Promise<ProviderQuoteResult> {
  const apiKey = process.env.TWELVE_DATA_API_KEY;
  if (!apiKey) {
    return {
      symbol,
      ok: false,
      provider: 'TWELVEDATA',
      error: 'Chiave TWELVE_DATA_API_KEY non configurata sul server.',
    };
  }

  const tdSymbol = toTwelveDataSymbol(symbol);
  const url = `https://api.twelvedata.com/quote?symbol=${encodeURIComponent(
    tdSymbol
  )}&apikey=${encodeURIComponent(apiKey)}`;

  try {
    const resp = await fetchWithTimeout(url);
    const data = (await resp.json()) as {
      status?: string;
      message?: string;
      close?: string;
      previous_close?: string;
      percent_change?: string;
      currency?: string;
      exchange?: string;
      datetime?: string;
      is_market_open?: boolean;
    };

    if (!resp.ok || data.status === 'error' || !data.close) {
      return {
        symbol,
        ok: false,
        provider: 'TWELVEDATA',
        error: data.message || `Errore Twelve Data (${resp.status}).`,
      };
    }

    const price = parseFloat(data.close);
    const previousClose = parseFloat(data.previous_close || data.close);
    const changePct = parseFloat(data.percent_change || '0');
    const dateStr =
      data.datetime && /^\d{4}-\d{2}-\d{2}/.test(data.datetime)
        ? data.datetime.slice(0, 10)
        : toIsoDateFromUnix();

    return {
      symbol,
      ok: true,
      price,
      previousClose,
      changePct: Number.isFinite(changePct) ? changePct : 0,
      currency: normalizeCurrency(data.currency),
      marketState: data.is_market_open ? 'REGULAR' : 'CLOSED',
      isDelayed: true,
      priceDate: dateStr,
      exchangeName: data.exchange || '',
      provider: 'TWELVEDATA',
    };
  } catch {
    return {
      symbol,
      ok: false,
      provider: 'TWELVEDATA',
      error: 'Errore di rete verso Twelve Data.',
    };
  }
}

export async function fetchAlphaVantageQuote(symbol: string): Promise<ProviderQuoteResult> {
  const apiKey = process.env.ALPHA_VANTAGE_API_KEY;
  if (!apiKey) {
    return {
      symbol,
      ok: false,
      provider: 'ALPHAVANTAGE',
      error: 'Chiave ALPHA_VANTAGE_API_KEY non configurata sul server.',
    };
  }

  const url = `https://www.alphavantage.co/query?function=GLOBAL_QUOTE&symbol=${encodeURIComponent(
    symbol
  )}&apikey=${encodeURIComponent(apiKey)}`;

  try {
    const resp = await fetchWithTimeout(url);
    const data = (await resp.json()) as {
      Note?: string;
      Information?: string;
      'Global Quote'?: {
        '05. price'?: string;
        '07. latest trading day'?: string;
        '08. previous close'?: string;
        '10. change percent'?: string;
      };
    };

    if (data.Note || data.Information) {
      return {
        symbol,
        ok: false,
        provider: 'ALPHAVANTAGE',
        error: 'Limite gratuito Alpha Vantage raggiunto (25 richieste/giorno).',
      };
    }

    const q = data['Global Quote'];
    if (!q || !q['05. price']) {
      return {
        symbol,
        ok: false,
        provider: 'ALPHAVANTAGE',
        error: 'Simbolo non disponibile su Alpha Vantage.',
      };
    }

    const price = parseFloat(q['05. price']);
    const previousClose = parseFloat(q['08. previous close'] || q['05. price']);
    const pctRaw = (q['10. change percent'] || '0').replace('%', '');
    const changePct = parseFloat(pctRaw);

    return {
      symbol,
      ok: true,
      price,
      previousClose,
      changePct: Number.isFinite(changePct) ? changePct : 0,
      currency: symbol.endsWith('.MI') || symbol.endsWith('.DE') ? 'EUR' : 'USD',
      marketState: 'CLOSED',
      isDelayed: true,
      priceDate: q['07. latest trading day'] || toIsoDateFromUnix(),
      exchangeName: '',
      provider: 'ALPHAVANTAGE',
    };
  } catch {
    return {
      symbol,
      ok: false,
      provider: 'ALPHAVANTAGE',
      error: 'Errore di rete verso Alpha Vantage.',
    };
  }
}

export async function fetchQuoteWithFallback(
  symbol: string,
  preference: MarketProviderPreference
): Promise<ProviderQuoteResult> {
  if (preference === 'TWELVEDATA') {
    const td = await fetchTwelveDataQuote(symbol);
    if (td.ok) return td;
    return td;
  }
  if (preference === 'ALPHAVANTAGE') {
    return fetchAlphaVantageQuote(symbol);
  }
  if (preference === 'YAHOO') {
    return fetchYahooQuote(symbol);
  }

  // AUTO mode: Yahoo primary, optional Twelve Data fallback if configured
  const yahoo = await fetchYahooQuote(symbol);
  if (yahoo.ok) return yahoo;

  if (process.env.TWELVE_DATA_API_KEY) {
    const td = await fetchTwelveDataQuote(symbol);
    if (td.ok) return td;
  }
  if (process.env.ALPHA_VANTAGE_API_KEY) {
    const av = await fetchAlphaVantageQuote(symbol);
    if (av.ok) return av;
  }
  return yahoo;
}

export async function searchMarketProducts(
  queryStr: string
): Promise<ProductSearchCandidate[]> {
  const clean = queryStr.trim();
  if (!clean) return [];

  const isIsin = /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/i.test(clean);
  const candidates: ProductSearchCandidate[] = [];
  const seenTickers = new Set<string>();

  // 1) Yahoo Finance search works for names, tickers, and most ISINs
  try {
    const yahooUrl = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(
      clean
    )}&quotesCount=10&newsCount=0`;
    const resp = await fetchWithTimeout(yahooUrl);
    if (resp.ok) {
      const data = (await resp.json()) as {
        quotes?: Array<{
          symbol?: string;
          shortname?: string;
          longname?: string;
          quoteType?: string;
          exchDisp?: string;
          exchange?: string;
        }>;
      };
      for (const q of data.quotes || []) {
        if (!q.symbol || !VALID_SYMBOL_REGEX.test(q.symbol)) continue;
        if (seenTickers.has(q.symbol)) continue;
        // Skip derivatives / options / futures
        if (['OPTION', 'FUTURE', 'CRYPTOCURRENCY'].includes((q.quoteType || '').toUpperCase())) {
          continue;
        }
        seenTickers.add(q.symbol);

        const sym = q.symbol.toUpperCase();
        const inferredCurrency: 'EUR' | 'USD' | 'GBP' | 'CHF' | 'DKK' =
          sym.endsWith('.MI') ||
          sym.endsWith('.DE') ||
          sym.endsWith('.AS') ||
          sym.endsWith('.PA') ||
          sym.endsWith('.MC')
            ? 'EUR'
            : sym.endsWith('.L')
              ? 'GBP'
              : sym.endsWith('.SW')
                ? 'CHF'
                : sym.endsWith('.CO')
                  ? 'DKK'
                  : 'USD';

        candidates.push({
          name: (q.longname || q.shortname || sym).slice(0, 140),
          ticker: sym,
          isin: isIsin ? clean.toUpperCase() : '',
          assetType: mapYahooQuoteType(q.quoteType),
          currency: inferredCurrency,
          exchange: (q.exchDisp || q.exchange || '').slice(0, 60),
          provider: 'YAHOO',
        });
      }
    }
  } catch {
    // Continue to OpenFIGI fallback for ISINs
  }

  // 2) OpenFIGI free ISIN lookup if query is an ISIN and Yahoo returned nothing
  if (isIsin && candidates.length === 0) {
    try {
      const figiResp = await fetchWithTimeout('https://api.openfigi.com/v3/mapping', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify([{ idType: 'ID_ISIN', idValue: clean.toUpperCase() }]),
      });
      if (figiResp.ok) {
        const figiData = (await figiResp.json()) as Array<{
          data?: Array<{
            name?: string;
            ticker?: string;
            exchCode?: string;
            securityType?: string;
          }>;
        }>;
        for (const item of (figiData[0]?.data || []).slice(0, 5)) {
          if (!item.ticker) continue;
          const t = item.ticker.toUpperCase();
          if (seenTickers.has(t)) continue;
          seenTickers.add(t);
          candidates.push({
            name: (item.name || t).slice(0, 140),
            ticker: t,
            isin: clean.toUpperCase(),
            assetType: (item.securityType || '').toUpperCase().includes('ETP') ? 'ETF' : 'AZIONE',
            currency: 'EUR',
            exchange: (item.exchCode || '').slice(0, 60),
            provider: 'OPENFIGI',
          });
        }
      }
    } catch {
      // Ignore OpenFIGI failure
    }
  }

  return candidates;
}

export interface HistoricalBarResult {
  date: string;
  close: number;
}

export interface ProviderHistoryResult {
  symbol: string;
  resolvedSymbol?: string;
  ok: boolean;
  currency?: 'EUR' | 'USD' | 'GBP' | 'CHF' | 'DKK';
  bars: HistoricalBarResult[];
  provider: string;
  error?: string;
}

function parseIsoDateToUnixStart(isoDate: string): number {
  const [y, m, d] = isoDate.split('-').map((v) => parseInt(v, 10));
  return Math.floor(Date.UTC(y, m - 1, d, 0, 0, 0) / 1000);
}

function parseIsoDateToUnixEnd(isoDate: string): number {
  const [y, m, d] = isoDate.split('-').map((v) => parseInt(v, 10));
  return Math.floor(Date.UTC(y, m - 1, d, 23, 59, 59) / 1000) + 86400;
}

async function fetchYahooHistorySingle(
  symbol: string,
  fromDate: string,
  toDate: string
): Promise<ProviderHistoryResult> {
  if (!VALID_SYMBOL_REGEX.test(symbol)) {
    return { symbol, ok: false, bars: [], provider: 'YAHOO', error: 'Simbolo non valido.' };
  }

  const period1 = parseIsoDateToUnixStart(fromDate);
  const period2 = parseIsoDateToUnixEnd(toDate);
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
    symbol
  )}?interval=1d&period1=${period1}&period2=${period2}`;

  try {
    const resp = await fetchWithTimeout(url, {}, 8000);
    if (resp.status === 429) {
      return {
        symbol,
        ok: false,
        bars: [],
        provider: 'YAHOO',
        error: 'Limite richieste Yahoo Finance raggiunto (429).',
      };
    }
    if (!resp.ok) {
      return {
        symbol,
        ok: false,
        bars: [],
        provider: 'YAHOO',
        error: `Risposta HTTP ${resp.status} da Yahoo Finance.`,
      };
    }

    const data = (await resp.json()) as {
      chart?: {
        result?: Array<{
          meta?: {
            currency?: string;
          };
          timestamp?: number[];
          indicators?: {
            quote?: Array<{
              close?: Array<number | null>;
            }>;
          };
        }>;
        error?: { description?: string };
      };
    };

    const result = data.chart?.result?.[0];
    if (!result) {
      return {
        symbol,
        ok: false,
        bars: [],
        provider: 'YAHOO',
        error: data.chart?.error?.description || 'Storico non disponibile su Yahoo Finance.',
      };
    }

    const rawCurrency = result.meta?.currency || 'EUR';
    const isPence = rawCurrency === 'GBp' || rawCurrency === 'GBX';
    const divisor = isPence ? 100 : 1;

    const timestamps = result.timestamp || [];
    const closes = result.indicators?.quote?.[0]?.close || [];
    const byDate = new Map<string, number>();

    for (let i = 0; i < timestamps.length; i++) {
      const ts = timestamps[i];
      const rawClose = closes[i];
      if (typeof ts !== 'number' || typeof rawClose !== 'number' || !Number.isFinite(rawClose)) {
        continue;
      }
      const dateStr = toIsoDateFromUnix(ts);
      if (dateStr < fromDate || dateStr > toDate) continue;
      const adjusted = Number((rawClose / divisor).toFixed(symbol.endsWith('=X') ? 6 : 4));
      if (adjusted >= 0) {
        byDate.set(dateStr, adjusted);
      }
    }

    const bars = Array.from(byDate.entries())
      .sort(([dA], [dB]) => dA.localeCompare(dB))
      .map(([date, close]) => ({ date, close }))
      .slice(-500);

    return {
      symbol,
      ok: true,
      currency: isPence ? 'GBP' : normalizeCurrency(rawCurrency),
      bars,
      provider: 'YAHOO',
    };
  } catch (err) {
    return {
      symbol,
      ok: false,
      bars: [],
      provider: 'YAHOO',
      error:
        err instanceof Error && err.name === 'AbortError'
          ? 'Timeout connessione Yahoo Finance.'
          : 'Errore di rete verso Yahoo Finance.',
    };
  }
}

export async function fetchYahooHistory(
  symbol: string,
  fromDate: string,
  toDate: string
): Promise<ProviderHistoryResult> {
  if (!VALID_SYMBOL_REGEX.test(symbol)) {
    return { symbol, ok: false, bars: [], provider: 'YAHOO', error: 'Simbolo non valido.' };
  }

  const normalizedSymbol = symbol.trim().toUpperCase();
  const candidates = getYahooSymbolCandidates(normalizedSymbol);
  const tried = new Set<string>();
  let lastResult: ProviderHistoryResult = {
    symbol: normalizedSymbol,
    ok: false,
    bars: [],
    provider: 'YAHOO',
    error: 'Storico non disponibile su Yahoo Finance.',
  };

  for (const candidate of candidates) {
    tried.add(candidate);
    const res = await fetchYahooHistorySingle(candidate, fromDate, toDate);
    if (res.ok && res.bars.length > 0) {
      return { ...res, symbol: normalizedSymbol, resolvedSymbol: candidate };
    }
    if (res.ok && !lastResult.ok) {
      lastResult = { ...res, symbol: normalizedSymbol, resolvedSymbol: candidate };
    } else if (!res.ok) {
      lastResult = { ...res, symbol: normalizedSymbol };
    }
    if (res.error && res.error.includes('(429)')) {
      return lastResult;
    }
  }

  const discovered = await discoverYahooFallbackCandidates(normalizedSymbol, tried);
  for (const candidate of discovered) {
    const res = await fetchYahooHistorySingle(candidate, fromDate, toDate);
    if (res.ok && res.bars.length > 0) {
      return { ...res, symbol: normalizedSymbol, resolvedSymbol: candidate };
    }
    if (res.error && res.error.includes('(429)')) {
      return { ...res, symbol: normalizedSymbol };
    }
  }

  return lastResult;
}

export async function fetchTwelveDataHistory(
  symbol: string,
  fromDate: string,
  toDate: string
): Promise<ProviderHistoryResult> {
  const apiKey = process.env.TWELVE_DATA_API_KEY;
  if (!apiKey) {
    return {
      symbol,
      ok: false,
      bars: [],
      provider: 'TWELVEDATA',
      error: 'Chiave TWELVE_DATA_API_KEY non configurata sul server.',
    };
  }

  const tdSymbol = toTwelveDataSymbol(symbol);
  const url = `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(
    tdSymbol
  )}&interval=1day&start_date=${encodeURIComponent(fromDate)}&end_date=${encodeURIComponent(
    toDate
  )}&outputsize=500&apikey=${encodeURIComponent(apiKey)}`;

  try {
    const resp = await fetchWithTimeout(url, {}, 8000);
    const data = (await resp.json()) as {
      status?: string;
      message?: string;
      meta?: { currency?: string };
      values?: Array<{ datetime?: string; close?: string }>;
    };

    if (!resp.ok || data.status === 'error' || !Array.isArray(data.values)) {
      return {
        symbol,
        ok: false,
        bars: [],
        provider: 'TWELVEDATA',
        error: data.message || `Errore Twelve Data (${resp.status}).`,
      };
    }

    const byDate = new Map<string, number>();
    for (const row of data.values) {
      if (!row.datetime || !row.close) continue;
      const dateStr = row.datetime.slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) continue;
      if (dateStr < fromDate || dateStr > toDate) continue;
      const val = parseFloat(row.close);
      if (Number.isFinite(val) && val >= 0) {
        byDate.set(dateStr, Number(val.toFixed(symbol.endsWith('=X') ? 6 : 4)));
      }
    }

    const bars = Array.from(byDate.entries())
      .sort(([dA], [dB]) => dA.localeCompare(dB))
      .map(([date, close]) => ({ date, close }))
      .slice(-500);

    return {
      symbol,
      ok: true,
      currency: normalizeCurrency(data.meta?.currency),
      bars,
      provider: 'TWELVEDATA',
    };
  } catch {
    return {
      symbol,
      ok: false,
      bars: [],
      provider: 'TWELVEDATA',
      error: 'Errore di rete verso Twelve Data.',
    };
  }
}

export async function fetchHistoryWithFallback(
  symbol: string,
  fromDate: string,
  toDate: string,
  preference: MarketProviderPreference
): Promise<ProviderHistoryResult> {
  if (preference === 'TWELVEDATA') {
    return fetchTwelveDataHistory(symbol, fromDate, toDate);
  }
  if (preference === 'YAHOO') {
    return fetchYahooHistory(symbol, fromDate, toDate);
  }

  const yahoo = await fetchYahooHistory(symbol, fromDate, toDate);
  if (yahoo.ok) return yahoo;

  if (process.env.TWELVE_DATA_API_KEY) {
    const td = await fetchTwelveDataHistory(symbol, fromDate, toDate);
    if (td.ok) return td;
  }

  return yahoo;
}
