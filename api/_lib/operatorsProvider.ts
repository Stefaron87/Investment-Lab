import { GoogleGenAI } from '@google/genai';
import type {
  OperatorCoverageStatus,
  OperatorInsiderTradeItem,
  OperatorInstitutionItem,
} from '../../src/types/portfolio';

export interface ProviderOperatorResult {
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

const VALID_SYMBOL_REGEX = /^[A-Za-z0-9.\-_:=^\^]{1,24}$/;

let cachedCrumb: { cookie: string; crumb: string; expiresAtMs: number } | null = null;

function asFiniteNumber(val: unknown, min = -1e15, max = 1e15): number | null {
  if (typeof val !== 'number' || !Number.isFinite(val)) return null;
  if (val < min || val > max) return null;
  return val;
}

function roundOrNull(val: number | null, decimals = 2): number | null {
  if (val === null) return null;
  return Number(val.toFixed(decimals));
}

function formatEpochDate(rawEpochSec?: number, fmt?: string): string {
  if (fmt && /^\d{4}-\d{2}-\d{2}$/.test(fmt.trim())) {
    return fmt.trim();
  }
  if (typeof rawEpochSec === 'number' && Number.isFinite(rawEpochSec) && rawEpochSec > 0) {
    try {
      return new Date(rawEpochSec * 1000).toISOString().slice(0, 10);
    } catch {
      return '';
    }
  }
  return '';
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

function classifyInsiderTransactionType(text: string): 'BUY' | 'SELL' | 'OTHER' {
  const low = (text || '').toLowerCase();
  if (low.includes('purchase') || low.includes('buy') || low.includes('acquisition')) {
    return 'BUY';
  }
  if (low.includes('sale') || low.includes('sell') || low.includes('disposition')) {
    return 'SELL';
  }
  return 'OTHER';
}

async function fetchGeminiSecSummary(
  symbol: string,
  productName: string
): Promise<{ summary: string; usedGemini: boolean }> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return { summary: '', usedGemini: false };
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const today = new Date().toISOString().slice(0, 10);
    const prompt = `Oggi è ${today}. Cerca tramite Google Search i movimenti istituzionali recenti (filing SEC Form 13F di fondi o grandi gestori) e le eventuali comunicazioni insider recenti (Form 4) riguardanti il titolo "${productName}" (${symbol}).
Scrivi una sintesi fattuale in italiano di massimo 4 frasi (massimo 700 caratteri totali), citando solo dati verificati (nomi dei fondi o dirigenti e trimestre/periodo). Se per questo strumento (es. ETF UCITS europei o obbligazioni) non esistono filing 13F/Form 4 applicabili, dichiaralo esplicitamente senza inventare nulla.`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        tools: [{ googleSearch: {} }],
      },
    });

    const clean = (response.text || '').replace(/\s+/g, ' ').trim().slice(0, 800);
    return { summary: clean, usedGemini: clean.length > 0 };
  } catch {
    return { summary: '', usedGemini: false };
  }
}

