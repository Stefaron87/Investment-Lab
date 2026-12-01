import React, { useMemo, useState } from 'react';
import { Plus, Search, Star } from 'lucide-react';
import {
  formatDateTimeIt,
  formatEur,
  formatNativeCurrency,
  formatNumber,
  formatPct,
  normalizeSymbolKey,
} from '../lib/portfolioEngine';
import {
  ASSET_TYPE_SHORT,
  CatalogAssetType,
  CatalogProduct,
  FinecoAvailability,
  MarketQuote,
} from '../types/portfolio';

interface CatalogViewProps {
  catalog: CatalogProduct[];
  marketQuotes: MarketQuote[];
  onToggleWatchlist: (product: CatalogProduct) => Promise<void>;
  onToggleActive: (product: CatalogProduct) => Promise<void>;
  onChangeFineco: (product: CatalogProduct, value: FinecoAvailability) => Promise<void>;
  onBuyFromCatalog: (product: CatalogProduct, quote?: MarketQuote) => void;
  onAnalyzeTicker?: (ticker: string) => void;
  onOpenAddModal: () => void;
}

type CatalogFilter = 'ALL' | 'WATCHLIST' | 'BENCHMARK' | CatalogAssetType;

export const CatalogView: React.FC<CatalogViewProps> = ({
  catalog,
  marketQuotes,
  onToggleWatchlist,
  onToggleActive,
  onChangeFineco,
  onBuyFromCatalog,
  onAnalyzeTicker,
  onOpenAddModal,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [filter, setFilter] = useState<CatalogFilter>('ALL');
  const [onlyActive, setOnlyActive] = useState(false);

  const quoteBySymbol = useMemo(() => {
    const map = new Map<string, MarketQuote>();
    for (const q of marketQuotes) {
      map.set(normalizeSymbolKey(q.symbolKey), q);
    }
    return map;
  }, [marketQuotes]);

  const stats = useMemo(() => {
    const activeCount = catalog.filter((p) => p.active).length;
    const watchlistCount = catalog.filter((p) => p.inWatchlist).length;
    const finecoYes = catalog.filter((p) => p.finecoAvailable === 'YES').length;
    const limitedOrUnverified = catalog.filter((p) => p.dataQuality !== 'OK').length;
    return { activeCount, watchlistCount, finecoYes, limitedOrUnverified };
  }, [catalog]);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return catalog.filter((p) => {
      if (onlyActive && !p.active) return false;
      if (filter === 'WATCHLIST' && !p.inWatchlist) return false;
      if (filter === 'BENCHMARK' && !p.isBenchmark) return false;
      if (
        filter !== 'ALL' &&
        filter !== 'WATCHLIST' &&
        filter !== 'BENCHMARK' &&
        p.assetType !== filter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.ticker.toLowerCase().includes(q) ||
        p.isin.toLowerCase().includes(q) ||
        p.sector.toLowerCase().includes(q)
      );
    });
  }, [catalog, searchTerm, filter, onlyActive]);

  return (
    <div className="space-y-5">
      {/* Riepilogo Catalogo */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 sm:gap-8">
          <div>
            <p className="text-xs text-slate-500">Prodotti attivi</p>
            <p className="text-base font-semibold font-mono tabular-nums text-slate-900">
              {stats.activeCount} / {catalog.length}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">In Watchlist</p>
            <p className="text-base font-semibold font-mono tabular-nums text-slate-900">
              {stats.watchlistCount}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Confermati Fineco</p>
            <p className="text-base font-semibold font-mono tabular-nums text-slate-900">
              {stats.finecoYes}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Da verificare / limitati</p>
            <p className="text-base font-semibold font-mono tabular-nums text-slate-900">
              {stats.limitedOrUnverified}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenAddModal}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Aggiungi per ISIN / Nome</span>
        </button>
      </div>

      {/* Nota risparmio richieste */}
      <p className="text-xs text-slate-600">
        All'apertura vengono aggiornati prioritariamente posizioni in portafoglio, watchlist e
        benchmark; gli altri prodotti attivi ruotano a piccoli blocchi per rispettare i piani
        gratuiti. La strategia futura considererà solo prodotti attivi nel catalogo.
      </p>

      {/* Ricerca e filtri */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Cerca nome, ticker, ISIN o settore..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer whitespace-nowrap">
            <input
              type="checkbox"
              checked={onlyActive}
              onChange={(e) => setOnlyActive(e.target.checked)}
              className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
            />
            <span>Solo attivi</span>
          </label>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {(
            [
              ['ALL', 'Tutti'],
              ['WATCHLIST', 'Watchlist'],
              ['BENCHMARK', 'Benchmark'],
              ['ETF', 'ETF'],
              ['AZIONE', 'Azioni'],
              ['ETC', 'ETC'],
              ['OBBLIGAZIONE', 'Obblig.'],
              ['FONDO', 'Fondi'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                filter === key
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Tabella Desktop */}
      <div className="hidden lg:block bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-3 px-4 w-10">WL</th>
                <th className="py-3 px-3">Prodotto</th>
                <th className="py-3 px-3 text-right">TER</th>
                <th className="py-3 px-3 text-right">Ultimo Prezzo</th>
                <th className="py-3 px-3">Fineco</th>
                <th className="py-3 px-3">Stato</th>
                <th className="py-3 px-4 text-right">Azione</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filtered.map((p) => {
                const quote = quoteBySymbol.get(normalizeSymbolKey(p.ticker));
                const hasPrice = Boolean(quote && quote.price > 0);
                const isUp = (quote?.changePct || 0) >= 0;

                return (
                  <tr
                    key={p.id}
                    className={`hover:bg-slate-50/70 transition-colors ${
                      !p.active ? 'opacity-60' : ''
                    }`}
                  >
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => onToggleWatchlist(p)}
                        title={
                          p.inWatchlist ? 'Rimuovi da watchlist' : 'Aggiungi a watchlist'
                        }
                        className={`p-1.5 rounded hover:bg-slate-100 ${
                          p.inWatchlist ? 'text-amber-500' : 'text-slate-300 hover:text-slate-500'
                        }`}
                      >
                        <Star
                          className="w-4 h-4"
                          fill={p.inWatchlist ? 'currentColor' : 'none'}
                        />
                      </button>
                    </td>

                    <td className="py-3 px-3 max-w-md">
                      <p className="font-medium text-slate-900 truncate">{p.name}</p>
                      <p className="text-xs text-slate-500 font-mono truncate">
                        {p.ticker}
                        {p.isin ? ` · ${p.isin}` : ''} · {ASSET_TYPE_SHORT[p.assetType]} ·{' '}
                        {p.currency}
                        {p.exchange ? ` · ${p.exchange}` : ''}
                      </p>
                      {p.dataQuality === 'LIMITED' && (
                        <p className="text-[11px] text-amber-700 mt-0.5">
                          Dati limitati · verifica ticker o mercato
                        </p>
                      )}
                    </td>

                    <td className="py-3 px-3 text-right font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                      {p.terPct >= 0 ? `${formatNumber(p.terPct, 2)}%` : '—'}
                    </td>

                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      {hasPrice && quote ? (
                        <div>
                          <p className="font-mono tabular-nums text-slate-900 font-medium">
                            {p.assetType === 'INDICE'
                              ? formatNumber(quote.price, 2)
                              : formatEur(quote.priceEur)}
                            {quote.currency !== 'EUR' && p.assetType !== 'INDICE' && (
                              <span className="text-xs text-slate-500 ml-1">
                                ({formatNativeCurrency(quote.price, quote.currency)})
                              </span>
                            )}
                          </p>
                          <p className="text-[11px] font-mono tabular-nums text-slate-500">
                            <span className={isUp ? 'text-emerald-700' : 'text-red-700'}>
                              {formatPct(quote.changePct)}
                            </span>{' '}
                            · {quote.isDelayed ? 'Ritardato' : 'Mercato aperto'} ·{' '}
                            {formatDateTimeIt(quote.fetchedAtIso)}
                          </p>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">Non ancora rilevato</span>
                      )}
                    </td>

                    <td className="py-3 px-3 whitespace-nowrap">
                      <select
                        aria-label={`Disponibilità Fineco per ${p.ticker}`}
                        value={p.finecoAvailable}
                        onChange={(e) =>
                          onChangeFineco(p, e.target.value as FinecoAvailability)
                        }
                        className="px-2 py-1 text-xs bg-white border border-slate-200 rounded-md text-slate-700 focus:outline-none focus:ring-2 focus:ring-teal-600"
                      >
                        <option value="TO_VERIFY">Da verificare</option>
                        <option value="YES">Fineco: Sì</option>
                        <option value="NO">Fineco: No</option>
                      </select>
                    </td>

                    <td className="py-3 px-3 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onToggleActive(p)}
                        className={`text-xs font-medium px-2.5 py-1 rounded-md border transition-colors ${
                          p.active
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-slate-100 text-slate-600 border-slate-200'
                        }`}
                      >
                        {p.active ? 'Attivo' : 'Disattivo'}
                      </button>
                    </td>

                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {onAnalyzeTicker && (
                          <button
                            type="button"
                            onClick={() => onAnalyzeTicker(p.ticker)}
                            className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors"
                          >
                            Analizza
                          </button>
                        )}
                        {p.assetType !== 'INDICE' ? (
                          <button
                            type="button"
                            onClick={() => onBuyFromCatalog(p, quote)}
                            className="px-3 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-md transition-colors"
                          >
                            Compra
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">Benchmark</span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile / Tablet Cards */}
      <div className="lg:hidden space-y-3">
        {filtered.map((p) => {
          const quote = quoteBySymbol.get(normalizeSymbolKey(p.ticker));
          const hasPrice = Boolean(quote && quote.price > 0);
          const isUp = (quote?.changePct || 0) >= 0;

          return (
            <div
              key={p.id}
              className={`bg-white border border-slate-200 rounded-xl p-4 space-y-3 ${
                !p.active ? 'opacity-65' : ''
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">{p.name}</p>
                  <p className="text-xs text-slate-500 font-mono">
                    {p.ticker}
                    {p.isin ? ` · ${p.isin}` : ''} · {ASSET_TYPE_SHORT[p.assetType]}
                    {p.terPct >= 0 ? ` · TER ${formatNumber(p.terPct, 2)}%` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onToggleWatchlist(p)}
                  className={`p-2 rounded-lg shrink-0 ${
                    p.inWatchlist ? 'text-amber-500' : 'text-slate-300'
                  }`}
                >
                  <Star className="w-4 h-4" fill={p.inWatchlist ? 'currentColor' : 'none'} />
                </button>
              </div>

              <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-100">
                {hasPrice && quote ? (
                  <div>
                    <span className="font-mono tabular-nums font-semibold text-slate-900">
                      {p.assetType === 'INDICE'
                        ? formatNumber(quote.price, 2)
                        : formatEur(quote.priceEur)}
                    </span>
                    <span
                      className={`ml-2 font-mono tabular-nums ${
                        isUp ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {formatPct(quote.changePct)}
                    </span>
                    <span className="text-slate-500 ml-2">
                      · {formatDateTimeIt(quote.fetchedAtIso)}
                    </span>
                  </div>
                ) : (
                  <span className="text-slate-400">Prezzo non ancora rilevato</span>
                )}
                {p.dataQuality === 'LIMITED' && (
                  <span className="text-amber-700 font-medium">Dati limitati</span>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <div className="flex items-center gap-2">
                  <select
                    value={p.finecoAvailable}
                    onChange={(e) =>
                      onChangeFineco(p, e.target.value as FinecoAvailability)
                    }
                    className="px-2 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-700"
                  >
                    <option value="TO_VERIFY">Fineco: Da verificare</option>
                    <option value="YES">Fineco: Sì</option>
                    <option value="NO">Fineco: No</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => onToggleActive(p)}
                    className="px-2.5 py-1.5 text-xs font-medium border border-slate-200 rounded-md text-slate-700"
                  >
                    {p.active ? 'Attivo' : 'Disattivo'}
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  {onAnalyzeTicker && (
                    <button
                      type="button"
                      onClick={() => onAnalyzeTicker(p.ticker)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-md min-h-[36px]"
                    >
                      Analizza
                    </button>
                  )}
                  {p.assetType !== 'INDICE' && (
                    <button
                      type="button"
                      onClick={() => onBuyFromCatalog(p, quote)}
                      className="px-3 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 rounded-md min-h-[36px]"
                    >
                      Compra
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
