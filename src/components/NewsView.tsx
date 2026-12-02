import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  ExternalLink,
  Newspaper,
  RefreshCw,
  Search,
  Sparkles,
} from 'lucide-react';
import {
  formatDateIt,
  formatDateTimeIt,
  getTodayIsoDate,
  normalizeSymbolKey,
} from '../lib/portfolioEngine';
import { refreshNewsAndEventsOnly } from '../services/marketRefreshService';
import {
  CatalogProduct,
  EVENT_TYPE_LABELS,
  EventType,
  MarketEventItem,
  MarketFundamental,
  MarketNewsItem,
  NEWS_CATEGORY_LABELS,
  NewsCategory,
  NewsImpactLevel,
  OpenPosition,
  PortfolioNewsLink,
} from '../types/portfolio';

interface NewsViewProps {
  userId: string;
  news: MarketNewsItem[];
  events: MarketEventItem[];
  fundamentals: MarketFundamental[];
  catalog: CatalogProduct[];
  openPositions: OpenPosition[];
  newsLinksById: Record<string, PortfolioNewsLink>;
  onAnalyzeTicker: (ticker: string) => void;
}

interface MergedCalendarEvent {
  id: string;
  title: string;
  eventDate: string;
  eventType: EventType;
  importance: NewsImpactLevel;
  region: string;
  ticker: string;
  description: string;
  sourceName: string;
  sourceUrl: string;
  providerLabel: string;
  inPortfolioOrWatchlist: boolean;
}

function diffDaysFromToday(isoDate: string, todayIso: string): number {
  const d1 = Date.parse(`${todayIso}T00:00:00Z`);
  const d2 = Date.parse(`${isoDate}T00:00:00Z`);
  if (!Number.isFinite(d1) || !Number.isFinite(d2)) return 0;
  return Math.round((d2 - d1) / (24 * 60 * 60 * 1000));
}

function formatRelativeDayLabel(deltaDays: number): string {
  if (deltaDays === 0) return 'Oggi';
  if (deltaDays === 1) return 'Domani';
  if (deltaDays > 1) return `Tra ${deltaDays} gg`;
  if (deltaDays === -1) return 'Ieri';
  return `${Math.abs(deltaDays)} gg fa`;
}

function getImpactTextClass(impact: NewsImpactLevel): string {
  if (impact === 'ALTO') return 'text-red-700 font-semibold';
  if (impact === 'MEDIO') return 'text-amber-700 font-medium';
  return 'text-slate-500';
}

function getSentimentTextClass(sentiment: MarketNewsItem['sentiment']): string {
  if (sentiment === 'POSITIVO') return 'text-emerald-700';
  if (sentiment === 'NEGATIVO') return 'text-red-700';
  return 'text-slate-600';
}

