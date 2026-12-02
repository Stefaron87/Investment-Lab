import React, { useEffect, useMemo, useState } from 'react';
import { Bot, RefreshCw, Search } from 'lucide-react';
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { computeTechnicalAnalysis } from '../lib/technicalEngine';
import {
  formatDateIt,
  formatDateTimeIt,
  formatNativeCurrency,
  formatNumber,
  formatPct,
  normalizeSymbolKey,
} from '../lib/portfolioEngine';
import { refreshSingleProductAnalysis } from '../services/marketRefreshService';
import {
  ASSET_TYPE_SHORT,
  CatalogAssetType,
  CatalogProduct,
  CurrencyCode,
  MarketConfig,
  MarketFundamental,
  MarketHistorySeries,
  MarketQuote,
  OpenPosition,
  TechnicalTimeframe,
} from '../types/portfolio';

interface AnalysisViewProps {
  userId: string;
  selectedTicker: string;
  onSelectTicker: (ticker: string) => void;
  catalog: CatalogProduct[];
  openPositions: OpenPosition[];
  marketQuotes: MarketQuote[];
  marketHistory: MarketHistorySeries[];
  marketFundamentals: MarketFundamental[];
  marketConfig: MarketConfig | null;
  onBuyProduct: (product: CatalogProduct, quote?: MarketQuote) => void;
  onAskAssistant?: (prompt?: string) => void;
}

interface SelectableAsset {
  ticker: string;
  name: string;
  isin: string;
  assetType: CatalogAssetType;
  currency: CurrencyCode;
  group: 'POSITIONS' | 'WATCHLIST' | 'CATALOG';
  catalogProduct?: CatalogProduct;
}

const TIMEFRAME_BARS: Record<TechnicalTimeframe, number> = {
  '1M': 22,
  '3M': 65,
  '6M': 130,
  '1Y': 260,
};

function formatLargeCurrency(value: number | null, currency: CurrencyCode): string {
  if (value === null || !Number.isFinite(value)) return '—';
  const symbol = currency === 'EUR' ? '€' : currency === 'GBP' ? '£' : currency === 'CHF' ? 'CHF ' : currency === 'DKK' ? 'kr ' : '$';
  if (value >= 1e12) return `${symbol}${formatNumber(value / 1e12, 2)} T`;
  if (value >= 1e9) return `${symbol}${formatNumber(value / 1e9, 2)} Mld`;
  if (value >= 1e6) return `${symbol}${formatNumber(value / 1e6, 1)} Mln`;
  return formatNativeCurrency(value, currency);
}

function formatNullableMetric(
  value: number | null,
  suffix = '',
  decimals = 2,
  withSign = false
): string {
  if (value === null || !Number.isFinite(value)) return '—';
  if (suffix === '%' && withSign) return formatPct(value);
  const formatted = formatNumber(value, decimals);
  const sign = withSign && value > 0 ? '+' : '';
  return `${sign}${formatted}${suffix}`;
}

