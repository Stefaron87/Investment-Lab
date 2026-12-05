import { GoogleGenAI } from '@google/genai';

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

export interface NormalizedNewsItem {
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
}

export interface NormalizedEventItem {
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
}

export interface GroundingSourceItem {
  title: string;
  url: string;
}

export interface NewsSyncResult {
  fetchedAtIso: string;
  fetchedAtMs: number;
  geminiConfigured: boolean;
  geminiUsed: boolean;
  geminiCallsCount: number;
  rssCount: number;
  groundingSources: GroundingSourceItem[];
  news: NormalizedNewsItem[];
  events: NormalizedEventItem[];
  warning: string;
}

interface RawRssItem {
  title: string;
  link: string;
  pubDate: string;
  sourceName: string;
  description: string;
  relatedTicker: string;
}

const VALID_CATEGORIES = new Set<NewsCategory>([
  'MACRO',
  'BANCHE_CENTRALI',
  'GEOPOLITICA',
  'AZIENDE',
  'SETTORI',
  'MATERIE_PRIME',
]);

const VALID_IMPACT = new Set<NewsImpactLevel>(['ALTO', 'MEDIO', 'BASSO']);
const VALID_SENTIMENT = new Set<NewsSentiment>(['POSITIVO', 'NEUTRALE', 'NEGATIVO']);
const VALID_EVENT_TYPES = new Set<EventType>([
  'MACRO',
  'BANCA_CENTRALE',
  'TRIMESTRALE',
  'ASTE_TITOLI',
  'ALTRO',
]);

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function isValidIsoDate(val: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(val);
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

function extractXmlTag(block: string, tag: string): string {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const match = block.match(re);
  return match ? stripCdataAndHtml(match[1]) : '';
}

function parseRssDateToIso(rawDate: string): string {
  if (!rawDate) return getTodayIso();
  const parsed = Date.parse(rawDate);
  if (!Number.isFinite(parsed)) return getTodayIso();
  return new Date(parsed).toISOString().slice(0, 10);
}

async function fetchRssFeed(
  url: string,
  sourceName: string,
  relatedTicker = ''
): Promise<RawRssItem[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2600);
  try {
    const resp = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; InvestmentLab/1.0)',
        Accept: 'application/rss+xml, application/xml, text/xml, */*',
      },
    });
    if (!resp.ok) return [];
    const xml = await resp.text();
    const itemMatches = xml.match(/<item\b[\s\S]*?<\/item>/gi) || [];
    const items: RawRssItem[] = [];

    for (const block of itemMatches.slice(0, 8)) {
      const title = extractXmlTag(block, 'title');
      const link = sanitizeHttpUrl(extractXmlTag(block, 'link'));
      const pubDate = parseRssDateToIso(extractXmlTag(block, 'pubDate'));
      const description = extractXmlTag(block, 'description').slice(0, 400);
      if (title && link) {
        items.push({
          title: title.slice(0, 180),
          link,
          pubDate,
          sourceName,
          description,
          relatedTicker,
        });
      }
    }
    return items;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function gatherFreeRssHeadlines(tickers: string[]): Promise<RawRssItem[]> {
  const cleanTickers = tickers
    .map((t) => t.trim().toUpperCase())
    .filter((t) => /^[A-Za-z0-9.\-_:\^]{1,24}$/.test(t) && !t.startsWith('^'))
    .slice(0, 6);

  const feedPromises: Promise<RawRssItem[]>[] = [
    fetchRssFeed('https://www.ansa.it/sito/notizie/economia/economia_rss.xml', 'ANSA Economia'),
    fetchRssFeed('https://www.ecb.europa.eu/rss/press.html', 'BCE Press'),
    fetchRssFeed('https://www.federalreserve.gov/feeds/press_all.xml', 'Federal Reserve'),
    fetchRssFeed('https://www.ilsole24ore.com/rss/finanza.xml', 'Il Sole 24 Ore'),
  ];

  const yahooSymbols = cleanTickers.length > 0 ? cleanTickers : ['SWDA.MI', 'CSSPX.MI', 'EURUSD=X'];
  const yahooRssUrl = `https://feeds.finance.yahoo.com/rss/2.0/headline?s=${encodeURIComponent(
    yahooSymbols.join(',')
  )}&region=US&lang=en-US`;
  feedPromises.push(fetchRssFeed(yahooRssUrl, 'Yahoo Finance', ''));

  const settled = await Promise.allSettled(feedPromises);
  const combined: RawRssItem[] = [];
  const seenLinks = new Set<string>();

  for (const res of settled) {
    if (res.status === 'fulfilled') {
      for (const item of res.value) {
        if (!seenLinks.has(item.link)) {
          seenLinks.add(item.link);
          combined.push(item);
        }
      }
    }
  }

  return combined.sort((a, b) => b.pubDate.localeCompare(a.pubDate)).slice(0, 14);
}

