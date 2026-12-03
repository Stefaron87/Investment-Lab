import React, { useMemo, useState } from 'react';
import { FileSpreadsheet, Pencil, Plus, Search } from 'lucide-react';
import {
  formatDateIt,
  formatDateTimeIt,
  formatEur,
  formatNativeCurrency,
  formatNumber,
  formatPct,
} from '../lib/portfolioEngine';
import {
  ASSET_TYPE_SHORT,
  AssetType,
  OpenPosition,
  PortfolioSummary,
  TransactionType,
} from '../types/portfolio';
import { PortfolioTreemap } from './PortfolioTreemap';

interface PortfolioViewProps {
  summary: PortfolioSummary;
  onTradeOnPosition: (position: OpenPosition, type: TransactionType) => void;
  onEditReferencePrice: (position: OpenPosition) => void;
  onOpenNewTrade: () => void;
  onExportExcel?: () => void;
  onAnalyzeTicker?: (ticker: string) => void;
}

export const PortfolioView: React.FC<PortfolioViewProps> = ({
  summary,
  onTradeOnPosition,
  onEditReferencePrice,
  onOpenNewTrade,
  onExportExcel,
  onAnalyzeTicker,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | AssetType>('ALL');

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return summary.openPositions.filter((pos) => {
      if (typeFilter !== 'ALL' && pos.assetType !== typeFilter) return false;
      if (!q) return true;
      return (
        pos.productName.toLowerCase().includes(q) ||
        pos.ticker.toLowerCase().includes(q) ||
        pos.isin.toLowerCase().includes(q)
      );
    });
  }, [summary.openPositions, searchTerm, typeFilter]);

  return (
    <div className="space-y-5">
      {/* Riepilogo rapido */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 sm:gap-8">
          <div>
            <p className="text-xs text-slate-500">Valore investito</p>
            <p className="text-base font-semibold font-mono tabular-nums text-slate-900">
              {formatEur(summary.investedValueEur)}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Costo di carico</p>
            <p className="text-base font-semibold font-mono tabular-nums text-slate-900">
              {formatEur(summary.totalCostBasisEur)}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">P&amp;L non realizzato</p>
            <p
              className={`text-base font-semibold font-mono tabular-nums ${
                summary.unrealizedPnlEur >= 0 ? 'text-emerald-700' : 'text-red-700'
              }`}
            >
              {formatEur(summary.unrealizedPnlEur, true)} ({formatPct(summary.unrealizedPnlPct)})
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Liquidità residua</p>
            <p className="text-base font-semibold font-mono tabular-nums text-slate-900">
              {formatEur(summary.cashEur)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onExportExcel && (
            <button
              type="button"
              onClick={onExportExcel}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100/70 transition-colors whitespace-nowrap min-h-[40px]"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-teal-700" />
              <span>Esporta Excel (.xlsx)</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenNewTrade}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap min-h-[40px]"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Nuova operazione</span>
          </button>
        </div>
      </div>

      {/* Filtri */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Cerca per nome, ticker o ISIN..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {(['ALL', 'ETF', 'AZIONE', 'OBBLIGAZIONE', 'ETC', 'FONDO'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTypeFilter(t)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                typeFilter === t
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t === 'ALL' ? 'Tutti' : ASSET_TYPE_SHORT[t]}
            </button>
          ))}
        </div>
      </div>

      {/* Tabella Desktop + Card Mobile */}
      {summary.openPositions.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <p className="text-sm font-medium text-slate-900">Nessuna posizione aperta</p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Inserisci manualmente un'operazione di acquisto per visualizzare qui il prezzo medio
            di carico, il controvalore in euro e il P&amp;L.
          </p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
          Nessuna posizione corrisponde ai filtri selezionati.
        </div>
      ) : (
        <>
          <PortfolioTreemap
            positions={filtered}
            totalPortfolioValueEur={summary.totalPortfolioValueEur}
            isFiltered={typeFilter !== 'ALL' || searchTerm.trim().length > 0}
            onTradeOnPosition={onTradeOnPosition}
            onAnalyzeTicker={onAnalyzeTicker}
          />

          {/* Desktop Table */}
          <div className="hidden lg:block bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4">Prodotto</th>
                    <th className="py-3 px-3 text-right">Quantità</th>
                    <th className="py-3 px-3 text-right">Prezzo Medio (€)</th>
                    <th className="py-3 px-3 text-right">Prezzo Attuale</th>
                    <th className="py-3 px-3 text-right">Valore (€)</th>
                    <th className="py-3 px-3 text-right">Peso</th>
                    <th className="py-3 px-3 text-right">P&amp;L</th>
                    <th className="py-3 px-4 text-right">Azioni</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filtered.map((pos) => {
                    const isUp = pos.unrealizedPnlEur >= 0;
                    const priceStatusText =
                      pos.priceSource === 'API'
                        ? `${pos.isDelayed ? 'Ritardato' : 'Aperto'} · ${formatDateTimeIt(pos.fetchedAtIso)}`
                        : pos.priceSource === 'MANUAL'
                          ? `Rif. manuale · ${formatDateIt(pos.priceDate)}`
                          : `Ultimo eseguito · ${formatDateIt(pos.priceDate)}`;

                    return (
                      <tr key={pos.symbolKey} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-4 max-w-xs">
                          <p className="font-medium text-slate-900 truncate">{pos.productName}</p>
                          <p className="text-xs text-slate-500 font-mono">
                            {pos.ticker}
                            {pos.isin ? ` · ${pos.isin}` : ''} · {ASSET_TYPE_SHORT[pos.assetType]}
                          </p>
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-900">
                          {formatNumber(pos.quantity, 4)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                          {formatEur(pos.avgCostEur)}
                        </td>
                        <td className="py-3 px-3 text-right">
                          <div className="inline-flex items-center gap-1.5 justify-end">
                            <div>
                              <p className="font-mono tabular-nums text-slate-900">
                                {formatNativeCurrency(pos.currentPrice, pos.currency)}
                                {typeof pos.dailyChangePct === 'number' && (
                                  <span
                                    className={`ml-1.5 text-xs ${
                                      pos.dailyChangePct >= 0
                                        ? 'text-emerald-700'
                                        : 'text-red-700'
                                    }`}
                                  >
                                    ({formatPct(pos.dailyChangePct)})
                                  </span>
                                )}
                              </p>
                              <p className="text-[11px] text-slate-500 tabular-nums">
                                {priceStatusText}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => onEditReferencePrice(pos)}
                              title="Imposta prezzo manuale di riferimento"
                              className="p-1.5 text-slate-400 hover:text-slate-900 rounded hover:bg-slate-100"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-slate-900">
                          {formatEur(pos.marketValueEur)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600">
                          {formatNumber(pos.weightPct, 1)}%
                        </td>
                        <td
                          className={`py-3 px-3 text-right font-mono tabular-nums ${
                            isUp ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          <p className="font-medium">{formatEur(pos.unrealizedPnlEur, true)}</p>
                          <p className="text-xs">{formatPct(pos.unrealizedPnlPct)}</p>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {onAnalyzeTicker && (
                              <button
                                type="button"
                                onClick={() => onAnalyzeTicker(pos.ticker)}
                                className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors"
                              >
                                Analizza
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onTradeOnPosition(pos, 'BUY')}
                              className="px-2.5 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-md transition-colors"
                            >
                              Compra
                            </button>
                            <button
                              type="button"
                              onClick={() => onTradeOnPosition(pos, 'SELL')}
                              className="px-2.5 py-1.5 text-xs font-medium text-red-800 bg-red-50 hover:bg-red-100 rounded-md transition-colors"
                            >
                              Vendi
                            </button>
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
            {filtered.map((pos) => {
              const isUp = pos.unrealizedPnlEur >= 0;
              return (
                <div
                  key={pos.symbolKey}
                  className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900">{pos.productName}</p>
                      <p className="text-xs text-slate-500 font-mono">
                        {pos.ticker}
                        {pos.isin ? ` · ${pos.isin}` : ''} · {ASSET_TYPE_SHORT[pos.assetType]}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-mono tabular-nums font-semibold text-slate-900">
                        {formatEur(pos.marketValueEur)}
                      </p>
                      <p
                        className={`text-xs font-mono tabular-nums ${
                          isUp ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {formatEur(pos.unrealizedPnlEur, true)} ({formatPct(pos.unrealizedPnlPct)})
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-xs">
                    <div>
                      <span className="text-slate-500 block">Quantità</span>
                      <span className="font-mono tabular-nums text-slate-900">
                        {formatNumber(pos.quantity, 4)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">PMC (€)</span>
                      <span className="font-mono tabular-nums text-slate-900">
                        {formatEur(pos.avgCostEur)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Peso</span>
                      <span className="font-mono tabular-nums text-slate-900">
                        {formatNumber(pos.weightPct, 1)}%
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => onEditReferencePrice(pos)}
                      className="inline-flex items-center gap-1.5 text-xs text-slate-600 hover:text-slate-900 min-h-[36px]"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>
                        {formatNativeCurrency(pos.currentPrice, pos.currency)}
                        {pos.priceSource === 'API' && pos.fetchedAtIso
                          ? ` · ${formatDateTimeIt(pos.fetchedAtIso)}`
                          : ''}
                      </span>
                    </button>

                    <div className="flex items-center gap-1.5">
                      {onAnalyzeTicker && (
                        <button
                          type="button"
                          onClick={() => onAnalyzeTicker(pos.ticker)}
                          className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-md min-h-[36px]"
                        >
                          Analizza
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onTradeOnPosition(pos, 'BUY')}
                        className="px-3 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 rounded-md min-h-[36px]"
                      >
                        Compra
                      </button>
                      <button
                        type="button"
                        onClick={() => onTradeOnPosition(pos, 'SELL')}
                        className="px-3 py-1.5 text-xs font-medium text-red-800 bg-red-50 rounded-md min-h-[36px]"
                      >
                        Vendi
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
};