export const AnalysisView: React.FC<AnalysisViewProps> = ({
  userId,
  selectedTicker,
  onSelectTicker,
  catalog,
  openPositions,
  marketQuotes,
  marketHistory,
  marketFundamentals,
  marketConfig,
  onBuyProduct,
  onAskAssistant,
}) => {
  const [subTab, setSubTab] = useState<'technical' | 'fundamental'>('technical');
  const [timeframe, setTimeframe] = useState<TechnicalTimeframe>('6M');
  const [showSmas, setShowSmas] = useState(true);
  const [showBollinger, setShowBollinger] = useState(false);
  const [filterQuery, setFilterQuery] = useState('');
  const [refreshingSingle, setRefreshingSingle] = useState(false);
  const [singleWarnings, setSingleWarnings] = useState<string[]>([]);

  const selectableAssets = useMemo<SelectableAsset[]>(() => {
    const map = new Map<string, SelectableAsset>();
    const openSet = new Set(openPositions.map((p) => normalizeSymbolKey(p.ticker)));

    for (const p of openPositions) {
      const sym = normalizeSymbolKey(p.ticker);
      const cat = catalog.find((c) => normalizeSymbolKey(c.ticker) === sym);
      map.set(sym, {
        ticker: sym,
        name: p.productName,
        isin: p.isin,
        assetType: p.assetType,
        currency: p.currency,
        group: 'POSITIONS',
        catalogProduct: cat,
      });
    }

    for (const c of catalog) {
      const sym = normalizeSymbolKey(c.ticker);
      if (map.has(sym)) continue;
      if (!c.active && !c.isBenchmark && !openSet.has(sym)) continue;
      map.set(sym, {
        ticker: sym,
        name: c.name,
        isin: c.isin,
        assetType: c.assetType,
        currency: c.currency,
        group: c.inWatchlist || c.isBenchmark ? 'WATCHLIST' : 'CATALOG',
        catalogProduct: c,
      });
    }

    return Array.from(map.values());
  }, [catalog, openPositions]);

  const filteredAssets = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    if (!q) return selectableAssets;
    return selectableAssets.filter(
      (a) =>
        a.ticker.toLowerCase().includes(q) ||
        a.name.toLowerCase().includes(q) ||
        a.isin.toLowerCase().includes(q)
    );
  }, [selectableAssets, filterQuery]);

  const activeAsset = useMemo(() => {
    const norm = normalizeSymbolKey(selectedTicker);
    return (
      selectableAssets.find((a) => a.ticker === norm) ||
      selectableAssets[0] ||
      null
    );
  }, [selectableAssets, selectedTicker]);

  useEffect(() => {
    if (activeAsset && normalizeSymbolKey(selectedTicker) !== activeAsset.ticker) {
      onSelectTicker(activeAsset.ticker);
    }
  }, [activeAsset, selectedTicker, onSelectTicker]);

  useEffect(() => {
    setSingleWarnings([]);
  }, [activeAsset?.ticker]);

  const quote = useMemo(
    () =>
      activeAsset
        ? marketQuotes.find((q) => normalizeSymbolKey(q.symbolKey) === activeAsset.ticker)
        : undefined,
    [marketQuotes, activeAsset]
  );

  const historySeries = useMemo(
    () =>
      activeAsset
        ? marketHistory.find((h) => normalizeSymbolKey(h.symbolKey) === activeAsset.ticker)
        : undefined,
    [marketHistory, activeAsset]
  );

  const fundamental = useMemo(
    () =>
      activeAsset
        ? marketFundamentals.find(
            (f) => normalizeSymbolKey(f.symbolKey) === activeAsset.ticker
          )
        : undefined,
    [marketFundamentals, activeAsset]
  );

  const tech = useMemo(
    () =>
      activeAsset
        ? computeTechnicalAnalysis(activeAsset.ticker, historySeries, quote)
        : null,
    [activeAsset, historySeries, quote]
  );

  const slicedTechSeries = useMemo(() => {
    if (!tech) return [];
    const maxBars = TIMEFRAME_BARS[timeframe];
    return tech.series.slice(-maxBars);
  }, [tech, timeframe]);

  const handleRefreshSingle = async () => {
    if (!activeAsset || refreshingSingle) return;
    setRefreshingSingle(true);
    setSingleWarnings([]);
    try {
      const res = await refreshSingleProductAnalysis({
        userId,
        symbol: activeAsset.ticker,
        assetType: activeAsset.assetType,
        catalogProduct: activeAsset.catalogProduct,
        provider: marketConfig?.preferredProvider || 'AUTO',
      });
      setSingleWarnings(res.warnings);
    } catch (err) {
      setSingleWarnings([
        err instanceof Error ? err.message : 'Errore durante l’aggiornamento del titolo.',
      ]);
    } finally {
      setRefreshingSingle(false);
    }
  };

  if (!activeAsset || !tech) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
        Nessun prodotto disponibile nel catalogo per l&apos;analisi.
      </div>
    );
  }

  const isEquity = activeAsset.assetType === 'AZIONE';
  const effectiveTer =
    fundamental?.terPct ??
    (activeAsset.catalogProduct && activeAsset.catalogProduct.terPct >= 0
      ? activeAsset.catalogProduct.terPct
      : null);
  const effectiveSector =
    fundamental?.sector || activeAsset.catalogProduct?.sector || '—';
  const effectiveCountry =
    fundamental?.country || activeAsset.catalogProduct?.geography || '—';

  const trendLabel =
    tech.trendRegime === 'RIALZISTA'
      ? 'Trend Rialzista'
      : tech.trendRegime === 'RIBASSISTA'
        ? 'Trend Ribassista'
        : tech.trendRegime === 'LATERALE'
          ? 'Trend Laterale'
          : 'Storico insufficiente';

  const trendColor =
    tech.trendRegime === 'RIALZISTA'
      ? 'text-emerald-700'
      : tech.trendRegime === 'RIBASSISTA'
        ? 'text-red-700'
        : 'text-slate-700';

  const groupedPositions = filteredAssets.filter((a) => a.group === 'POSITIONS');
  const groupedWatchlist = filteredAssets.filter((a) => a.group === 'WATCHLIST');
  const groupedCatalog = filteredAssets.filter((a) => a.group === 'CATALOG');

  return (
    <div className="space-y-6">
      {/* Barra selezione titolo + azioni */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1 min-w-0">
            <div className="relative sm:w-56 shrink-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={filterQuery}
                onChange={(e) => setFilterQuery(e.target.value)}
                placeholder="Filtra lista..."
                aria-label="Filtra prodotti analizzabili"
                className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600 min-h-[40px]"
              />
            </div>

            <select
              aria-label="Seleziona prodotto da analizzare"
              value={activeAsset.ticker}
              onChange={(e) => onSelectTicker(e.target.value)}
              className="flex-1 min-w-0 px-3 py-2 text-sm font-medium bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600 min-h-[40px]"
            >
              {groupedPositions.length > 0 && (
                <optgroup label="Posizioni aperte in portafoglio">
                  {groupedPositions.map((a) => (
                    <option key={a.ticker} value={a.ticker}>
                      {a.ticker} — {a.name}
                    </option>
                  ))}
                </optgroup>
              )}
              {groupedWatchlist.length > 0 && (
                <optgroup label="Watchlist e Benchmark">
                  {groupedWatchlist.map((a) => (
                    <option key={a.ticker} value={a.ticker}>
                      {a.ticker} — {a.name}
                    </option>
                  ))}
                </optgroup>
              )}
              {groupedCatalog.length > 0 && (
                <optgroup label="Altri prodotti attivi del catalogo">
                  {groupedCatalog.map((a) => (
                    <option key={a.ticker} value={a.ticker}>
                      {a.ticker} — {a.name}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleRefreshSingle}
              disabled={refreshingSingle}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-60 transition-colors whitespace-nowrap min-h-[40px]"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${refreshingSingle ? 'animate-spin' : ''}`}
              />
              <span>{refreshingSingle ? 'Aggiorno analisi...' : 'Aggiorna analisi titolo'}</span>
            </button>

            {onAskAssistant && (
              <button
                type="button"
                onClick={() =>
                  onAskAssistant(
                    `Spiegami il punteggio tecnico e fondamentale attuale di ${activeAsset.ticker} (${activeAsset.name}): come incidono SMA 20/50/200, MACD, RSI(14), fondamentali e come questo si riflette nel motore Strategia.`
                  )
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-teal-800 bg-teal-50/70 border border-teal-200 rounded-lg hover:bg-teal-50 transition-colors whitespace-nowrap min-h-[40px]"
              >
                <Bot className="w-3.5 h-3.5 text-teal-700" />
                <span>Spiega punteggio</span>
              </button>
            )}

            {activeAsset.catalogProduct && activeAsset.assetType !== 'INDICE' && (
              <button
                type="button"
                onClick={() => onBuyProduct(activeAsset.catalogProduct!, quote)}
                className="inline-flex items-center px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap min-h-[40px]"
              >
                Compra
              </button>
            )}
          </div>
        </div>

        {/* Scheda sintetica prodotto selezionato (zero pillole) */}
        <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900 truncate">
              {activeAsset.name}
            </h2>
            <p className="text-xs text-slate-500 font-mono mt-0.5">
              {activeAsset.ticker}
              {activeAsset.isin ? ` · ${activeAsset.isin}` : ''} ·{' '}
              {ASSET_TYPE_SHORT[activeAsset.assetType]} · {activeAsset.currency}
              {tech.barsCount > 0 ? ` · ${tech.barsCount} barre storiche` : ''}
            </p>
          </div>

          <div className="flex items-baseline gap-3 shrink-0 font-mono tabular-nums">
            <span className="text-lg font-semibold text-slate-900">
              {quote && quote.price > 0
                ? activeAsset.assetType === 'INDICE'
                  ? formatNumber(quote.price, 2)
                  : formatNativeCurrency(quote.price, quote.currency)
                : tech.latestClose > 0
                  ? formatNativeCurrency(tech.latestClose, activeAsset.currency)
                  : '—'}
            </span>
            {quote && (
              <span
                className={`text-xs font-medium ${
                  quote.changePct >= 0 ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                {formatPct(quote.changePct)} oggi
              </span>
            )}
          </div>
        </div>

        {singleWarnings.length > 0 && (
          <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
            {singleWarnings.join(' · ')}
          </div>
        )}
      </section>

      {/* Switch sezione Tecnica / Fondamentale */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Tipo di analisi"
          className="inline-flex bg-slate-200/70 p-1 rounded-lg self-start"
        >
          <button
            type="button"
            onClick={() => setSubTab('technical')}
            className={`px-4 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              subTab === 'technical'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Analisi Tecnica
          </button>
          <button
            type="button"
            onClick={() => setSubTab('fundamental')}
            className={`px-4 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              subTab === 'fundamental'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Fondamentali e Composizione
          </button>
        </div>

        {subTab === 'technical' && (
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={showSmas}
                onChange={(e) => setShowSmas(e.target.checked)}
                className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
              />
              <span>Medie Mobili (20/50/200)</span>
            </label>
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer ml-2">
              <input
                type="checkbox"
                checked={showBollinger}
                onChange={(e) => setShowBollinger(e.target.checked)}
                className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
              />
              <span>Bande di Bollinger</span>
            </label>

            <div
              role="group"
              aria-label="Finestra grafico tecnico"
              className="inline-flex bg-slate-100 p-0.5 rounded-lg border border-slate-200 ml-2"
            >
              {(['1M', '3M', '6M', '1Y'] as const).map((tf) => (
                <button
                  key={tf}
                  type="button"
                  onClick={() => setTimeframe(tf)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                    timeframe === tf
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tf}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {subTab === 'technical' ? (
        tech.barsCount === 0 ? (
          <section className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-3">
            <p className="text-sm font-medium text-slate-900">
              Serie storica non ancora presente per {activeAsset.ticker}
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              I titoli fuori da portafoglio e watchlist vengono scaricati solo su richiesta per
              risparmiare chiamate gratuite. Premi il pulsante qui sotto per calcolare subito tutti
              gli indicatori tecnici.
            </p>
            <button
              type="button"
              onClick={handleRefreshSingle}
              disabled={refreshingSingle}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 min-h-[40px]"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${refreshingSingle ? 'animate-spin' : ''}`}
              />
              <span>Scarica storico e fondamentali</span>
            </button>
          </section>
        ) : (
          <div className="space-y-6">
            {/* 4 KPI Tecnici */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
                <p className="text-xs text-slate-500">Punteggio e Regime Tecnico</p>
                <p className={`text-xl font-semibold font-mono tabular-nums ${trendColor}`}>
                  {tech.technicalScore !== null ? `${tech.technicalScore}/100` : '—'}
                </p>
                <p className="text-xs text-slate-600">{trendLabel}</p>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
                <p className="text-xs text-slate-500">RSI (14 giorni)</p>
                <p className="text-xl font-semibold font-mono tabular-nums text-slate-900">
                  {tech.rsi14 !== null ? formatNumber(tech.rsi14, 1) : '—'}
                </p>
                <p className="text-xs text-slate-600">
                  {tech.rsiState === 'IPERVENDUTO'
                    ? 'Ipervenduto (<30)'
                    : tech.rsiState === 'IPERCOMPRATO'
                      ? 'Ipercomprato (>70)'
                      : tech.rsiState === 'NEUTRALE'
                        ? 'Zona neutrale (30–70)'
                        : 'Barre insufficienti'}
                </p>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
                <p className="text-xs text-slate-500">Momentum MACD (12,26,9)</p>
                <p
                  className={`text-xl font-semibold font-mono tabular-nums ${
                    tech.macdState === 'RIALZISTA'
                      ? 'text-emerald-700'
                      : tech.macdState === 'RIBASSISTA'
                        ? 'text-red-700'
                        : 'text-slate-900'
                  }`}
                >
                  {tech.macdLine !== null ? formatNumber(tech.macdLine, 3) : '—'}
                </p>
                <p className="text-xs text-slate-600">
                  {tech.macdSignal !== null
                    ? `Segnale ${formatNumber(tech.macdSignal, 3)} · ${
                        tech.macdState === 'RIALZISTA'
                          ? 'Incrocio positivo'
                          : 'Incrocio negativo'
                      }`
                    : 'Barre insufficienti'}
                </p>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
                <p className="text-xs text-slate-500">Volatilità e Max 52 Sett.</p>
                <p className="text-xl font-semibold font-mono tabular-nums text-slate-900">
                  {tech.volatilityAnnPct !== null
                    ? `${formatNumber(tech.volatilityAnnPct, 1)}%`
                    : '—'}
                </p>
                <p className="text-xs text-slate-600 font-mono tabular-nums">
                  {tech.drawdownFrom52WHighPct !== null
                    ? `Dal max 52s: ${formatPct(tech.drawdownFrom52WHighPct)}`
                    : `Ultimo dato ${formatDateIt(tech.latestDate)}`}
                </p>
              </div>
            </div>

            {/* Grafico Prezzo + SMA + Bollinger */}
            <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Grafico prezzi e sovrapposizioni tecniche ({timeframe})
                  </h3>
                  <p className="text-xs text-slate-500">
                    Chiusure giornaliere aggiornate al {formatDateIt(tech.latestDate)}
                  </p>
                </div>
                <p className="text-xs font-mono text-slate-600 tabular-nums">
                  1M {formatNullableMetric(tech.return1M, '%', 2, true)} · 3M{' '}
                  {formatNullableMetric(tech.return3M, '%', 2, true)} · 6M{' '}
                  {formatNullableMetric(tech.return6M, '%', 2, true)} · 52S{' '}
                  {formatNullableMetric(tech.return52W, '%', 2, true)}
                </p>
              </div>

              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={slicedTechSeries}
                    margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis
                      dataKey="dateLabel"
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      minTickGap={24}
                    />
                    <YAxis
                      domain={['auto', 'auto']}
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      width={54}
                      tickFormatter={(v) => formatNumber(Number(v ?? 0), 2)}
                    />
                    <Tooltip
                      labelFormatter={(_, payload) => {
                        const pt = payload?.[0]?.payload as { date?: string } | undefined;
                        return pt?.date ? formatDateIt(pt.date) : '';
                      }}
                      formatter={(value, name) => [
                        value !== null && value !== undefined
                          ? formatNumber(Number(value), 4)
                          : '—',
                        String(name),
                      ]}
                      contentStyle={{
                        borderRadius: '8px',
                        border: '1px solid #E2E8F0',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Line
                      type="monotone"
                      dataKey="close"
                      name="Chiusura"
                      stroke="var(--chart-price-line)"
                      strokeWidth={2}
                      dot={false}
                    />
                    {showSmas && (
                      <Line
                        type="monotone"
                        dataKey="sma20"
                        name="SMA 20"
                        stroke="#0F766E"
                        strokeWidth={1.4}
                        dot={false}
                        connectNulls={false}
                      />
                    )}
                    {showSmas && (
                      <Line
                        type="monotone"
                        dataKey="sma50"
                        name="SMA 50"
                        stroke="#1D4ED8"
                        strokeWidth={1.4}
                        dot={false}
                        connectNulls={false}
                      />
                    )}
                    {showSmas && (
                      <Line
                        type="monotone"
                        dataKey="sma200"
                        name="SMA 200"
                        stroke="#B45309"
                        strokeWidth={1.6}
                        strokeDasharray="4 3"
                        dot={false}
                        connectNulls={false}
                      />
                    )}
                    {showBollinger && (
                      <Line
                        type="monotone"
                        dataKey="bbUpper"
                        name="BB Superiore"
                        stroke="#64748B"
                        strokeWidth={1}
                        strokeDasharray="3 3"
                        dot={false}
                        connectNulls={false}
                      />
                    )}
                    {showBollinger && (
                      <Line
                        type="monotone"
                        dataKey="bbLower"
                        name="BB Inferiore"
                        stroke="#64748B"
                        strokeWidth={1}
                        strokeDasharray="3 3"
                        dot={false}
                        connectNulls={false}
                      />
                    )}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </section>

            {/* Sub-grafici RSI(14) & MACD(12,26,9) */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <h3 className="text-sm font-semibold text-slate-900">
                  RSI (14 giorni) · Soglie 30 / 70
                </h3>
                <div className="h-44 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart
                      data={slicedTechSeries}
                      margin={{ top: 6, right: 12, left: 0, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis
                        dataKey="dateLabel"
                        tick={{ fontSize: 10, fill: '#64748B' }}
                        minTickGap={24}
                      />
                      <YAxis
                        domain={[0, 100]}
                        ticks={[30, 50, 70]}
                        tick={{ fontSize: 10, fill: '#64748B' }}
                        width={34}
                      />
                      <ReferenceLine y={70} stroke="#DC2626" strokeDasharray="3 3" />
                      <ReferenceLine y={30} stroke="#059669" strokeDasharray="3 3" />
                      <Tooltip
                        labelFormatter={(_, payload) => {
                          const pt = payload?.[0]?.payload as { date?: string } | undefined;
                          return pt?.date ? formatDateIt(pt.date) : '';
                        }}
                        formatter={(value) => [
                          value !== null && value !== undefined
                            ? formatNumber(Number(value), 2)
                            : '—',
                          'RSI(14)',
                        ]}
                        contentStyle={{
                          borderRadius: '8px',
                          border: '1px solid #E2E8F0',
                          fontSize: '12px',
                        }}
                      />
                      <Line
                        type="monotone"
                        dataKey="rsi14"
                        stroke="#0F766E"
                        strokeWidth={1.8}
                        dot={false}
                        connectNulls={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </section>

              <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <h3 className="text-sm font-semibold text-slate-900">
                  MACD (12, 26, 9) e Istogramma
                </h3>
                <div className="h-44 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart
                      data={slicedTechSeries}
                      margin={{ top: 6, right: 12, left: 0, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis
                        dataKey="dateLabel"
                        tick={{ fontSize: 10, fill: '#64748B' }}
                        minTickGap={24}
                      />
                      <YAxis
                        tick={{ fontSize: 10, fill: '#64748B' }}
                        width={42}
                        tickFormatter={(v) => formatNumber(Number(v ?? 0), 2)}
                      />
                      <ReferenceLine y={0} stroke="#94A3B8" />
                      <Tooltip
                        labelFormatter={(_, payload) => {
                          const pt = payload?.[0]?.payload as { date?: string } | undefined;
                          return pt?.date ? formatDateIt(pt.date) : '';
                        }}
                        formatter={(value, name) => [
                          value !== null && value !== undefined
                            ? formatNumber(Number(value), 4)
                            : '—',
                          String(name),
                        ]}
                        contentStyle={{
                          borderRadius: '8px',
                          border: '1px solid #E2E8F0',
                          fontSize: '12px',
                        }}
                      />
                      <Bar dataKey="macdHist" name="Istogramma">
                        {slicedTechSeries.map((pt) => (
                          <Cell
                            key={pt.date}
                            fill={(pt.macdHist ?? 0) >= 0 ? '#99F6E4' : '#FECACA'}
                          />
                        ))}
                      </Bar>
                      <Line
                        type="monotone"
                        dataKey="macd"
                        name="MACD"
                        stroke="#1D4ED8"
                        strokeWidth={1.6}
                        dot={false}
                        connectNulls={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="macdSignal"
                        name="Signal"
                        stroke="#B45309"
                        strokeWidth={1.4}
                        dot={false}
                        connectNulls={false}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </section>
            </div>

            {/* Livelli tecnici & Scomposizione punteggio */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <h3 className="text-sm font-semibold text-slate-900">
                  Livelli tecnici e medie mobili
                </h3>
                <div className="divide-y divide-slate-100 text-xs tabular-nums">
                  {[
                    {
                      label: 'SMA 20 giorni',
                      val: formatNullableMetric(tech.sma20, '', 4),
                      sub: formatNullableMetric(tech.distSma20Pct, '%', 2, true),
                    },
                    {
                      label: 'SMA 50 giorni',
                      val: formatNullableMetric(tech.sma50, '', 4),
                      sub: formatNullableMetric(tech.distSma50Pct, '%', 2, true),
                    },
                    {
                      label: 'SMA 200 giorni',
                      val: formatNullableMetric(tech.sma200, '', 4),
                      sub: formatNullableMetric(tech.distSma200Pct, '%', 2, true),
                    },
                    {
                      label: 'Bande di Bollinger (20, 2σ)',
                      val:
                        tech.bbLower !== null && tech.bbUpper !== null
                          ? `${formatNumber(tech.bbLower, 2)} – ${formatNumber(tech.bbUpper, 2)}`
                          : '—',
                      sub:
                        tech.bbPercentB !== null
                          ? `%B: ${formatNumber(tech.bbPercentB, 1)}%`
                          : '—',
                    },
                    {
                      label: 'Supporto / Resistenza (20g)',
                      val:
                        tech.support20d !== null && tech.resistance20d !== null
                          ? `${formatNumber(tech.support20d, 2)} / ${formatNumber(tech.resistance20d, 2)}`
                          : '—',
                      sub: 'Min / Max 20 sedute',
                    },
                    {
                      label: 'Range 52 settimane (Min / Max)',
                      val:
                        tech.low52W !== null && tech.high52W !== null
                          ? `${formatNumber(tech.low52W, 2)} – ${formatNumber(tech.high52W, 2)}`
                          : '—',
                      sub: formatNullableMetric(tech.drawdownFrom52WHighPct, '%', 2, true),
                    },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className="py-2.5 flex items-center justify-between gap-4"
                    >
                      <span className="text-slate-600">{item.label}</span>
                      <div className="text-right font-mono">
                        <span className="text-slate-900 font-medium">{item.val}</span>
                        <span className="text-slate-500 ml-2">({item.sub})</span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Scomposizione punteggio tecnico
                  </h3>
                  <span className="text-xs font-mono text-slate-500 tabular-nums">
                    Base 50 · Finale{' '}
                    {tech.technicalScore !== null ? `${tech.technicalScore}/100` : '—'}
                  </span>
                </div>

                {tech.scoreFactors.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Servono almeno 20 sedute storiche per valutare gli indicatori tecnici.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 text-xs">
                    {tech.scoreFactors.map((f) => (
                      <div key={f.id} className="py-2.5 flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900">{f.label}</p>
                          <p className="text-slate-600 mt-0.5">{f.detail}</p>
                        </div>
                        <span
                          className={`font-mono tabular-nums font-semibold shrink-0 ${
                            f.impact >= 0 ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {f.impact >= 0 ? `+${f.impact}` : f.impact}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </div>
        )
      ) : (
        /* TAB FONDAMENTALI & COMPOSIZIONE */
        <div className="space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  {isEquity
                    ? 'Multipli, redditività, crescita e calendario trimestrali'
                    : 'Scheda costi, gestore e composizione prodotto'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {fundamental
                    ? `Fonte: ${fundamental.provider} · Aggiornato il ${formatDateTimeIt(
                        fundamental.fetchedAtIso
                      )} (cache a bassa frequenza)`
                    : 'Dati fondamentali API non ancora scaricati per questo titolo'}
                </p>
              </div>
              {!fundamental && activeAsset.assetType !== 'INDICE' && (
                <button
                  type="button"
                  onClick={handleRefreshSingle}
                  disabled={refreshingSingle}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 self-start sm:self-auto"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${refreshingSingle ? 'animate-spin' : ''}`}
                  />
                  <span>Scarica fondamentali</span>
                </button>
              )}
            </div>

            {activeAsset.assetType === 'INDICE' ? (
              <p className="text-xs text-slate-600">
                Gli indici di mercato non dispongono di bilanci societari diretti: usa la scheda{' '}
                <span className="font-medium text-slate-900">Analisi Tecnica</span> o confronta un
                ETF replicante come <span className="font-mono">CSSPX.MI</span> per costi e
                composizione.
              </p>
            ) : isEquity ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                {[
                  { label: 'P/E Trailing', value: formatNullableMetric(fundamental?.peTrailing ?? null, 'x', 2) },
                  { label: 'P/E Forward', value: formatNullableMetric(fundamental?.peForward ?? null, 'x', 2) },
                  { label: 'P/B (Prezzo/Val. Cont.)', value: formatNullableMetric(fundamental?.pbRatio ?? null, 'x', 2) },
                  { label: 'ROE', value: formatNullableMetric(fundamental?.roePct ?? null, '%', 2) },
                  { label: 'Margine Operativo', value: formatNullableMetric(fundamental?.operatingMarginPct ?? null, '%', 2) },
                  { label: 'Margine Netto', value: formatNullableMetric(fundamental?.profitMarginPct ?? null, '%', 2) },
                  { label: 'Debito / EBITDA', value: formatNullableMetric(fundamental?.debtToEbitda ?? null, 'x', 2) },
                  { label: 'Dividend Yield', value: formatNullableMetric(fundamental?.dividendYieldPct ?? null, '%', 2) },
                  { label: 'Crescita Ricavi (YoY)', value: formatNullableMetric(fundamental?.revenueGrowthPct ?? null, '%', 2, true) },
                  { label: 'Crescita Utili (YoY)', value: formatNullableMetric(fundamental?.earningsGrowthPct ?? null, '%', 2, true) },
                  {
                    label: 'Capitalizzazione',
                    value: formatLargeCurrency(
                      fundamental?.marketCap ?? null,
                      fundamental?.currency || activeAsset.currency
                    ),
                  },
                  {
                    label: 'Prossima Trimestrale',
                    value: fundamental?.nextEarningsDate
                      ? formatDateIt(fundamental.nextEarningsDate)
                      : 'Non annunciata',
                  },
                ].map((metric) => (
                  <div
                    key={metric.label}
                    className="border border-slate-200 rounded-lg p-3.5 space-y-1"
                  >
                    <p className="text-[11px] text-slate-500">{metric.label}</p>
                    <p className="text-sm font-semibold font-mono tabular-nums text-slate-900">
                      {metric.value}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                {[
                  {
                    label: 'TER / Spese correnti',
                    value:
                      effectiveTer !== null ? `${formatNumber(effectiveTer, 2)}%` : '—',
                  },
                  {
                    label: 'Dividend / Distribution Yield',
                    value: formatNullableMetric(
                      fundamental?.dividendYieldPct ?? null,
                      '%',
                      2
                    ),
                  },
                  {
                    label: 'Dimensione fondo (AUM)',
                    value: formatLargeCurrency(
                      fundamental?.totalAssets ?? null,
                      fundamental?.currency || activeAsset.currency
                    ),
                  },
                  {
                    label: 'Emittente / Famiglia',
                    value: fundamental?.fundFamily || '—',
                  },
                  {
                    label: 'Categoria / Tipo',
                    value:
                      fundamental?.fundCategory ||
                      ASSET_TYPE_SHORT[activeAsset.assetType],
                  },
                  {
                    label: 'Esposizione Geografica',
                    value: effectiveCountry,
                  },
                  {
                    label: 'Settore prevalente',
                    value: effectiveSector,
                  },
                  {
                    label: 'P/E medio portafoglio',
                    value: formatNullableMetric(
                      fundamental?.peTrailing ?? null,
                      'x',
                      2
                    ),
                  },
                ].map((metric) => (
                  <div
                    key={metric.label}
                    className="border border-slate-200 rounded-lg p-3.5 space-y-1"
                  >
                    <p className="text-[11px] text-slate-500">{metric.label}</p>
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {metric.value}
                    </p>
                  </div>
                ))}
              </div>
            )}

            {isEquity && (effectiveSector !== '—' || effectiveCountry !== '—') && (
              <div className="pt-2 text-xs text-slate-600">
                <span className="font-medium text-slate-800">Profilo aziendale:</span>{' '}
                {effectiveSector}
                {fundamental?.industry ? ` · ${fundamental.industry}` : ''}
                {effectiveCountry !== '—' ? ` · ${effectiveCountry}` : ''}
              </div>
            )}
          </section>

          {/* Composizione Top Holdings & Esposizione Settoriale per ETF / Fondi */}
          {!isEquity && activeAsset.assetType !== 'INDICE' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Principali partecipazioni (Top Holdings)
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Composizione principale riportata dal provider dati
                  </p>
                </div>

                {!fundamental || fundamental.topHoldings.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Dettaglio partecipazioni non esposto dalle API gratuite per questo specifico
                    ticker/borsa.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {fundamental.topHoldings.map((h, idx) => (
                      <div key={`${h.name}-${idx}`} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="text-slate-800 truncate">
                            {h.symbol ? (
                              <span className="font-mono text-slate-500 mr-1.5">
                                {h.symbol}
                              </span>
                            ) : null}
                            {h.name}
                          </span>
                          <span className="font-mono tabular-nums text-slate-900 font-medium shrink-0">
                            {formatNumber(h.weightPct, 2)}%
                          </span>
                        </div>
                        <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-teal-700"
                            style={{ width: `${Math.min(100, h.weightPct * 4)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Esposizione settoriale
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Pesi settoriali quando disponibili dalle fonti gratuite
                  </p>
                </div>

                {!fundamental || fundamental.sectorWeights.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Suddivisione settoriale non disponibile via API gratuita per questo strumento
                    (settore dichiarato a catalogo: {effectiveSector}).
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {fundamental.sectorWeights.map((s) => (
                      <div key={s.sector} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="text-slate-800 truncate">{s.sector}</span>
                          <span className="font-mono tabular-nums text-slate-900 font-medium shrink-0">
                            {formatNumber(s.weightPct, 2)}%
                          </span>
                        </div>
                        <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-blue-700"
                            style={{ width: `${Math.min(100, s.weightPct * 2)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