const TICKER_KEYWORD_HINTS: Record<string, string[]> = {
  AAPL: ['apple', 'iphone', 'ipad', 'mac'],
  MSFT: ['microsoft', 'azure', 'copilot'],
  NVDA: ['nvidia', 'geforce', 'blackwell', 'cuda'],
  AMZN: ['amazon', 'aws'],
  GOOGL: ['alphabet', 'google'],
  META: ['meta', 'instagram', 'whatsapp'],
  TSLA: ['tesla', 'elon musk'],
  ENEL: ['enel'],
  ENI: ['eni'],
  ISP: ['intesa sanpaolo', 'intesa'],
  UCG: ['unicredit'],
  SGLD: ['gold', 'oro'],
  CSSPX: ['s&p 500', 'sp500', 'wall street'],
  SWDA: ['msci world', 'azionario globale'],
  VWCE: ['ftse all-world', 'azionario globale'],
  EIMI: ['emergenti', 'emerging markets', 'cina'],
};

function classifyRssItemDeterministically(
  item: RawRssItem,
  trackedTickers: string[],
  today: string
): NormalizedNewsItem {
  const hay = `${item.title} ${item.description}`.toLowerCase();

  let category: NewsCategory = 'MACRO';
  if (
    item.sourceName.includes('BCE') ||
    item.sourceName.includes('Federal Reserve') ||
    /\b(bce|ecb|fed|federal reserve|lagarde|powell|tassi|rate|taglio|rialzo tassi|banca centrale)\b/.test(
      hay
    )
  ) {
    category = 'BANCHE_CENTRALI';
  } else if (
    /\b(oro|gold|petrolio|brent|wti|gas|materie prime|oil|copper|rame|commodity)\b/.test(hay)
  ) {
    category = 'MATERIE_PRIME';
  } else if (
    /\b(dazi|tariff|guerra|war|sanzioni|geopolit|medio oriente|ucraina|cina|taiwan|nato)\b/.test(
      hay
    )
  ) {
    category = 'GEOPOLITICA';
  } else if (/\b(trimestrale|earnings|ricavi|utile|dividendo|trimestre|guidance|ceo|acquisizione)\b/.test(hay)) {
    category = 'AZIENDE';
  } else if (/\b(banche|tecnologia|semiconduttori|ai|energia|sanità|pharma|auto|utilities)\b/.test(hay)) {
    category = 'SETTORI';
  }

  let impactLevel: NewsImpactLevel = 'MEDIO';
  if (
    /\b(bce|ecb|fed|inflazione|cpi|pil|gdp|recessione|dazi|tassi|taglio|rialzo|crisi|crollo|rally|trimestrale)\b/.test(
      hay
    )
  ) {
    impactLevel = 'ALTO';
  }

  const posHits = (
    hay.match(
      /\b(rialzo|crescita|rimbalzo|accelera|record|supera|utile|ottimismo|espansione|taglio tassi|surge|beat|rally|gain|growth|upgrade)\b/g
    ) || []
  ).length;
  const negHits = (
    hay.match(
      /\b(calo|crollo|ribasso|contrazione|recessione|timori|tensioni|dazi|rischio|perdita|taglio stime|slump|miss|drop|fall|downgrade|warning|conflict)\b/g
    ) || []
  ).length;
  const sentiment: NewsSentiment =
    posHits > negHits ? 'POSITIVO' : negHits > posHits ? 'NEGATIVO' : 'NEUTRALE';

  const relatedTickers: string[] = [];
  for (const tk of trackedTickers) {
    const clean = tk.trim().toUpperCase();
    const base = clean.split('.')[0].replace('^', '').toLowerCase();
    const hints = TICKER_KEYWORD_HINTS[clean.split('.')[0]] || [];
    const matchesBase = base.length >= 3 && new RegExp(`\\b${base}\\b`, 'i').test(hay);
    const matchesHint = hints.some((h) => hay.includes(h));
    if ((matchesBase || matchesHint) && !relatedTickers.includes(clean)) {
      relatedTickers.push(clean);
    }
    if (relatedTickers.length >= 6) break;
  }

  const relatedSectors: string[] = [];
  if (category === 'BANCHE_CENTRALI') relatedSectors.push('Obbligazionario', 'Finanza');
  else if (category === 'MATERIE_PRIME') relatedSectors.push('Materie Prime', 'Energia');
  else if (/\b(ai|chip|semicond|tech|software|nvidia|apple|microsoft)\b/.test(hay))
    relatedSectors.push('Tecnologia');
  else if (/\b(banca|banche|bank|unicredit|intesa)\b/.test(hay)) relatedSectors.push('Finanza');

  const sentimentDesc =
    sentiment === 'POSITIVO'
      ? 'tono costruttivo sui corsi e sulla propensione al rischio'
      : sentiment === 'NEGATIVO'
        ? 'possibile pressione prudenziale o volatilità nel breve termine'
        : 'elemento informativo di contesto da monitorare insieme ai fondamentali';

  return {
    title: item.title,
    summary:
      item.description ||
      `Aggiornamento economico da ${item.sourceName} pubblicato il ${item.pubDate}.`,
    interpretation: `Fonte ufficiale ${item.sourceName} (${category.replace('_', ' ').toLowerCase()}): ${sentimentDesc}.`,
    category,
    impactLevel,
    sentiment,
    publishedDate: isValidIsoDate(item.pubDate) ? item.pubDate : today,
    sourceName: item.sourceName,
    sourceUrl: item.link,
    relatedTickers,
    relatedSectors,
    provider: 'RSS',
  };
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

function extractJsonObject(rawText: string): {
  news?: unknown[];
  events?: unknown[];
} | null {
  const cleaned = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return JSON.parse(cleaned) as { news?: unknown[]; events?: unknown[] };
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      try {
        return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as {
          news?: unknown[];
          events?: unknown[];
        };
      } catch {
        return null;
      }
    }
    return null;
  }
}

