import { GoogleGenAI } from '@google/genai';
import { fetchYahooQuote } from './marketProviders.js';

export type MacroRegimeLabel =
  | 'ESPANSIONE'
  | 'RALLENTAMENTO'
  | 'STAGFLAZIONE'
  | 'RESTRITTIVO'
  | 'INCERTO';

export type GeopoliticalRiskLevel = 'BASSO' | 'MODERATO' | 'ELEVATO';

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

export interface MacroSyncResult {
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

const VALID_REGIMES = new Set<MacroRegimeLabel>([
  'ESPANSIONE',
  'RALLENTAMENTO',
  'STAGFLAZIONE',
  'RESTRITTIVO',
  'INCERTO',
]);

const VALID_GEO_RISK = new Set<GeopoliticalRiskLevel>([
  'BASSO',
  'MODERATO',
  'ELEVATO',
]);

const MACRO_PROXY_SPECS: Array<{ symbol: string; label: string; unit: string }> = [
  { symbol: '^VIX', label: 'Volatilità VIX', unit: 'pt' },
  { symbol: '^TNX', label: 'Treasury USA 10Y', unit: '%' },
  { symbol: 'EURUSD=X', label: 'Cambio EUR/USD', unit: 'USD' },
  { symbol: 'GC=F', label: 'Oro Spot/Fut', unit: 'USD' },
  { symbol: 'BZ=F', label: 'Petrolio Brent', unit: 'USD' },
  { symbol: '^STOXX50E', label: 'Euro Stoxx 50', unit: 'pt' },
];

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

function extractJsonObject(rawText: string): Record<string, unknown> | null {
  const cleaned = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return JSON.parse(cleaned) as Record<string, unknown>;
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      try {
        return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as Record<
          string,
          unknown
        >;
      } catch {
        return null;
      }
    }
    return null;
  }
}

