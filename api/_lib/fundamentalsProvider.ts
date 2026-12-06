import type { CurrencyCode } from '../../src/types/portfolio';
import { getYahooSymbolCandidates } from './marketProviders.js';
import {
  fetchYahooQuoteSummaryJson,
  yahooFetchWithTimeout,
} from './yahooSession.js';

export interface FundamentalTopHolding {
  symbol: string;
  name: string;
  weightPct: number;
}

export interface FundamentalSectorWeight {
  sector: string;
  weightPct: number;
}

export interface ProviderFundamentalResult {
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

const VALID_SYMBOL_REGEX = /^[A-Za-z0-9.\-_:=^\^]{1,24}$/;

const SECTOR_LABELS_IT: Record<string, string> = {
  technology: 'Tecnologia',
  financial_services: 'Servizi Finanziari',
  healthcare: 'Sanità',
  consumer_cyclical: 'Consumi Ciclici',
  consumer_defensive: 'Consumi Difensivi',
  industrials: 'Industria',
  communication_services: 'Comunicazioni',
  energy: 'Energia',
  basic_materials: 'Materie Prime',
  realestate: 'Immobiliare',
  utilities: 'Servizi Pubblici',
};

function normalizeCurrency(raw?: string): CurrencyCode {
  const up = (raw || 'EUR').toUpperCase();
  if (up === 'USD' || up === 'GBP' || up === 'CHF' || up === 'DKK' || up === 'EUR') {
    return up;
  }
  return 'EUR';
}

function asFiniteNumber(val: unknown, min = -1e14, max = 1e14): number | null {
  if (typeof val !== 'number' || !Number.isFinite(val)) return null;
  if (val < min || val > max) return null;
  return val;
}

function roundOrNull(val: number | null, decimals = 2): number | null {
  if (val === null) return null;
  return Number(val.toFixed(decimals));
}

export async function fetchYahooFundamentals(
  symbol: string
): Promise<ProviderFundamentalResult> {
  const emptyFail = (error: string): ProviderFundamentalResult => ({
    symbol,
    ok: false,
    currency: 'EUR',
    provider: 'YAHOO',
    peTrailing: null,
    peForward: null,
    pbRatio: null,
    roePct: null,
    profitMarginPct: null,
    operatingMarginPct: null,
    debtToEbitda: null,
    revenueGrowthPct: null,
    earningsGrowthPct: null,
    dividendYieldPct: null,
    marketCap: null,
    nextEarningsDate: '',
    sector: '',
    industry: '',
    country: '',
    fundFamily: '',
    fundCategory: '',
    terPct: null,
    totalAssets: null,
    topHoldings: [],
    sectorWeights: [],
    error,
  });

  if (!VALID_SYMBOL_REGEX.test(symbol)) {
    return emptyFail('Simbolo non valido.');
  }

  const modules =
    'summaryDetail,defaultKeyStatistics,financialData,calendarEvents,assetProfile,fundProfile,topHoldings';

  try {
    const candidates = getYahooSymbolCandidates(symbol);
    let summaryResp = await fetchYahooQuoteSummaryJson(candidates[0], modules);
    for (let i = 1; i < candidates.length; i++) {
      const hasResult = Boolean(summaryResp.ok && summaryResp.payload?.quoteSummary?.result?.[0]);
      if (hasResult) break;
      if (summaryResp.errorReason && summaryResp.errorReason.includes('(429)')) break;
      summaryResp = await fetchYahooQuoteSummaryJson(candidates[i], modules);
    }

    if (!summaryResp.ok || !summaryResp.payload) {
      return emptyFail(
        summaryResp.errorReason || 'Fondamentali non disponibili su Yahoo Finance.'
      );
    }

    const res = summaryResp.payload.quoteSummary?.result?.[0];
    if (!res) {
      return emptyFail(
        summaryResp.payload.quoteSummary?.error?.description ||
          'Nessun dato fondamentale trovato.'
      );
    }

    const summaryDetail = (res.summaryDetail || {}) as Record<string, { raw?: number }>;
    const keyStats = (res.defaultKeyStatistics || {}) as Record<string, { raw?: number }>;
    const finData = (res.financialData || {}) as Record<string, { raw?: number }>;
    const assetProfile = (res.assetProfile || {}) as {
      sector?: string;
      industry?: string;
      country?: string;
    };
    const calendarEvents = (res.calendarEvents || {}) as {
      earnings?: { earningsDate?: Array<{ fmt?: string }> };
    };
    const fundProfile = (res.fundProfile || {}) as {
      family?: string;
      categoryName?: string;
      legalType?: string;
      feesExpensesInvestment?: {
        annualReportExpenseRatio?: { raw?: number };
        netExpRatio?: { raw?: number };
      };
    };
    const topHoldingsObj = (res.topHoldings || {}) as {
      holdings?: Array<{
        symbol?: string;
        holdingName?: string;
        holdingPercent?: { raw?: number };
      }>;
      sectorWeightings?: Array<Record<string, { raw?: number }>>;
    };

    const rawCurrency =
      ((res.summaryDetail as { currency?: string } | undefined)?.currency as string) ||
      ((res.financialData as { financialCurrency?: string } | undefined)?.financialCurrency as string) ||
      'EUR';
    const currency = normalizeCurrency(rawCurrency);

    const totalDebt = asFiniteNumber(finData.totalDebt?.raw, 0);
    const ebitda = asFiniteNumber(finData.ebitda?.raw);
    const debtToEbitda =
      totalDebt !== null && ebitda !== null && ebitda > 0
        ? roundOrNull(totalDebt / ebitda, 2)
        : null;

    const divRaw =
      asFiniteNumber(summaryDetail.dividendYield?.raw, 0, 1) ??
      asFiniteNumber(summaryDetail.yield?.raw, 0, 1) ??
      asFiniteNumber(summaryDetail.trailingAnnualDividendYield?.raw, 0, 1);

    const expRatioRaw =
      asFiniteNumber(fundProfile.feesExpensesInvestment?.annualReportExpenseRatio?.raw, 0, 0.15) ??
      asFiniteNumber(fundProfile.feesExpensesInvestment?.netExpRatio?.raw, 0, 0.15);

    const holdings: FundamentalTopHolding[] = [];
    for (const h of (topHoldingsObj.holdings || []).slice(0, 12)) {
      const name = (h.holdingName || h.symbol || '').trim().slice(0, 120);
      const pct = asFiniteNumber(h.holdingPercent?.raw, 0, 1);
      if (!name || pct === null) continue;
      holdings.push({
        symbol: (h.symbol || '').trim().slice(0, 24),
        name,
        weightPct: Number((pct * 100).toFixed(2)),
      });
    }

    const sectorWeights: FundamentalSectorWeight[] = [];
    for (const entry of (topHoldingsObj.sectorWeightings || []).slice(0, 12)) {
      const keys = Object.keys(entry);
      if (keys.length === 0) continue;
      const rawKey = keys[0];
      const pct = asFiniteNumber(entry[rawKey]?.raw, 0, 1);
      if (pct === null || pct <= 0) continue;
      const label = (SECTOR_LABELS_IT[rawKey] || rawKey).slice(0, 60);
      sectorWeights.push({
        sector: label,
        weightPct: Number((pct * 100).toFixed(2)),
      });
    }
    sectorWeights.sort((a, b) => b.weightPct - a.weightPct);

    const peTrailing = roundOrNull(asFiniteNumber(summaryDetail.trailingPE?.raw, -10000, 100000));
    const peForward = roundOrNull(
      asFiniteNumber(summaryDetail.forwardPE?.raw ?? keyStats.forwardPE?.raw, -10000, 100000)
    );
    const pbRatio = roundOrNull(asFiniteNumber(keyStats.priceToBook?.raw, -1000, 10000));
    const roeRaw = asFiniteNumber(finData.returnOnEquity?.raw, -100, 1000);
    const profitMarginRaw = asFiniteNumber(finData.profitMargins?.raw, -10, 10);
    const opMarginRaw = asFiniteNumber(finData.operatingMargins?.raw, -10, 10);
    const revGrowthRaw = asFiniteNumber(finData.revenueGrowth?.raw, -10, 1000);
    const earnGrowthRaw = asFiniteNumber(finData.earningsGrowth?.raw, -10, 1000);
    const marketCap = asFiniteNumber(summaryDetail.marketCap?.raw, 0, 1e14);
    const totalAssets = asFiniteNumber(
      summaryDetail.totalAssets?.raw ?? keyStats.totalAssets?.raw,
      0,
      1e14
    );

    const nextEarningsDate = (calendarEvents.earnings?.earningsDate?.[0]?.fmt || '')
      .trim()
      .slice(0, 20);

    return {
      symbol,
      ok: true,
      currency,
      provider: 'YAHOO',
      peTrailing,
      peForward,
      pbRatio,
      roePct: roeRaw !== null ? roundOrNull(roeRaw * 100, 2) : null,
      profitMarginPct: profitMarginRaw !== null ? roundOrNull(profitMarginRaw * 100, 2) : null,
      operatingMarginPct: opMarginRaw !== null ? roundOrNull(opMarginRaw * 100, 2) : null,
      debtToEbitda,
      revenueGrowthPct: revGrowthRaw !== null ? roundOrNull(revGrowthRaw * 100, 2) : null,
      earningsGrowthPct: earnGrowthRaw !== null ? roundOrNull(earnGrowthRaw * 100, 2) : null,
      dividendYieldPct: divRaw !== null ? roundOrNull(divRaw * 100, 2) : null,
      marketCap,
      nextEarningsDate,
      sector: (assetProfile.sector || '').trim().slice(0, 80),
      industry: (assetProfile.industry || '').trim().slice(0, 80),
      country: (assetProfile.country || '').trim().slice(0, 60),
      fundFamily: (fundProfile.family || '').trim().slice(0, 100),
      fundCategory: (fundProfile.categoryName || fundProfile.legalType || '').trim().slice(0, 100),
      terPct: expRatioRaw !== null ? roundOrNull(expRatioRaw * 100, 2) : null,
      totalAssets,
      topHoldings: holdings,
      sectorWeights,
    };
  } catch (err) {
    return emptyFail(
      err instanceof Error && err.name === 'AbortError'
        ? 'Timeout connessione Yahoo Finance.'
        : 'Errore di rete verso Yahoo Finance.'
    );
  }
}

export async function fetchAlphaVantageFundamentals(
  symbol: string
): Promise<ProviderFundamentalResult | null> {
  const apiKey = process.env.ALPHA_VANTAGE_API_KEY;
  if (!apiKey || symbol.includes('.') || symbol.startsWith('^')) return null;

  try {
    const url = `https://www.alphavantage.co/query?function=OVERVIEW&symbol=${encodeURIComponent(
      symbol
    )}&apikey=${encodeURIComponent(apiKey)}`;
    const resp = await yahooFetchWithTimeout(url, {}, 7000);
    if (!resp.ok) return null;
    const data = (await resp.json()) as Record<string, string>;
    if (!data.Symbol) return null;

    const num = (k: string, mult = 1): number | null => {
      const v = parseFloat(data[k] || '');
      return Number.isFinite(v) ? Number((v * mult).toFixed(2)) : null;
    };

    return {
      symbol,
      ok: true,
      currency: normalizeCurrency(data.Currency),
      provider: 'ALPHAVANTAGE',
      peTrailing: num('TrailingPE'),
      peForward: num('ForwardPE'),
      pbRatio: num('PriceToBookRatio'),
      roePct: num('ReturnOnEquityTTM', 100),
      profitMarginPct: num('ProfitMargin', 100),
      operatingMarginPct: num('OperatingMarginTTM', 100),
      debtToEbitda: null,
      revenueGrowthPct: num('QuarterlyRevenueGrowthYOY', 100),
      earningsGrowthPct: num('QuarterlyEarningsGrowthYOY', 100),
      dividendYieldPct: num('DividendYield', 100),
      marketCap: num('MarketCapitalization'),
      nextEarningsDate: '',
      sector: (data.Sector || '').slice(0, 80),
      industry: (data.Industry || '').slice(0, 80),
      country: (data.Country || '').slice(0, 60),
      fundFamily: '',
      fundCategory: '',
      terPct: null,
      totalAssets: null,
      topHoldings: [],
      sectorWeights: [],
    };
  } catch {
    return null;
  }
}

const KNOWN_ISSUERS = [
  'iShares',
  'Vanguard',
  'Invesco',
  'Amundi',
  'Xtrackers',
  'SPDR',
  'WisdomTree',
  'Franklin',
  'Fidelity',
  'UBS',
  'HSBC',
  'Lyxor',
  'JPMorgan',
];

function inferIssuerFromName(name: string): string {
  const lower = name.toLowerCase();
  for (const issuer of KNOWN_ISSUERS) {
    if (lower.startsWith(issuer.toLowerCase())) {
      return issuer;
    }
  }
  return '';
}

function extractLatestTimeseriesPoint(
  seriesList: Array<Record<string, unknown>>,
  typeName: string
): number | null {
  const entry = seriesList.find((item) => {
    const meta = item.meta as { type?: string[] } | undefined;
    return Array.isArray(meta?.type) && meta.type.includes(typeName);
  });
  if (!entry) return null;
  const rawArr = entry[typeName];
  if (!Array.isArray(rawArr) || rawArr.length === 0) return null;
  for (let i = rawArr.length - 1; i >= 0; i--) {
    const pt = rawArr[i] as { reportedValue?: { raw?: number } } | null;
    const v = pt?.reportedValue?.raw;
    if (typeof v === 'number' && Number.isFinite(v)) {
      return v;
    }
  }
  return null;
}

function extractLastTwoTimeseriesPoints(
  seriesList: Array<Record<string, unknown>>,
  typeName: string
): [number | null, number | null] {
  const entry = seriesList.find((item) => {
    const meta = item.meta as { type?: string[] } | undefined;
    return Array.isArray(meta?.type) && meta.type.includes(typeName);
  });
  if (!entry) return [null, null];
  const rawArr = entry[typeName];
  if (!Array.isArray(rawArr)) return [null, null];
  const vals: number[] = [];
  for (let i = rawArr.length - 1; i >= 0 && vals.length < 2; i--) {
    const pt = rawArr[i] as { reportedValue?: { raw?: number } } | null;
    const v = pt?.reportedValue?.raw;
    if (typeof v === 'number' && Number.isFinite(v)) {
      vals.push(v);
    }
  }
  return [vals[0] ?? null, vals[1] ?? null];
}

async function fetchYahooCookielessFundamentals(
  symbol: string
): Promise<ProviderFundamentalResult | null> {
  try {
    const searchUrl = `https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(
      symbol
    )}&quotesCount=5&newsCount=0`;
    const chartUrl = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
      symbol
    )}?interval=1d&range=5d`;

    const [searchResp, chartResp] = await Promise.all([
      yahooFetchWithTimeout(searchUrl, {}, 6000).catch(() => null),
      yahooFetchWithTimeout(chartUrl, {}, 6000).catch(() => null),
    ]);

    interface SearchQuoteMeta {
      symbol?: string;
      quoteType?: string;
      typeDisp?: string;
      shortname?: string;
      longname?: string;
      sector?: string;
      sectorDisp?: string;
      industry?: string;
      industryDisp?: string;
    }

    let matchedQuote: SearchQuoteMeta | null = null;

    if (searchResp && searchResp.ok) {
      const sJson = (await searchResp.json().catch(() => null)) as {
        quotes?: SearchQuoteMeta[];
      } | null;
      const quotes = Array.isArray(sJson?.quotes) ? sJson.quotes : [];
      matchedQuote =
        quotes.find(
          (q) => q && typeof q.symbol === 'string' && q.symbol.toUpperCase() === symbol.toUpperCase()
        ) ||
        quotes[0] ||
        null;
    }

    let chartCurrency: string | undefined;
    let chartInstrumentType: string | undefined;
    if (chartResp && chartResp.ok) {
      const cJson = (await chartResp.json().catch(() => null)) as {
        chart?: {
          result?: Array<{
            meta?: { currency?: string; instrumentType?: string };
          }>;
        };
      } | null;
      const meta = cJson?.chart?.result?.[0]?.meta;
      chartCurrency = meta?.currency;
      chartInstrumentType = meta?.instrumentType;
    }

    if (!matchedQuote && !chartInstrumentType) {
      return null;
    }

    const quoteType = (
      matchedQuote?.quoteType ||
      chartInstrumentType ||
      ''
    ).toUpperCase();
    const displayName = matchedQuote?.longname || matchedQuote?.shortname || '';
    const currency = normalizeCurrency(
      chartCurrency === 'GBp' || chartCurrency === 'GBX' ? 'GBP' : chartCurrency
    );

    let peTrailing: number | null = null;
    let peForward: number | null = null;
    let pbRatio: number | null = null;
    let profitMarginPct: number | null = null;
    let operatingMarginPct: number | null = null;
    let debtToEbitda: number | null = null;
    let revenueGrowthPct: number | null = null;
    let earningsGrowthPct: number | null = null;
    let marketCap: number | null = null;

    if (quoteType === 'EQUITY') {
      const nowSec = Math.floor(Date.now() / 1000);
      const twoYearsAgoSec = nowSec - 800 * 86400;
      const tsTypes =
        'trailingMarketCap,trailingPeRatio,forwardPeRatio,trailingPbRatio,annualTotalRevenue,annualNetIncome,annualOperatingIncome,annualTotalDebt,annualEBITDA';
      const tsUrl = `https://query1.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/${encodeURIComponent(
        symbol
      )}?type=${tsTypes}&period1=${twoYearsAgoSec}&period2=${nowSec}`;

      const tsResp = await yahooFetchWithTimeout(tsUrl, {}, 6500).catch(() => null);
      if (tsResp && tsResp.ok) {
        const tsJson = (await tsResp.json().catch(() => null)) as {
          timeseries?: { result?: Array<Record<string, unknown>> };
        } | null;
        const seriesList = Array.isArray(tsJson?.timeseries?.result)
          ? tsJson.timeseries.result
          : [];

        marketCap = asFiniteNumber(
          extractLatestTimeseriesPoint(seriesList, 'trailingMarketCap'),
          0,
          1e14
        );
        peTrailing = roundOrNull(
          asFiniteNumber(
            extractLatestTimeseriesPoint(seriesList, 'trailingPeRatio'),
            -10000,
            100000
          )
        );
        peForward = roundOrNull(
          asFiniteNumber(
            extractLatestTimeseriesPoint(seriesList, 'forwardPeRatio'),
            -10000,
            100000
          )
        );
        pbRatio = roundOrNull(
          asFiniteNumber(
            extractLatestTimeseriesPoint(seriesList, 'trailingPbRatio'),
            -1000,
            10000
          )
        );

        const [revLatest, revPrev] = extractLastTwoTimeseriesPoints(
          seriesList,
          'annualTotalRevenue'
        );
        const [niLatest, niPrev] = extractLastTwoTimeseriesPoints(
          seriesList,
          'annualNetIncome'
        );
        const opIncLatest = extractLatestTimeseriesPoint(
          seriesList,
          'annualOperatingIncome'
        );
        const debtLatest = extractLatestTimeseriesPoint(seriesList, 'annualTotalDebt');
        const ebitdaLatest = extractLatestTimeseriesPoint(seriesList, 'annualEBITDA');

        if (revLatest && revLatest > 0 && niLatest !== null) {
          profitMarginPct = roundOrNull((niLatest / revLatest) * 100, 2);
        }
        if (revLatest && revLatest > 0 && opIncLatest !== null) {
          operatingMarginPct = roundOrNull((opIncLatest / revLatest) * 100, 2);
        }
        if (debtLatest !== null && ebitdaLatest && ebitdaLatest > 0) {
          debtToEbitda = roundOrNull(debtLatest / ebitdaLatest, 2);
        }
        if (revLatest !== null && revPrev && revPrev > 0) {
          revenueGrowthPct = roundOrNull(((revLatest - revPrev) / revPrev) * 100, 2);
        }
        if (niLatest !== null && niPrev && Math.abs(niPrev) > 0) {
          earningsGrowthPct = roundOrNull(
            ((niLatest - niPrev) / Math.abs(niPrev)) * 100,
            2
          );
        }
      }
    }

    return {
      symbol,
      ok: true,
      currency,
      provider: 'YAHOO_META',
      peTrailing,
      peForward,
      pbRatio,
      roePct: null,
      profitMarginPct,
      operatingMarginPct,
      debtToEbitda,
      revenueGrowthPct,
      earningsGrowthPct,
      dividendYieldPct: null,
      marketCap,
      nextEarningsDate: '',
      sector: (matchedQuote?.sectorDisp || matchedQuote?.sector || '').slice(0, 80),
      industry: (matchedQuote?.industryDisp || matchedQuote?.industry || '').slice(0, 80),
      country: '',
      fundFamily:
        quoteType === 'ETF' || quoteType === 'MUTUALFUND'
          ? inferIssuerFromName(displayName)
          : '',
      fundCategory:
        quoteType === 'ETF' || quoteType === 'MUTUALFUND'
          ? (matchedQuote?.typeDisp || quoteType).slice(0, 100)
          : '',
      terPct: null,
      totalAssets: null,
      topHoldings: [],
      sectorWeights: [],
    };
  } catch {
    return null;
  }
}

const YAHOO_FUNDAMENTAL_ALIASES: Record<string, string[]> = {
  'EQAC.DE': ['EQAC.MI', 'EQQB.DE'],
};

export async function fetchFundamentalsWithFallback(
  symbol: string
): Promise<ProviderFundamentalResult> {
  const yahoo = await fetchYahooFundamentals(symbol);
  if (yahoo.ok) return yahoo;

  const av = await fetchAlphaVantageFundamentals(symbol);
  if (av && av.ok) return av;

  const cookieless = await fetchYahooCookielessFundamentals(symbol);
  if (cookieless && cookieless.ok) return cookieless;

  const aliases = YAHOO_FUNDAMENTAL_ALIASES[symbol.toUpperCase()] || [];
  for (const alias of aliases) {
    const aliasYahoo = await fetchYahooFundamentals(alias);
    if (aliasYahoo.ok) return { ...aliasYahoo, symbol };

    const aliasCookieless = await fetchYahooCookielessFundamentals(alias);
    if (aliasCookieless && aliasCookieless.ok) return { ...aliasCookieless, symbol };
  }

  return yahoo;
}