export const NewsView: React.FC<NewsViewProps> = ({
  userId,
  news,
  events,
  fundamentals,
  catalog,
  openPositions,
  newsLinksById,
  onAnalyzeTicker,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | NewsCategory>('ALL');
  const [impactFilter, setImpactFilter] = useState<'ALL' | 'HIGH_ONLY' | 'HIGH_MED'>('ALL');
  const [onlyPortfolioLinked, setOnlyPortfolioLinked] = useState(false);
  const [eventFilter, setEventFilter] = useState<'ALL' | 'HIGH' | 'EARNINGS' | 'MACRO'>('ALL');
  const [includeRecentPast, setIncludeRecentPast] = useState(false);

  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncWarning, setSyncWarning] = useState<string | null>(null);
  const [groundingSources, setGroundingSources] = useState<
    Array<{ title: string; url: string }>
  >([]);

  const today = getTodayIsoDate();

  const trackedSymbols = useMemo(() => {
    const set = new Set<string>();
    for (const p of openPositions) set.add(normalizeSymbolKey(p.ticker));
    for (const c of catalog) {
      if (c.inWatchlist && c.active) set.add(normalizeSymbolKey(c.ticker));
    }
    return set;
  }, [openPositions, catalog]);

  const catalogByTicker = useMemo(() => {
    const map = new Map<string, CatalogProduct>();
    for (const c of catalog) {
      map.set(normalizeSymbolKey(c.ticker), c);
    }
    return map;
  }, [catalog]);

  const latestSyncIso = useMemo(() => {
    let bestMs = 0;
    let bestIso = '';
    for (const n of news) {
      if (n.fetchedAtMs > bestMs) {
        bestMs = n.fetchedAtMs;
        bestIso = n.fetchedAtIso;
      }
    }
    for (const e of events) {
      if (e.fetchedAtMs > bestMs) {
        bestMs = e.fetchedAtMs;
        bestIso = e.fetchedAtIso;
      }
    }
    return bestIso;
  }, [news, events]);

  const handleManualSync = async () => {
    if (syncing) return;
    setSyncing(true);
    setSyncError(null);
    setSyncWarning(null);
    try {
      const res = await refreshNewsAndEventsOnly({
        userId,
        openPositions,
        catalog,
      });
      if (res.groundingSources.length > 0) {
        setGroundingSources(res.groundingSources);
      }
      if (res.warning) {
        setSyncWarning(res.warning);
      }
    } catch (err) {
      setSyncError(
        err instanceof Error ? err.message : 'Errore durante la sincronizzazione notizie.'
      );
    } finally {
      setSyncing(false);
    }
  };

  const filteredNews = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return news.filter((item) => {
      if (categoryFilter !== 'ALL' && item.category !== categoryFilter) return false;
      if (impactFilter === 'HIGH_ONLY' && item.impactLevel !== 'ALTO') return false;
      if (impactFilter === 'HIGH_MED' && item.impactLevel === 'BASSO') return false;
      if (onlyPortfolioLinked && !newsLinksById[item.id]) return false;
      if (q) {
        const hay = [
          item.title,
          item.summary,
          item.interpretation,
          item.sourceName,
          ...item.relatedTickers,
          ...item.relatedSectors,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [news, categoryFilter, impactFilter, onlyPortfolioLinked, newsLinksById, searchQuery]);

  const linkedNewsCount = useMemo(
    () => news.filter((item) => Boolean(newsLinksById[item.id])).length,
    [news, newsLinksById]
  );

  const mergedEvents = useMemo<MergedCalendarEvent[]>(() => {
    const list: MergedCalendarEvent[] = [];
    const seenTickerDates = new Set<string>();

    for (const ev of events) {
      const cleanTicker = ev.ticker ? normalizeSymbolKey(ev.ticker) : '';
      if (cleanTicker) {
        seenTickerDates.add(`${cleanTicker}|${ev.eventDate}`);
      }
      list.push({
        id: ev.id,
        title: ev.title,
        eventDate: ev.eventDate,
        eventType: ev.eventType,
        importance: ev.importance,
        region: ev.region,
        ticker: cleanTicker,
        description: ev.description,
        sourceName: ev.sourceName,
        sourceUrl: ev.sourceUrl,
        providerLabel: ev.provider === 'GEMINI_SEARCH' ? 'Gemini Search' : 'Yahoo Finance',
        inPortfolioOrWatchlist: cleanTicker ? trackedSymbols.has(cleanTicker) : false,
      });
    }

    // Automatically surface upcoming earnings dates already collected in marketFundamentals
    for (const fund of fundamentals) {
      if (!fund.nextEarningsDate || !/^\d{4}-\d{2}-\d{2}$/.test(fund.nextEarningsDate)) {
        continue;
      }
      const sym = normalizeSymbolKey(fund.symbolKey);
      const dedupKey = `${sym}|${fund.nextEarningsDate}`;
      if (seenTickerDates.has(dedupKey)) continue;
      seenTickerDates.add(dedupKey);

      const catItem = catalogByTicker.get(sym);
      const displayName = catItem ? catItem.name : sym;
      list.push({
        id: `fund_earnings_${sym}_${fund.nextEarningsDate}`,
        title: `Trimestrale ${displayName} (${sym})`,
        eventDate: fund.nextEarningsDate,
        eventType: 'TRIMESTRALE',
        importance: trackedSymbols.has(sym) ? 'ALTO' : 'MEDIO',
        region: fund.country || catItem?.geography || 'Internazionale',
        ticker: sym,
        description:
          'Data stimata di pubblicazione risultati trimestrali estratta dai dati fondamentali del titolo.',
        sourceName: fund.provider || 'Yahoo Finance',
        sourceUrl: '',
        providerLabel: 'Dati Fondamentali',
        inPortfolioOrWatchlist: trackedSymbols.has(sym),
      });
    }

    return list
      .filter((ev) => {
        const delta = diffDaysFromToday(ev.eventDate, today);
        if (!includeRecentPast && delta < 0) return false;
        if (includeRecentPast && delta < -7) return false;
        if (eventFilter === 'HIGH' && ev.importance !== 'ALTO') return false;
        if (eventFilter === 'EARNINGS' && ev.eventType !== 'TRIMESTRALE') return false;
        if (
          eventFilter === 'MACRO' &&
          ev.eventType !== 'MACRO' &&
          ev.eventType !== 'BANCA_CENTRALE' &&
          ev.eventType !== 'ASTE_TITOLI'
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => a.eventDate.localeCompare(b.eventDate));
  }, [events, fundamentals, catalogByTicker, trackedSymbols, today, includeRecentPast, eventFilter]);

  return (
    <div className="space-y-6">
      {/* Header / Sync Controls */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-teal-700 shrink-0" />
            <h2 className="text-sm font-semibold text-slate-900">
              Analisi notizie, contesto globale e calendario eventi
            </h2>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Raccolta tramite Gemini Search grounding (modello <span className="font-mono">gemini-4-hydrogen</span>) e feed RSS gratuiti su titoli in portafoglio, watchlist e macroeconomia globale. Aggiornamento esclusivamente su richiesta manuale (nessun consumo di token all’apertura).
          </p>
          {latestSyncIso && (
            <p className="text-[11px] text-slate-500 font-mono tabular-nums">
              Ultimo aggiornamento cache: {formatDateTimeIt(latestSyncIso)} · {news.length} notizie · {mergedEvents.length} eventi in vista
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={handleManualSync}
          disabled={syncing}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 min-h-[42px]"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
          <span>{syncing ? 'Raccolta in corso...' : 'Aggiorna notizie ed eventi'}</span>
        </button>
      </section>

      {syncError && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-start gap-3 text-xs text-red-900">
          <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Aggiornamento notizie non completato</p>
            <p className="mt-0.5 text-red-800">
              {syncError} Restano visualizzate le notizie e gli eventi salvati in cache su Firestore.
            </p>
          </div>
        </div>
      )}

      {syncWarning && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3 text-xs text-amber-900">
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <p>{syncWarning}</p>
        </div>
      )}

      {/* Main Split: News Feed (7 cols) + Economic/Earnings Calendar (5 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: News Feed */}
        <section
          aria-label="Notizie finanziarie e analisi"
          className="xl:col-span-7 space-y-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Newspaper className="w-4 h-4 text-slate-700" />
                <h3 className="text-sm font-semibold text-slate-900">
                  Notizie e impatto sui mercati
                </h3>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {filteredNews.length}/{news.length} articoli
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filtra titolo, ticker, settore..."
                  className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <select
                aria-label="Filtra categoria notizia"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | NewsCategory)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="ALL">Tutte le categorie</option>
                {(Object.keys(NEWS_CATEGORY_LABELS) as NewsCategory[]).map((cat) => (
                  <option key={cat} value={cat}>
                    {NEWS_CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filtra livello di impatto"
                value={impactFilter}
                onChange={(e) =>
                  setImpactFilter(e.target.value as 'ALL' | 'HIGH_ONLY' | 'HIGH_MED')
                }
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="ALL">Tutti gli impatti</option>
                <option value="HIGH_ONLY">Solo impatto Alto</option>
                <option value="HIGH_MED">Impatto Alto e Medio</option>
              </select>
            </div>

            <div className="flex items-center justify-between gap-3 pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={onlyPortfolioLinked}
                  onChange={(e) => setOnlyPortfolioLinked(e.target.checked)}
                  className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                />
                <span>Solo collegate a portafoglio / watchlist ({linkedNewsCount})</span>
              </label>
            </div>
          </div>

          {filteredNews.length === 0 ? (
            <div className="bg-white border border-dashed border-slate-300 rounded-xl p-8 text-center space-y-3">
              <p className="text-sm font-medium text-slate-900">
                {news.length === 0
                  ? 'Nessuna notizia ancora raccolta in cache'
                  : 'Nessuna notizia corrisponde ai filtri selezionati'}
              </p>
              <p className="text-xs text-slate-600 max-w-md mx-auto">
                {news.length === 0
                  ? 'Premi "Aggiorna notizie ed eventi" per avviare la prima analisi con Gemini Search grounding e feed RSS.'
                  : 'Modifica i filtri di categoria, impatto o ricerca per visualizzare gli altri articoli salvati.'}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredNews.map((item) => (
                <article
                  key={item.id}
                  className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex flex-wrap items-center gap-2 text-slate-600">
                      <span className="font-medium text-slate-900">
                        {NEWS_CATEGORY_LABELS[item.category]}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className={getImpactTextClass(item.impactLevel)}>
                        Impatto {item.impactLevel.toLowerCase()}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className={getSentimentTextClass(item.sentiment)}>
                        Tono {item.sentiment.toLowerCase()}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 font-mono text-slate-500 tabular-nums">
                      <span>{formatDateIt(item.publishedDate)}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {item.provider === 'GEMINI_SEARCH' ? 'Gemini Search' : 'RSS'}
                      </span>
                    </div>
                  </div>

                  <h4 className="text-sm font-semibold text-slate-900 leading-snug">
                    {item.title}
                  </h4>

                  <p className="text-xs text-slate-700 leading-relaxed">{item.summary}</p>

                  {item.interpretation && (
                    <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1">
                      <p className="text-[11px] font-semibold text-slate-800">
                        Lettura per i mercati
                      </p>
                      <p className="text-xs text-slate-700 leading-relaxed">
                        {item.interpretation}
                      </p>
                    </div>
                  )}

                  {newsLinksById[item.id] && (
                    <div className="bg-teal-50/70 border border-teal-200 rounded-lg p-3 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className="font-semibold text-teal-900">
                          Collegamento al tuo portafoglio / watchlist
                        </span>
                        <span
                          className={`font-semibold ${
                            newsLinksById[item.id].direction === 'FAVOREVOLE'
                              ? 'text-emerald-700'
                              : newsLinksById[item.id].direction === 'ATTENZIONE'
                                ? 'text-red-700'
                                : 'text-slate-700'
                          }`}
                        >
                          {newsLinksById[item.id].direction === 'FAVOREVOLE'
                            ? 'Impatto favorevole'
                            : newsLinksById[item.id].direction === 'ATTENZIONE'
                              ? 'Richiede attenzione'
                              : 'Impatto neutrale'}
                        </span>
                      </div>
                      <p className="text-xs text-teal-900 leading-relaxed">
                        {newsLinksById[item.id].summaryReason}
                      </p>
                    </div>
                  )}

                  <div className="pt-1 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {item.relatedTickers.map((t) => {
                        const isTracked = trackedSymbols.has(normalizeSymbolKey(t));
                        return (
                          <button
                            key={t}
                            type="button"
                            onClick={() => onAnalyzeTicker(t)}
                            title={`Apri analisi tecnica e fondamentale di ${t}`}
                            className={`px-2 py-1 text-[11px] font-mono rounded border transition-colors ${
                              isTracked
                                ? 'bg-teal-50 border-teal-300 text-teal-800 hover:bg-teal-100 font-medium'
                                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            {t}
                          </button>
                        );
                      })}
                      {item.relatedSectors.map((sec) => (
                        <span
                          key={sec}
                          className="text-[11px] text-slate-500 px-1.5 py-0.5"
                        >
                          {sec}
                        </span>
                      ))}
                    </div>

                    <div className="text-xs shrink-0">
                      {item.sourceUrl ? (
                        <a
                          href={item.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-teal-700 hover:text-teal-800"
                        >
                          <span>{item.sourceName}</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      ) : (
                        <span className="text-slate-500">{item.sourceName}</span>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}

          {groundingSources.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
              <p className="text-xs font-semibold text-slate-800">
                Fonti web verificate dell’ultima ricerca Google Search ({groundingSources.length})
              </p>
              <ul className="space-y-1 text-xs">
                {groundingSources.slice(0, 8).map((src) => (
                  <li key={src.url} className="truncate">
                    <a
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-teal-700 hover:text-teal-800 hover:underline max-w-full truncate"
                    >
                      <ExternalLink className="w-3 h-3 shrink-0" />
                      <span className="truncate">{src.title}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        {/* Right: Economic & Earnings Calendar */}
        <section
          aria-label="Calendario eventi economici e trimestrali"
          className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-slate-700" />
                <h3 className="text-sm font-semibold text-slate-900">
                  Calendario eventi e trimestrali
                </h3>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {mergedEvents.length} in agenda
              </span>
            </div>

            <p className="text-xs text-slate-500">
              Riunioni BCE/Fed, dati macro, aste titoli e trimestrali rilevate anche dai fondamentali dei tuoi titoli.
            </p>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <select
                aria-label="Filtra tipo evento"
                value={eventFilter}
                onChange={(e) =>
                  setEventFilter(e.target.value as 'ALL' | 'HIGH' | 'EARNINGS' | 'MACRO')
                }
                className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="ALL">Tutti gli eventi</option>
                <option value="HIGH">Solo alta importanza</option>
                <option value="MACRO">Banche Centrali, Macro e Aste</option>
                <option value="EARNINGS">Solo trimestrali</option>
              </select>

              <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeRecentPast}
                  onChange={(e) => setIncludeRecentPast(e.target.checked)}
                  className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                />
                <span>Includi ultimi 7 gg</span>
              </label>
            </div>
          </div>

          {mergedEvents.length === 0 ? (
            <div className="border border-dashed border-slate-200 rounded-lg p-6 text-center space-y-2">
              <p className="text-xs font-medium text-slate-800">
                Nessun evento in calendario per questo filtro
              </p>
              <p className="text-xs text-slate-500">
                Aggiorna notizie ed eventi oppure aggiungi azioni alla watchlist per visualizzarne le date delle trimestrali.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {mergedEvents.map((ev) => {
                const delta = diffDaysFromToday(ev.eventDate, today);
                const relLabel = formatRelativeDayLabel(delta);
                return (
                  <div key={ev.id} className="py-3.5 first:pt-0 last:pb-0 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <div className="flex items-center gap-2 font-mono tabular-nums">
                        <span className="font-semibold text-slate-900">
                          {formatDateIt(ev.eventDate)}
                        </span>
                        <span
                          className={
                            delta === 0
                              ? 'text-teal-700 font-semibold'
                              : delta > 0 && delta <= 5
                                ? 'text-amber-700 font-medium'
                                : 'text-slate-500'
                          }
                        >
                          ({relLabel})
                        </span>
                      </div>
                      <span className={getImpactTextClass(ev.importance)}>
                        {ev.importance}
                      </span>
                    </div>

                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-semibold text-slate-900 leading-snug">
                        {ev.title}
                      </p>
                      {ev.ticker && (
                        <button
                          type="button"
                          onClick={() => onAnalyzeTicker(ev.ticker)}
                          className={`px-1.5 py-0.5 text-[11px] font-mono rounded border shrink-0 transition-colors ${
                            ev.inPortfolioOrWatchlist
                              ? 'bg-teal-50 border-teal-300 text-teal-800 hover:bg-teal-100'
                              : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          {ev.ticker}
                        </button>
                      )}
                    </div>

                    <p className="text-[11px] text-slate-500">
                      {EVENT_TYPE_LABELS[ev.eventType]} · {ev.region} · {ev.providerLabel}
                    </p>

                    {ev.description && (
                      <p className="text-xs text-slate-600 leading-relaxed">
                        {ev.description}
                      </p>
                    )}

                    {ev.sourceUrl && (
                      <div className="pt-0.5">
                        <a
                          href={ev.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-700 hover:text-teal-800"
                        >
                          <span>{ev.sourceName || 'Fonte'}</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