export async function fetchOperatorSnapshot(params: {
  symbol: string;
  productName: string;
  includeSearchSummary?: boolean;
}): Promise<ProviderOperatorResult> {
  const symbol = params.symbol.trim().toUpperCase();
  const productName = (params.productName || symbol).trim().slice(0, 140);

  const emptyResult = (
    status: OperatorCoverageStatus,
    note: string,
    error?: string
  ): ProviderOperatorResult => ({
    symbol,
    productName,
    ok: !error,
    coverageStatus: status,
    coverageNote: note.slice(0, 300),
    provider: 'YAHOO',
    institutionsPercentHeld: null,
    insidersPercentHeld: null,
    floatPercentHeld: null,
    institutionsCount: null,
    netInsiderBuysCount: null,
    netInsiderSellsCount: null,
    netInsiderShares: null,
    insiderPeriod: '',
    topInstitutions: [],
    recentInsiders: [],
    secSearchSummary: '',
    error,
  });

  if (!VALID_SYMBOL_REGEX.test(symbol)) {
    return emptyResult('UNSUPPORTED', 'Simbolo non valido.', 'Simbolo non valido.');
  }

  let session = await getYahooCrumbSession(false);
  if (!session) {
    return emptyResult(
      'LIMITED',
      'Sessione Yahoo Finance temporaneamente non disponibile.',
      'Sessione Yahoo Finance non disponibile.'
    );
  }

  const modules =
    'quoteType,majorHoldersBreakdown,institutionOwnership,insiderTransactions,netSharePurchaseActivity';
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
      return emptyResult(
        'LIMITED',
        'Limite richieste Yahoo Finance raggiunto (429). Riprova tra qualche minuto.',
        'Limite richieste Yahoo Finance (429).'
      );
    }

    if (!resp.ok) {
      if (resp.status === 404) {
        return emptyResult(
          'UNSUPPORTED',
          'Dati 13F/insider non disponibili su Yahoo Finance per questo strumento (comune per ETF UCITS europei, fondi e obbligazioni).'
        );
      }
      return emptyResult(
        'LIMITED',
        `Risposta Yahoo Finance (${resp.status}) non completa.`,
        `Errore HTTP ${resp.status}.`
      );
    }

    const payload = (await resp.json()) as {
      quoteSummary?: {
        result?: Array<Record<string, unknown>>;
        error?: { description?: string };
      };
    };

    const res = payload.quoteSummary?.result?.[0];
    if (!res) {
      return emptyResult(
        'UNSUPPORTED',
        payload.quoteSummary?.error?.description ||
          'Nessun dato istituzionale 13F o insider disponibile per questo strumento.'
      );
    }

    const quoteTypeObj = (res.quoteType || {}) as {
      quoteType?: string;
      shortName?: string;
      longName?: string;
    };
    const resolvedName = (
      params.productName ||
      quoteTypeObj.shortName ||
      quoteTypeObj.longName ||
      symbol
    )
      .trim()
      .slice(0, 140);

    const major = (res.majorHoldersBreakdown || {}) as {
      insidersPercentHeld?: { raw?: number };
      institutionsPercentHeld?: { raw?: number };
      institutionsFloatPercentHeld?: { raw?: number };
      institutionsCount?: { raw?: number };
    };

    const instPercentRaw = asFiniteNumber(major.institutionsPercentHeld?.raw, 0, 1);
    const insPercentRaw = asFiniteNumber(major.insidersPercentHeld?.raw, 0, 1);
    const floatPercentRaw = asFiniteNumber(major.institutionsFloatPercentHeld?.raw, 0, 1);
    const institutionsCount = asFiniteNumber(major.institutionsCount?.raw, 0, 100000);

    const instOwnershipObj = (res.institutionOwnership || {}) as {
      ownershipList?: Array<{
        organization?: string;
        pctHeld?: { raw?: number };
        position?: { raw?: number };
        value?: { raw?: number };
        reportDate?: { raw?: number; fmt?: string };
      }>;
    };

    const topInstitutions: OperatorInstitutionItem[] = [];
    for (const item of (instOwnershipObj.ownershipList || []).slice(0, 12)) {
      const org = (item.organization || '').trim().slice(0, 120);
      if (!org) continue;
      const pctRaw = asFiniteNumber(item.pctHeld?.raw, 0, 1) ?? 0;
      const shares = Math.max(0, asFiniteNumber(item.position?.raw, 0, 1e13) ?? 0);
      const valueUsd = Math.max(0, asFiniteNumber(item.value?.raw, 0, 1e15) ?? 0);
      topInstitutions.push({
        organization: org,
        pctHeld: Number((pctRaw * 100).toFixed(2)),
        shares: Math.round(shares),
        valueUsd: Math.round(valueUsd),
        reportDate: formatEpochDate(item.reportDate?.raw, item.reportDate?.fmt).slice(0, 20),
      });
    }

    const insiderTxObj = (res.insiderTransactions || {}) as {
      transactions?: Array<{
        filerName?: string;
        filerRelation?: string;
        transactionText?: string;
        shares?: { raw?: number };
        value?: { raw?: number };
        startDate?: { raw?: number; fmt?: string };
        ownership?: string;
      }>;
    };

    const recentInsiders: OperatorInsiderTradeItem[] = [];
    for (const tx of (insiderTxObj.transactions || []).slice(0, 12)) {
      const filerName = (tx.filerName || '').trim().slice(0, 120);
      if (!filerName) continue;
      const shares = Math.max(0, asFiniteNumber(tx.shares?.raw, 0, 1e13) ?? 0);
      const valueUsd = Math.max(0, asFiniteNumber(tx.value?.raw, 0, 1e15) ?? 0);
      recentInsiders.push({
        filerName,
        filerRelation: (tx.filerRelation || '').trim().slice(0, 80),
        transactionType: classifyInsiderTransactionType(tx.transactionText || ''),
        shares: Math.round(shares),
        valueUsd: Math.round(valueUsd),
        startDate: formatEpochDate(tx.startDate?.raw, tx.startDate?.fmt).slice(0, 20),
        ownership: (tx.ownership || '').trim().slice(0, 20),
      });
    }

    const netAct = (res.netSharePurchaseActivity || {}) as {
      period?: string;
      buyInfoCount?: { raw?: number };
      sellInfoCount?: { raw?: number };
      netInfoShares?: { raw?: number };
    };

    const netInsiderBuysCount = asFiniteNumber(netAct.buyInfoCount?.raw, 0, 10000);
    const netInsiderSellsCount = asFiniteNumber(netAct.sellInfoCount?.raw, 0, 10000);
    const netInsiderShares = asFiniteNumber(netAct.netInfoShares?.raw, -1e12, 1e12);
    const insiderPeriod = (netAct.period || '').trim().slice(0, 40);

    const institutionsPercentHeld =
      instPercentRaw !== null ? roundOrNull(instPercentRaw * 100, 2) : null;
    const insidersPercentHeld =
      insPercentRaw !== null ? roundOrNull(insPercentRaw * 100, 2) : null;
    const floatPercentHeld =
      floatPercentRaw !== null ? roundOrNull(floatPercentRaw * 100, 2) : null;

    const qType = (quoteTypeObj.quoteType || '').toUpperCase();
    let coverageStatus: OperatorCoverageStatus = 'OK';
    let coverageNote =
      'Dati istituzionali (13F) e operazioni insider (Form 4) aggiornati da Yahoo Finance.';

    if (
      qType === 'ETF' ||
      qType === 'MUTUALFUND' ||
      qType === 'INDEX' ||
      (topInstitutions.length === 0 &&
        recentInsiders.length === 0 &&
        institutionsPercentHeld === null)
    ) {
      coverageStatus = 'UNSUPPORTED';
      coverageNote =
        qType === 'ETF' || qType === 'MUTUALFUND'
          ? 'Strumento ETF/Fondo: le partecipazioni 13F e gli insider Form 4 riguardano le singole società azionarie USA e non il fondo stesso.'
          : 'Nessun filing istituzionale 13F o transazione insider disponibile per questo simbolo (tipico per titoli non-USA).';
    } else if (topInstitutions.length === 0 || recentInsiders.length === 0) {
      coverageStatus = 'LIMITED';
      coverageNote =
        'Copertura parziale: presenti solo alcune metriche di proprietà istituzionale o attività insider.';
    }

    let secSearchSummary = '';
    let provider = 'YAHOO';
    if (params.includeSearchSummary) {
      const searchRes = await fetchGeminiSecSummary(symbol, resolvedName);
      secSearchSummary = searchRes.summary;
      if (searchRes.usedGemini) {
        provider = 'YAHOO+GEMINI';
      }
    }

    return {
      symbol,
      productName: resolvedName,
      ok: true,
      coverageStatus,
      coverageNote: coverageNote.slice(0, 300),
      provider,
      institutionsPercentHeld,
      insidersPercentHeld,
      floatPercentHeld,
      institutionsCount: institutionsCount !== null ? Math.round(institutionsCount) : null,
      netInsiderBuysCount:
        netInsiderBuysCount !== null ? Math.round(netInsiderBuysCount) : null,
      netInsiderSellsCount:
        netInsiderSellsCount !== null ? Math.round(netInsiderSellsCount) : null,
      netInsiderShares: netInsiderShares !== null ? Math.round(netInsiderShares) : null,
      insiderPeriod,
      topInstitutions,
      recentInsiders,
      secSearchSummary,
    };
  } catch (err) {
    return emptyResult(
      'LIMITED',
      'Errore di connessione durante il recupero dei dati 13F/insider.',
      err instanceof Error && err.name === 'AbortError'
        ? 'Timeout connessione Yahoo Finance.'
        : 'Errore di rete verso Yahoo Finance.'
    );
  }
}