async function fetchMacroIndicators(): Promise<MacroIndicatorItem[]> {
  const results = await Promise.allSettled(
    MACRO_PROXY_SPECS.map((spec) => fetchYahooQuote(spec.symbol))
  );

  const out: MacroIndicatorItem[] = [];
  results.forEach((res, idx) => {
    if (res.status === 'fulfilled' && res.value.ok && typeof res.value.price === 'number') {
      const spec = MACRO_PROXY_SPECS[idx];
      out.push({
        symbol: spec.symbol,
        label: spec.label,
        value: Number(res.value.price.toFixed(4)),
        changePct: Number((res.value.changePct ?? 0).toFixed(2)),
        unit: spec.unit,
      });
    }
  });
  return out;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableGeminiError(errMsg: string): boolean {
  const lower = errMsg.toLowerCase();
  return (
    errMsg.includes('429') ||
    errMsg.includes('503') ||
    lower.includes('quota') ||
    lower.includes('resource_exhausted') ||
    lower.includes('rate limit') ||
    lower.includes('unavailable') ||
    lower.includes('overloaded')
  );
}

function buildQuantitativeMacroFallback(
  indicators: MacroIndicatorItem[],
  fetchedAtIso: string,
  fetchedAtMs: number,
  warning: string
): MacroSyncResult {
  const bySymbol = new Map<string, MacroIndicatorItem>();
  for (const ind of indicators) {
    bySymbol.set(ind.symbol, ind);
  }

  const vix = bySymbol.get('^VIX');
  const tnx = bySymbol.get('^TNX');
  const eurusd = bySymbol.get('EURUSD=X');
  const gold = bySymbol.get('GC=F');
  const brent = bySymbol.get('BZ=F');
  const stoxx = bySymbol.get('^STOXX50E');

  let regimeLabel: MacroRegimeLabel = 'INCERTO';
  if (vix && vix.value >= 25) {
    regimeLabel = tnx && tnx.value >= 4.4 ? 'RESTRITTIVO' : 'RALLENTAMENTO';
  } else if (vix && vix.value <= 16 && stoxx && stoxx.changePct >= 0) {
    regimeLabel = 'ESPANSIONE';
  } else if (brent && brent.changePct >= 2.5 && tnx && tnx.value >= 4.2) {
    regimeLabel = 'STAGFLAZIONE';
  } else if (tnx && tnx.value >= 4.3) {
    regimeLabel = 'RESTRITTIVO';
  }

  const geopoliticalRisk: GeopoliticalRiskLevel =
    (vix && vix.value >= 24) ||
    (gold && gold.changePct >= 2.0 && brent && brent.changePct >= 2.5)
      ? 'ELEVATO'
      : (vix && vix.value >= 18) || (brent && Math.abs(brent.changePct) >= 2.0)
        ? 'MODERATO'
        : 'BASSO';

  const drivers: string[] = [];
  if (vix) {
    drivers.push(`Volatilità VIX a ${vix.value.toFixed(2)} pt (${vix.changePct >= 0 ? '+' : ''}${vix.changePct}%).`);
  }
  if (tnx) {
    drivers.push(`Rendimento Treasury USA 10Y al ${tnx.value.toFixed(2)}% (${tnx.changePct >= 0 ? '+' : ''}${tnx.changePct}%).`);
  }
  if (eurusd) {
    drivers.push(`Cambio EUR/USD a ${eurusd.value.toFixed(4)} (${eurusd.changePct >= 0 ? '+' : ''}${eurusd.changePct}%).`);
  }
  if (brent) {
    drivers.push(`Petrolio Brent a ${brent.value.toFixed(2)} USD (${brent.changePct >= 0 ? '+' : ''}${brent.changePct}%).`);
  }
  if (stoxx) {
    drivers.push(`Euro Stoxx 50 a ${stoxx.value.toFixed(2)} pt (${stoxx.changePct >= 0 ? '+' : ''}${stoxx.changePct}%).`);
  }

  return {
    regimeLabel,
    regimeSummary:
      `Letto dagli indicatori live di mercato: ${
        vix ? `VIX a ${vix.value.toFixed(1)}` : 'volatilità monitorata'
      }, ${tnx ? `Treasury 10Y al ${tnx.value.toFixed(2)}%` : 'rendimenti obbligazionari osservati'} e ${
        eurusd ? `EUR/USD a ${eurusd.value.toFixed(4)}` : 'cambi aggiornati'
      }. Ricerca macro web temporaneamente non attiva; i dati quantitativi guidano comunque il filtro rischio.`.slice(
        0,
        700
      ),
    ecbStance:
      'Verifica verbale BCE momentaneamente sospesa per quota Gemini: monitorare rendimento obbligazionario e cambio EUR/USD come proxy.',
    fedStance: tnx
      ? `Rendimento Treasury USA 10Y rilevato al ${tnx.value.toFixed(2)}%: indicatore diretto delle attese sui tassi Fed.`
      : 'Riferimento Fed derivato dall’andamento dei tassi di mercato.',
    inflationOutlook: brent
      ? `Petrolio Brent a ${brent.value.toFixed(2)} USD (${brent.changePct >= 0 ? '+' : ''}${brent.changePct}%): variabile chiave per le attese su energia e inflazione.`
      : 'Indicatori materie prime monitorati come proxy inflattiva.',
    geopoliticalRisk,
    geopoliticalSummary:
      gold && brent
        ? `Oro (${gold.changePct >= 0 ? '+' : ''}${gold.changePct}%) e Brent (${brent.changePct >= 0 ? '+' : ''}${brent.changePct}%) riflettono un premio al rischio geopolitico ${geopoliticalRisk.toLowerCase()}.`.slice(
            0,
            500
          )
        : 'Monitoraggio combinato di volatilità, oro ed energia.',
    equityOutlook: stoxx
      ? `Euro Stoxx 50 a ${stoxx.value.toFixed(2)} pt (${stoxx.changePct >= 0 ? '+' : ''}${stoxx.changePct}%): mantenere attenzione su disciplina di ingresso e diversificazione.`.slice(
          0,
          500
        )
      : 'Mantenere selezione disciplinata su trend e costi.',
    bondOutlook: tnx
      ? `Con Treasury 10Y al ${tnx.value.toFixed(2)}%, le scadenze intermedie e brevi offrono cuscinetto cedolare rispetto alla volatilità azionaria.`.slice(
          0,
          500
        )
      : 'Preferire qualità creditizia e duration bilanciata.',
    fxCommoditiesOutlook:
      eurusd && gold
        ? `Cambio EUR/USD a ${eurusd.value.toFixed(4)} (${eurusd.changePct >= 0 ? '+' : ''}${eurusd.changePct}%): incide direttamente sulla conversione in EUR dei titoli USA; Oro a ${gold.value.toFixed(1)} USD.`.slice(
            0,
            500
          )
        : 'Controllare sempre l’esposizione valutaria USD rispetto al conto in EUR.',
    keyDrivers: drivers.slice(0, 6).map((d) => d.slice(0, 180)),
    indicators,
    sources: [],
    provider: 'MARKET_ONLY',
    geminiCallsCount: 0,
    fetchedAtIso,
    fetchedAtMs,
    warning: warning.slice(0, 300),
  };
}

export async function syncMacroContext(params: {
  tickers: string[];
  sectors: string[];
  assetTypes: string[];
  allowGemini?: boolean;
}): Promise<MacroSyncResult> {
  const fetchedAtMs = Date.now();
  const fetchedAtIso = new Date(fetchedAtMs).toISOString();
  const today = fetchedAtIso.slice(0, 10);

  const indicators = await fetchMacroIndicators();

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || params.allowGemini === false) {
    return buildQuantitativeMacroFallback(
      indicators,
      fetchedAtIso,
      fetchedAtMs,
      !apiKey
        ? 'GEMINI_API_KEY non configurata: aggiornati gli indicatori macro reali con lettura quantitativa locale.'
        : 'Budget giornaliero condiviso Gemini esaurito: aggiornati gli indicatori macro reali con lettura quantitativa locale.'
    );
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  const indicatorsText =
    indicators.length > 0
      ? indicators
          .map(
            (ind) =>
              `- ${ind.label} (${ind.symbol}): ${ind.value} ${ind.unit} (${ind.changePct >= 0 ? '+' : ''}${ind.changePct}%)`
          )
          .join('\n')
      : 'Indicatori Yahoo Finance temporaneamente non disponibili.';

  const searchPrompt = `Oggi è ${today}. Sei un economista e strategist finanziario per un investitore privato italiano con conto in EUR.
Usa Google Search per verificare i dati macroeconomici più recenti (tassi ufficiali BCE e Federal Reserve, ultime letture inflazione USA e Area Euro, crescita PIL, tensioni geopolitiche e mercati).

Dati di mercato appena rilevati:
${indicatorsText}

Esposizione dell'utente:
- Strumenti seguiti: ${params.tickers.slice(0, 15).join(', ') || 'Portafoglio misto ETF/Azioni EUR e USD'}
- Settori presenti: ${params.sectors.slice(0, 10).join(', ') || 'Globale diversificato'}
- Classi di attivo: ${params.assetTypes.slice(0, 6).join(', ') || 'ETF, Azioni, Liquidità'}

Rispondi ESCLUSIVAMENTE con un oggetto JSON valido (nessun testo prima o dopo):
{
  "regimeLabel": "ESPANSIONE | RALLENTAMENTO | STAGFLAZIONE | RESTRITTIVO | INCERTO",
  "regimeSummary": "Quadro macroeconomico sintetico attuale in italiano (2-3 frasi chiare, max 600 caratteri)",
  "ecbStance": "Posizione attuale della BCE, livello tassi depositi verificato e orientamento (max 400 caratteri)",
  "fedStance": "Posizione attuale della Federal Reserve, livello tassi e orientamento (max 400 caratteri)",
  "inflationOutlook": "Andamento recente di inflazione Area Euro e USA e implicazioni sui tassi (max 400 caratteri)",
  "geopoliticalRisk": "BASSO | MODERATO | ELEVATO",
  "geopoliticalSummary": "Principali fattori geopolitici, dazi, energia o conflitti con impatto sui mercati (max 400 caratteri)",
  "equityOutlook": "Lettura operativa neutrale su azionario USA ed Europa/Italia (max 400 caratteri)",
  "bondOutlook": "Lettura su obbligazioni governative, BTP, scadenze brevi vs lunghe (max 400 caratteri)",
  "fxCommoditiesOutlook": "Impatto cambio EUR/USD, oro e petrolio su un portafoglio in euro (max 400 caratteri)",
  "keyDrivers": [
    "Massimo 5 driver macro brevi e concreti (ciascuno max 140 caratteri)"
  ]
}

Regole rigorose:
- Verifica tassi BCE/Fed e cifre tramite Google Search prima di scriverli; se un dato recente è incerto, indicalo con prudenza senza inventare statistiche.
- Tono oggettivo, educativo e in italiano.`;

  const marketOnlyPrompt = `Oggi è ${today}. Sei uno strategist macroeconomico per un investitore privato italiano con conto in EUR.
La ricerca web live non è disponibile in questo momento: interpreta ESCLUSIVAMENTE i segnali che emergono dai seguenti dati reali di mercato appena rilevati.

Indicatori reali appena rilevati:
${indicatorsText}

Esposizione dell'utente:
- Strumenti seguiti: ${params.tickers.slice(0, 15).join(', ') || 'Portafoglio misto ETF/Azioni EUR e USD'}
- Settori presenti: ${params.sectors.slice(0, 10).join(', ') || 'Globale diversificato'}
- Classi di attivo: ${params.assetTypes.slice(0, 6).join(', ') || 'ETF, Azioni, Liquidità'}

Rispondi ESCLUSIVAMENTE con un oggetto JSON valido (nessun testo prima o dopo):
{
  "regimeLabel": "ESPANSIONE | RALLENTAMENTO | STAGFLAZIONE | RESTRITTIVO | INCERTO",
  "regimeSummary": "Sintesi chiara basata sui livelli osservati di VIX, Treasury 10Y, EUR/USD, Oro, Brent ed Euro Stoxx 50 (2-3 frasi, max 600 caratteri)",
  "ecbStance": "Implicazioni per l'area Euro dedotte da EUR/USD ed Euro Stoxx 50, specificando che i tassi ufficiali live non sono stati interrogati via web (max 400 caratteri)",
  "fedStance": "Implicazioni per i rendimenti USA dedotte dal Treasury 10Y e dal VIX osservati (max 400 caratteri)",
  "inflationOutlook": "Segnali su pressioni energetiche/inflattive dedotti da Brent, Oro e Treasury 10Y (max 400 caratteri)",
  "geopoliticalRisk": "BASSO | MODERATO | ELEVATO",
  "geopoliticalSummary": "Lettura del premio al rischio dedotto da VIX, Oro e Petrolio Brent (max 400 caratteri)",
  "equityOutlook": "Lettura operativa neutrale su azionario USA ed Europa/Italia rispetto ai livelli osservati (max 400 caratteri)",
  "bondOutlook": "Lettura su obbligazioni governative e BTP rispetto al Treasury 10Y attuale (max 400 caratteri)",
  "fxCommoditiesOutlook": "Impatto concreto di EUR/USD, Oro e Brent su un portafoglio in euro (max 400 caratteri)",
  "keyDrivers": [
    "Massimo 5 driver brevi basati sugli indicatori reali sopra (ciascuno max 140 caratteri)"
  ]
}

Regole rigorose:
- NON inventare tassi ufficiali BCE/Fed o statistiche CPI/PIL recenti non presenti nei dati sopra.
- Usa solo i valori reali degli indicatori rilevati e scrivi in italiano chiaro e oggettivo.`;

  let response: Awaited<ReturnType<typeof ai.models.generateContent>> | null = null;
  let usedSearchGrounding = false;
  let lastError: unknown = null;
  let geminiCallsCount = 0;

  // Tier 1: gemini-4-hydrogen + Google Search Grounding
  try {
    geminiCallsCount += 1;
    response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: searchPrompt,
      config: {
        tools: [{ googleSearch: {} }],
      },
    });
    usedSearchGrounding = true;
  } catch (err1) {
    lastError = err1;
    const msg1 = err1 instanceof Error ? err1.message : String(err1);
    if (isRetryableGeminiError(msg1)) {
      // Tier 2: lighter gemini-3.1-flash-lite + Google Search Grounding
      await sleep(1000);
      try {
        geminiCallsCount += 1;
        response = await ai.models.generateContent({
          model: 'gemini-3.1-flash-lite',
          contents: searchPrompt,
          config: {
            tools: [{ googleSearch: {} }],
          },
        });
        usedSearchGrounding = true;
      } catch (err2) {
        lastError = err2;
      }
    }
  }

  // Tier 3: gemini-3.1-flash-lite synthesizing strictly from live Yahoo indicators without Google Search
  if (!response && indicators.length > 0) {
    await sleep(700);
    try {
      geminiCallsCount += 1;
      response = await ai.models.generateContent({
        model: 'gemini-3.1-flash-lite',
        contents: marketOnlyPrompt,
        config: {
          responseMimeType: 'application/json',
        },
      });
      usedSearchGrounding = false;
    } catch (err3) {
      lastError = err3;
    }
  }

  try {
    if (!response) {
      throw lastError instanceof Error ? lastError : new Error('Errore Gemini API.');
    }

    const rawText = response.text || '';
    const parsed = extractJsonObject(rawText);
    if (!parsed) {
      throw new Error('Formato risposta macro di Gemini non valido.');
    }

    const chunks = usedSearchGrounding
      ? response.candidates?.[0]?.groundingMetadata?.groundingChunks || []
      : [];
    const sources: MacroSourceItem[] = [];
    const seenUrls = new Set<string>();
    for (const chunk of chunks) {
      const url = sanitizeHttpUrl(chunk?.web?.uri);
      const title = (chunk?.web?.title || '').trim().slice(0, 120);
      if (url && !seenUrls.has(url) && sources.length < 10) {
        seenUrls.add(url);
        sources.push({ title: title || url, url });
      }
    }

    const rawRegime =
      typeof parsed.regimeLabel === 'string' ? parsed.regimeLabel.trim().toUpperCase() : 'INCERTO';
    const regimeLabel: MacroRegimeLabel = VALID_REGIMES.has(rawRegime as MacroRegimeLabel)
      ? (rawRegime as MacroRegimeLabel)
      : 'INCERTO';

    const rawGeo =
      typeof parsed.geopoliticalRisk === 'string'
        ? parsed.geopoliticalRisk.trim().toUpperCase()
        : 'MODERATO';
    const geopoliticalRisk: GeopoliticalRiskLevel = VALID_GEO_RISK.has(
      rawGeo as GeopoliticalRiskLevel
    )
      ? (rawGeo as GeopoliticalRiskLevel)
      : 'MODERATO';

    const keyDrivers = Array.isArray(parsed.keyDrivers)
      ? parsed.keyDrivers
          .filter((d): d is string => typeof d === 'string' && d.trim().length > 0)
          .slice(0, 6)
          .map((d) => d.trim().slice(0, 180))
      : [];

    return {
      regimeLabel,
      regimeSummary:
        typeof parsed.regimeSummary === 'string'
          ? parsed.regimeSummary.trim().slice(0, 700)
          : '',
      ecbStance:
        typeof parsed.ecbStance === 'string' ? parsed.ecbStance.trim().slice(0, 500) : '',
      fedStance:
        typeof parsed.fedStance === 'string' ? parsed.fedStance.trim().slice(0, 500) : '',
      inflationOutlook:
        typeof parsed.inflationOutlook === 'string'
          ? parsed.inflationOutlook.trim().slice(0, 500)
          : '',
      geopoliticalRisk,
      geopoliticalSummary:
        typeof parsed.geopoliticalSummary === 'string'
          ? parsed.geopoliticalSummary.trim().slice(0, 500)
          : '',
      equityOutlook:
        typeof parsed.equityOutlook === 'string'
          ? parsed.equityOutlook.trim().slice(0, 500)
          : '',
      bondOutlook:
        typeof parsed.bondOutlook === 'string' ? parsed.bondOutlook.trim().slice(0, 500) : '',
      fxCommoditiesOutlook:
        typeof parsed.fxCommoditiesOutlook === 'string'
          ? parsed.fxCommoditiesOutlook.trim().slice(0, 500)
          : '',
      keyDrivers,
      indicators,
      sources,
      provider: usedSearchGrounding ? 'GEMINI_SEARCH' : 'MARKET_ONLY',
      geminiCallsCount,
      fetchedAtIso,
      fetchedAtMs,
      warning: usedSearchGrounding
        ? ''
        : 'Indicatori reali di mercato sintetizzati con Gemini Lite (Google Search live temporaneamente limitata dalla quota gratuita).',
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Errore Gemini API.';
    const isQuota = isRetryableGeminiError(errMsg);

    if (indicators.length > 0) {
      return buildQuantitativeMacroFallback(
        indicators,
        fetchedAtIso,
        fetchedAtMs,
        isQuota
          ? 'Indicatori reali di mercato aggiornati con lettura quantitativa locale (quota gratuita Gemini temporaneamente esaurita).'
          : `Indicatori reali aggiornati con lettura locale (${errMsg.slice(0, 100)}).`
      );
    }

    throw new Error(
      isQuota
        ? 'Limite gratuito Gemini raggiunto durante l’aggiornamento macro.'
        : `Impossibile aggiornare il quadro macro: ${errMsg.slice(0, 160)}`
    );
  }
}
