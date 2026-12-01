import type { CurrencyCode } from '../../src/types/portfolio';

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

let cachedCrumb: { cookie: string; crumb: string; expiresAtMs: number } | null = null;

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

async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = 7500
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

async function getYahooCrumbSession(
  forceRefresh = false
): Promise<{ cookie: string; crumb: string } | null> {
  if (!forceRefresh && cachedCrumb && Date.now() < cachedCrumb.expiresAtMs) {
    return { cookie: cachedCrumb.cookie, crumb: cachedCrumb.crumb };
  }

  try {
    const r1 = await fetchWithTimeout('https://fc.yahoo.com', { redirect: 'manual' }, 5000);
    const setCookie = r1.headers.get('set-cookie') || '';
    const cookie = setCookie.split(';')[0]?.trim() || '';
    if (!cookie) return null;

    const r2 = await fetchWithTimeout(
      'https://query1.finance.yahoo.com/v1/test/getcrumb',
      { headers: { Cookie: cookie } },
      5000
    );
    if (!r2.ok) return null;
    const crumb = (await r2.text()).trim();
    if (!crumb || crumb.includes('<')) return null;

    cachedCrumb = {
      cookie,
      crumb,
      expiresAtMs: Date.now() + 15 * 60 * 1000,
    };
    return { cookie, crumb };
  } catch {
    return null;
  }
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

  let session = await getYahooCrumbSession(false);
  if (!session) {
    return emptyFail('Sessione Yahoo Finance temporaneamente non disponibile.');
  }

  const modules =
    'summaryDetail,defaultKeyStatistics,financialData,calendarEvents,assetProfile,fundProfile,topHoldings';
  const buildUrl = (crumb: string) =>
    `https://query1.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(
      symbol
    )}?modules=${modules}&crumb=${encodeURIComponent(crumb)}`;

  try {
    let resp = await fetchWithTimeout(buildUrl(session.crumb), {
      headers: { Cookie: session.cookie },
    });

    if (resp.status === 401 || resp.status === 403) {
      session = await getYahooCrumbSession(true);
      if (session) {
        resp = await fetchWithTimeout(buildUrl(session.crumb), {
          headers: { Cookie: session.cookie },
        });
      }
    }

    if (resp.status === 429) {
      return emptyFail('Limite richieste Yahoo Finance raggiunto (429).');
    }
    if (!resp.ok) {
      return emptyFail(`Fondamentali non disponibili su Yahoo Finance (${resp.status}).`);
    }

    const payload = (await resp.json()) as {
      quoteSummary?: {
        result?: Array<Record<string, unknown>>;
        error?: { description?: string };
      };
    };

    const res = payload.quoteSummary?.result?.[0];
    if (!res) {
      return emptyFail(
        payload.quoteSummary?.error?.description || 'Nessun dato fondamentale trovato.'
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
    const resp = await fetchWithTimeout(url, {}, 7000);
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

export async function fetchFundamentalsWithFallback(
  symbol: string
): Promise<ProviderFundamentalResult> {
  const yahoo = await fetchYahooFundamentals(symbol);
  if (yahoo.ok) return yahoo;

  const av = await fetchAlphaVantageFundamentals(symbol);
  if (av && av.ok) return av;

  return yahoo;
}