function resolveVerifiedUrl(
  candidateUrl: unknown,
  sourceName: string,
  allowedUrls: Set<string>,
  groundingSources: GroundingSourceItem[]
): string {
  const clean = sanitizeHttpUrl(candidateUrl);
  if (clean && allowedUrls.has(clean)) {
    return clean;
  }

  // Allow Vertex grounding redirect URLs returned directly by Google Search grounding
  if (
    clean &&
    clean.startsWith('https://vertexaisearch.cloud.google.com/grounding-api-redirect/')
  ) {
    return clean;
  }

  // Try matching host with one of the real grounded URLs
  if (clean) {
    try {
      const candidateHost = new URL(clean).hostname.replace(/^www\./, '');
      for (const gs of groundingSources) {
        try {
          const gsHost = new URL(gs.url).hostname.replace(/^www\./, '');
          if (gsHost === candidateHost) {
            return gs.url;
          }
        } catch {
          // ignore
        }
      }
    } catch {
      // ignore
    }
  }

  // Fallback match by source name against grounding chunks title
  const normalizedSource = sourceName.toLowerCase().trim();
  if (normalizedSource.length >= 3) {
    const match = groundingSources.find(
      (gs) =>
        gs.title.toLowerCase().includes(normalizedSource) ||
        normalizedSource.includes(gs.title.toLowerCase())
    );
    if (match) return match.url;
  }

  return '';
}

