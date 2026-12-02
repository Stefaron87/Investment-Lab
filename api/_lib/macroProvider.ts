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

export async function syncMacroContext(params: {
  tickers: string[];
  sectors: string[];
  assetTypes: string[];
}): Promise<MacroSyncResult> {
  const fetchedAtMs = Date.now();
  const fetchedAtIso = new Date(fetchedAtMs).toISOString();
  const today = fetchedAtIso.slice(0, 10);

  const indicators = await fetchMacroIndicators();

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return {
      regimeLabel: 'INCERTO',
      regimeSummary:
        'Sintesi macroeconomica automatica non attiva senza GEMINI_API_KEY nelle variabili ambiente del server. Gli indicatori di mercato sopra restano aggiornati in tempo reale.',
      ecbStance: 'Sintesi policy BCE disponibile dopo configurazione di GEMINI_API_KEY sul server.',
      fedStance: 'Sintesi policy Fed disponibile dopo configurazione di GEMINI_API_KEY sul server.',
      inflationOutlook: '',
      geopoliticalRisk: 'MODERATO',
      geopoliticalSummary: '',
      equityOutlook: '',
      bondOutlook: '',
      fxCommoditiesOutlook: '',
      keyDrivers: [],
      indicators,
      sources: [],
      provider: 'MARKET_ONLY',
      fetchedAtIso,
      fetchedAtMs,
      warning:
        'GEMINI_API_KEY non configurata: aggiornati solo gli indicatori macro di mercato.',
    };
  }

  try {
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

    const prompt = `Oggi è ${today}. Sei un economista e strategist finanziario per un investitore privato italiano con conto in EUR.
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

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        tools: [{ googleSearch: {} }],
      },
    });

    const rawText = response.text || '';
    const parsed = extractJsonObject(rawText);
    if (!parsed) {
      throw new Error('Formato risposta macro di Gemini non valido.');
    }

    const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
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
      provider: 'GEMINI_SEARCH',
      fetchedAtIso,
      fetchedAtMs,
      warning: '',
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Errore Gemini API.';
    const isQuota =
      errMsg.includes('429') ||
      errMsg.toLowerCase().includes('quota') ||
      errMsg.toLowerCase().includes('resource_exhausted');

    if (indicators.length > 0) {
      return {
        regimeLabel: 'INCERTO',
        regimeSummary:
          'Analisi macroeconomica Gemini temporaneamente non disponibile: aggiornati gli indicatori di mercato reali.',
        ecbStance: '',
        fedStance: '',
        inflationOutlook: '',
        geopoliticalRisk: 'MODERATO',
        geopoliticalSummary: '',
        equityOutlook: '',
        bondOutlook: '',
        fxCommoditiesOutlook: '',
        keyDrivers: [],
        indicators,
        sources: [],
        provider: 'MARKET_ONLY',
        fetchedAtIso,
        fetchedAtMs,
        warning: isQuota
          ? 'Quota gratuita Gemini esaurita: aggiornati solo gli indicatori di mercato.'
          : `Sintesi macro Gemini non riuscita (${errMsg.slice(0, 120)}).`,
      };
    }

    throw new Error(
      isQuota
        ? 'Limite gratuito Gemini raggiunto durante l’aggiornamento macro.'
        : `Impossibile aggiornare il quadro macro: ${errMsg.slice(0, 160)}`
    );
  }
}