function normalizeTickersList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const clean = item.trim().toUpperCase().slice(0, 24);
    if (
      clean &&
      /^[A-Za-z0-9.\-_:\^]{1,24}$/.test(clean) &&
      !seen.has(clean) &&
      out.length < 10
    ) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

function normalizeSectorsList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const clean = item.trim().slice(0, 60);
    if (clean && !seen.has(clean) && out.length < 6) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

export async function syncMarketNewsAndEvents(params: {
  tickers: string[];
  sectors: string[];
  allowGemini?: boolean;
}): Promise<NewsSyncResult> {
  const fetchedAtMs = Date.now();
  const fetchedAtIso = new Date(fetchedAtMs).toISOString();
  const today = getTodayIso();

  const tickers = params.tickers
    .map((t) => t.trim().toUpperCase())
    .filter((t) => /^[A-Za-z0-9.\-_:\^]{1,24}$/.test(t))
    .slice(0, 20);
  const sectors = params.sectors
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 12);

  // Step 1: Collect free RSS headlines in parallel (non-fatal)
  const rssItems = await gatherFreeRssHeadlines(tickers);
  const rssAllowedUrls = new Set<string>(rssItems.map((r) => r.link));

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || params.allowGemini === false) {
    const fallbackNews: NormalizedNewsItem[] = rssItems
      .slice(0, 10)
      .map((item) => classifyRssItemDeterministically(item, tickers, today));

    return {
      fetchedAtIso,
      fetchedAtMs,
      geminiConfigured: Boolean(apiKey),
      geminiUsed: false,
      geminiCallsCount: 0,
      rssCount: rssItems.length,
      groundingSources: rssItems.map((r) => ({ title: r.sourceName, url: r.link })),
      news: fallbackNews,
      events: [],
      warning: !apiKey
        ? 'GEMINI_API_KEY non configurata sul server: mostrati i titoli classificati dai feed RSS ufficiali.'
        : 'Budget giornaliero condiviso Gemini esaurito: mostrati i titoli classificati localmente dai feed RSS ufficiali.',
    };
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  const rssContextText =
    rssItems.length > 0
      ? rssItems
          .map(
            (r, idx) =>
              `[${idx + 1}] (${r.pubDate}) [${r.sourceName}] ${r.title}${
                r.description ? ` — ${r.description.slice(0, 180)}` : ''
              } | URL: ${r.link}`
          )
          .join('\n')
      : 'Nessun feed RSS preliminare disponibile.';

  const searchPrompt = `Oggi è ${today}. Sei un analista macroeconomico e dei mercati finanziari per un investitore privato italiano.
Usa Google Search per verificare le notizie finanziarie, macroeconomiche, di banche centrali (BCE, Fed, BoJ), geopolitica, materie prime e aziende più rilevanti degli ultimi 7 giorni e i principali eventi in calendario nei prossimi 30 giorni.

Titoli e benchmark monitorati dall'utente: ${tickers.length > 0 ? tickers.join(', ') : 'SWDA.MI, VWCE.DE, CSSPX.MI, ^GSPC, BTP'}.
Settori monitorati: ${sectors.length > 0 ? sectors.join(', ') : 'Azionario Globale, Tecnologia, Energia, Finanza, Obbligazionario'}.

Titoli RSS reali appena raccolti (puoi includerli, sintetizzarli o aggiungerne di più rilevanti trovati via Google Search):
${rssContextText}

Rispondi ESCLUSIVAMENTE con un oggetto JSON valido (nessun testo prima o dopo), con questa struttura esatta:
{
  "news": [
    {
      "title": "Titolo conciso in italiano (max 180 caratteri)",
      "summary": "Sintesi fattuale in italiano basata su dati verificati (2-3 frasi, max 700 caratteri)",
      "interpretation": "Impatto concreto per i mercati, tassi, valute EUR/USD o settori/titoli (2 frasi, max 500 caratteri)",
      "category": "MACRO | BANCHE_CENTRALI | GEOPOLITICA | AZIENDE | SETTORI | MATERIE_PRIME",
      "impactLevel": "ALTO | MEDIO | BASSO",
      "sentiment": "POSITIVO | NEUTRALE | NEGATIVO",
      "publishedDate": "YYYY-MM-DD",
      "sourceName": "Nome testata o istituzione (es. Reuters, BCE, ANSA, Bloomberg)",
      "sourceUrl": "URL esatto da RSS o dai risultati Google Search, oppure stringa vuota se non disponibile",
      "relatedTickers": ["solo ticker pertinenti dalla lista monitorata o espliciti nell'articolo"],
      "relatedSectors": ["es. Banche, Tecnologia, Energia"]
    }
  ],
  "events": [
    {
      "title": "Nome evento economico, riunione banca centrale, asta o trimestrale",
      "eventDate": "YYYY-MM-DD (tra ${today} e i prossimi 30 giorni)",
      "eventType": "MACRO | BANCA_CENTRALE | TRIMESTRALE | ASTE_TITOLI | ALTRO",
      "importance": "ALTO | MEDIO | BASSO",
      "region": "USA | Area Euro | Italia | Regno Unito | Cina | Globale",
      "ticker": "Ticker eventuale (es. AAPL) oppure stringa vuota",
      "description": "Cosa aspettarsi e perché conta per i mercati (1-2 frasi)",
      "sourceName": "Fonte verificata",
      "sourceUrl": "URL reale verificato oppure stringa vuota"
    }
  ]
}

Regole rigorose:
- Restituisci tra 6 e 10 notizie reali e tra 6 e 10 eventi futuri reali verificati via Google Search.
- Non inventare mai numeri, date di eventi o URL non verificati.
- Tutto il testo deve essere in italiano chiaro, professionale e obiettivo.`;

  const rssOnlyPrompt = `Oggi è ${today}. Sei un analista finanziario per un investitore privato italiano.
Devi tradurre, sintetizzare, classificare e interpretare ESCLUSIVAMENTE le notizie reali presenti nei seguenti feed RSS ufficiali appena raccolti.

Titoli e benchmark monitorati dall'utente: ${tickers.length > 0 ? tickers.join(', ') : 'SWDA.MI, VWCE.DE, CSSPX.MI, ^GSPC'}.
Settori monitorati: ${sectors.length > 0 ? sectors.join(', ') : 'Azionario Globale, Tecnologia, Energia, Finanza, Obbligazionario'}.

Feed RSS reali raccolti:
${rssContextText}

Rispondi ESCLUSIVAMENTE con un oggetto JSON valido (nessun testo prima o dopo):
{
  "news": [
    {
      "title": "Titolo chiaro in italiano (max 180 caratteri)",
      "summary": "Sintesi fedele in italiano del fatto riportato nel feed RSS (1-3 frasi, max 700 caratteri)",
      "interpretation": "Impatto concreto sui mercati, tassi o sui titoli monitorati (1-2 frasi, max 500 caratteri)",
      "category": "MACRO | BANCHE_CENTRALI | GEOPOLITICA | AZIENDE | SETTORI | MATERIE_PRIME",
      "impactLevel": "ALTO | MEDIO | BASSO",
      "sentiment": "POSITIVO | NEUTRALE | NEGATIVO",
      "publishedDate": "YYYY-MM-DD (data dell'articolo RSS)",
      "sourceName": "Nome esatto della fonte RSS",
      "sourceUrl": "URL esatto copiato dalla lista RSS sopra",
      "relatedTickers": ["solo ticker pertinenti dalla lista monitorata"],
      "relatedSectors": ["massimo 3 settori pertinenti"]
    }
  ],
  "events": []
}

Regole rigorose:
- Usa SOLO i fatti e gli URL della lista RSS sopra: NON inventare notizie, date future o URL.
- Lascia "events" sempre vuoto ([]).`;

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
      // Tier 2: Wait briefly and fallback to lighter gemini-3.1-flash-lite + Google Search Grounding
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

  // Tier 3: If Google Search Grounding failed (e.g. search quota exhausted) but we have real RSS items,
  // classify & summarize the real RSS items with gemini-3.1-flash-lite without googleSearch tool.
  if (!response && rssItems.length > 0) {
    await sleep(700);
    try {
      geminiCallsCount += 1;
      response = await ai.models.generateContent({
        model: 'gemini-3.1-flash-lite',
        contents: rssOnlyPrompt,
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
    const chunks = usedSearchGrounding
      ? response.candidates?.[0]?.groundingMetadata?.groundingChunks || []
      : [];
    const groundingSources: GroundingSourceItem[] = [];
    const allowedUrls = new Set<string>(rssAllowedUrls);

    for (const chunk of chunks) {
      const uri = sanitizeHttpUrl(chunk?.web?.uri);
      const title = (chunk?.web?.title || '').trim().slice(0, 120);
      if (uri && !allowedUrls.has(uri)) {
        allowedUrls.add(uri);
        groundingSources.push({ title: title || uri, url: uri });
      }
    }
    for (const r of rssItems) {
      groundingSources.push({ title: `${r.sourceName}: ${r.title.slice(0, 60)}`, url: r.link });
    }

    const parsed = extractJsonObject(rawText);
    if (!parsed) {
      throw new Error('La risposta di Gemini non conteneva un formato JSON interpretabile.');
    }

    const newsOut: NormalizedNewsItem[] = [];
    const rawNews = Array.isArray(parsed.news) ? parsed.news : [];
    for (const item of rawNews.slice(0, 12)) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const title = typeof obj.title === 'string' ? obj.title.trim().slice(0, 200) : '';
      const summary = typeof obj.summary === 'string' ? obj.summary.trim().slice(0, 900) : '';
      if (!title || !summary) continue;

      const catRaw = typeof obj.category === 'string' ? obj.category.trim().toUpperCase() : 'MACRO';
      const category: NewsCategory = VALID_CATEGORIES.has(catRaw as NewsCategory)
        ? (catRaw as NewsCategory)
        : 'MACRO';

      const impRaw = typeof obj.impactLevel === 'string' ? obj.impactLevel.trim().toUpperCase() : 'MEDIO';
      const impactLevel: NewsImpactLevel = VALID_IMPACT.has(impRaw as NewsImpactLevel)
        ? (impRaw as NewsImpactLevel)
        : 'MEDIO';

      const sentRaw = typeof obj.sentiment === 'string' ? obj.sentiment.trim().toUpperCase() : 'NEUTRALE';
      const sentiment: NewsSentiment = VALID_SENTIMENT.has(sentRaw as NewsSentiment)
        ? (sentRaw as NewsSentiment)
        : 'NEUTRALE';

      const pubRaw = typeof obj.publishedDate === 'string' ? obj.publishedDate.trim() : today;
      const publishedDate = isValidIsoDate(pubRaw) ? pubRaw : today;

      const sourceName =
        typeof obj.sourceName === 'string' && obj.sourceName.trim()
          ? obj.sourceName.trim().slice(0, 80)
          : usedSearchGrounding
            ? 'Google Search Grounding'
            : 'Feed RSS';

      let sourceUrl = resolveVerifiedUrl(
        obj.sourceUrl,
        sourceName,
        allowedUrls,
        groundingSources
      );

      // For RSS-only mode, guarantee verified RSS link
      if (!usedSearchGrounding && !rssAllowedUrls.has(sourceUrl)) {
        const matchedRss = rssItems.find(
          (r) =>
            r.sourceName.toLowerCase() === sourceName.toLowerCase() ||
            r.title.toLowerCase().includes(title.slice(0, 20).toLowerCase())
        );
        sourceUrl = matchedRss?.link || rssItems[newsOut.length % rssItems.length]?.link || '';
      }

      newsOut.push({
        title,
        summary,
        interpretation:
          typeof obj.interpretation === 'string'
            ? obj.interpretation.trim().slice(0, 700)
            : '',
        category,
        impactLevel,
        sentiment,
        publishedDate,
        sourceName,
        sourceUrl,
        relatedTickers: normalizeTickersList(obj.relatedTickers),
        relatedSectors: normalizeSectorsList(obj.relatedSectors),
        provider: usedSearchGrounding ? 'GEMINI_SEARCH' : 'RSS',
      });
    }

    const eventsOut: NormalizedEventItem[] = [];
    if (usedSearchGrounding) {
      const rawEvents = Array.isArray(parsed.events) ? parsed.events : [];
      for (const item of rawEvents.slice(0, 12)) {
        if (!item || typeof item !== 'object') continue;
        const obj = item as Record<string, unknown>;
        const title = typeof obj.title === 'string' ? obj.title.trim().slice(0, 180) : '';
        const eventDate =
          typeof obj.eventDate === 'string' ? obj.eventDate.trim() : '';
        if (!title || !isValidIsoDate(eventDate)) continue;

        const typeRaw =
          typeof obj.eventType === 'string' ? obj.eventType.trim().toUpperCase() : 'MACRO';
        const eventType: EventType = VALID_EVENT_TYPES.has(typeRaw as EventType)
          ? (typeRaw as EventType)
          : 'MACRO';

        const impRaw =
          typeof obj.importance === 'string' ? obj.importance.trim().toUpperCase() : 'MEDIO';
        const importance: NewsImpactLevel = VALID_IMPACT.has(impRaw as NewsImpactLevel)
          ? (impRaw as NewsImpactLevel)
          : 'MEDIO';

        const tickerRaw =
          typeof obj.ticker === 'string' ? obj.ticker.trim().toUpperCase().slice(0, 24) : '';
        const ticker = /^[A-Za-z0-9.\-_:\^]{1,24}$/.test(tickerRaw) ? tickerRaw : '';

        const sourceName =
          typeof obj.sourceName === 'string' && obj.sourceName.trim()
            ? obj.sourceName.trim().slice(0, 80)
            : 'Calendario Web';

        const sourceUrl = resolveVerifiedUrl(
          obj.sourceUrl,
          sourceName,
          allowedUrls,
          groundingSources
        );

        eventsOut.push({
          title,
          eventDate,
          eventType,
          importance,
          region:
            typeof obj.region === 'string' && obj.region.trim()
              ? obj.region.trim().slice(0, 40)
              : 'Globale',
          ticker,
          description:
            typeof obj.description === 'string' ? obj.description.trim().slice(0, 500) : '',
          sourceName,
          sourceUrl,
          provider: 'GEMINI_SEARCH',
        });
      }
    }

    if (newsOut.length === 0 && rssItems.length > 0) {
      throw new Error('Nessuna notizia valida estratta dalla risposta Gemini.');
    }

    return {
      fetchedAtIso,
      fetchedAtMs,
      geminiConfigured: true,
      geminiUsed: true,
      geminiCallsCount,
      rssCount: rssItems.length,
      groundingSources: groundingSources.slice(0, 16),
      news: newsOut,
      events: eventsOut,
      warning: usedSearchGrounding
        ? ''
        : 'Notizie ufficiali dai feed RSS analizzate con Gemini Lite (ricerca Google Search live temporaneamente limitata dalla quota gratuita).',
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Errore Gemini API.';
    const isQuota = isRetryableGeminiError(errMsg);

    if (rssItems.length > 0) {
      const fallbackNews: NormalizedNewsItem[] = rssItems
        .slice(0, 10)
        .map((item) => classifyRssItemDeterministically(item, tickers, today));

      return {
        fetchedAtIso,
        fetchedAtMs,
        geminiConfigured: true,
        geminiUsed: false,
        geminiCallsCount,
        rssCount: rssItems.length,
        groundingSources: rssItems.map((r) => ({ title: r.sourceName, url: r.link })),
        news: fallbackNews,
        events: [],
        warning: isQuota
          ? 'Quota gratuita Gemini temporaneamente esaurita: notizie RSS ufficiali aggiornate e classificate localmente.'
          : `Analisi Gemini non riuscita (${errMsg.slice(0, 100)}): mostrati i titoli RSS classificati localmente.`,
      };
    }

    throw new Error(
      isQuota
        ? 'Limite gratuito di richieste Gemini temporaneamente raggiunto. Riprova tra qualche minuto.'
        : `Impossibile aggiornare notizie ed eventi da Gemini: ${errMsg.slice(0, 160)}`
    );
  }
}
