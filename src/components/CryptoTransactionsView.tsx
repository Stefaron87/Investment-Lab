import React, { useMemo, useState } from 'react';
import { FileSpreadsheet, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import {
  formatCryptoQuantity,
  formatCryptoUnitPriceEur,
  sortCryptoTransactionsChronologically,
} from '../lib/cryptoEngine';
import { formatDateIt, formatEur } from '../lib/portfolioEngine';
import {
  CRYPTO_CATEGORY_LABELS,
  CryptoTransaction,
} from '../types/crypto';
import { PORTFOLIO_DESCRIPTORS } from '../types/portfolio';

interface CryptoTransactionsViewProps {
  transactions: CryptoTransaction[];
  onOpenNewTrade: () => void;
  onExportExcel?: () => void;
  onEditTransaction: (tx: CryptoTransaction) => void;
  onDeleteTransaction: (txId: string) => Promise<void>;
}

export const CryptoTransactionsView: React.FC<CryptoTransactionsViewProps> = ({
  transactions,
  onOpenNewTrade,
  onExportExcel,
  onEditTransaction,
  onDeleteTransaction,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'BUY' | 'SELL'>('ALL');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return [...sortCryptoTransactionsChronologically(transactions)]
      .reverse()
      .filter((tx) => {
        if (typeFilter !== 'ALL' && tx.type !== typeFilter) return false;
        if (!q) return true;
        return (
          tx.assetName.toLowerCase().includes(q) ||
          tx.baseCode.toLowerCase().includes(q) ||
          tx.symbol.toLowerCase().includes(q) ||
          (tx.note || '').toLowerCase().includes(q)
        );
      });
  }, [transactions, searchTerm, typeFilter]);

  const totals = useMemo(() => {
    let buys = 0;
    let sells = 0;
    let volumeEur = 0;
    let totalFeesEur = 0;
    for (const tx of transactions) {
      if (tx.type === 'BUY') buys += 1;
      else sells += 1;
      volumeEur += tx.quantity * tx.price * tx.fxRateToEur;
      totalFeesEur += tx.feeEur || 0;
    }
    return { buys, sells, volumeEur, totalFeesEur };
  }, [transactions]);

  const handleConfirmDelete = async (id: string) => {
    setDeletingId(id);
    try {
      await onDeleteTransaction(id);
      setConfirmDeleteId(null);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span>
          Storico isolato:{' '}
          <strong className="text-amber-800">{PORTFOLIO_DESCRIPTORS.crypto.name}</strong> (ID:{' '}
          <span className="font-mono">crypto</span>)
        </span>
        <span className="font-mono tabular-nums">
          Acquisti {totals.buys} · Vendite {totals.sells} · Volume {formatEur(totals.volumeEur)} ·
          Fee {formatEur(totals.totalFeesEur)}
        </span>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1 min-w-0">
          <div className="relative flex-1 w-full max-w-full sm:max-w-sm min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Cerca moneta, simbolo o nota..."
              className="w-full min-w-0 max-w-full box-border pl-9 pr-3 py-2 text-base sm:text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600"
            />
          </div>

          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
            {(['ALL', 'BUY', 'SELL'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  typeFilter === t
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t === 'ALL' ? 'Tutte' : t === 'BUY' ? 'Acquisti' : 'Vendite'}
              </button>
            ))}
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
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-amber-600 rounded-lg hover:bg-amber-700 transition-colors whitespace-nowrap min-h-[40px]"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Nuova operazione crypto</span>
          </button>
        </div>
      </div>

      {transactions.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <p className="text-sm font-medium text-slate-900">
            Nessuna operazione cripto registrata
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Tutte le operazioni spot su Bitcoin, Ethereum, altcoin o stablecoin vengono contabilizzate
            esclusivamente nel conto Crypto separato con calcolo di prezzi medi, liquidità e fee.
          </p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
          Nessuna operazione crypto trovata con questi filtri.
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden lg:block bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4">Data</th>
                    <th className="py-3 px-3">Tipo</th>
                    <th className="py-3 px-3">Criptovaluta</th>
                    <th className="py-3 px-3 text-right">Quantità</th>
                    <th className="py-3 px-3 text-right">Prezzo (EUR)</th>
                    <th className="py-3 px-3 text-right">Fee (€)</th>
                    <th className="py-3 px-3 text-right">Totale (€)</th>
                    <th className="py-3 px-4 text-right">Azioni</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filtered.map((tx) => {
                    const grossEur = tx.quantity * tx.price * tx.fxRateToEur;
                    const totalEur =
                      tx.type === 'BUY' ? grossEur + tx.feeEur : grossEur - tx.feeEur;

                    return (
                      <tr key={tx.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                          {formatDateIt(tx.date)}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span
                            className={`text-xs font-semibold ${
                              tx.type === 'BUY' ? 'text-teal-700' : 'text-red-700'
                            }`}
                          >
                            {tx.type === 'BUY' ? 'Acquisto' : 'Vendita'}
                          </span>
                        </td>
                        <td className="py-3 px-3 max-w-xs">
                          <p className="font-medium text-slate-900 truncate">
                            <span className="font-mono font-semibold">{tx.baseCode}</span> ·{' '}
                            {tx.assetName}
                          </p>
                          <p className="text-xs text-slate-500 truncate">
                            {CRYPTO_CATEGORY_LABELS[tx.category] || tx.category}
                            {tx.note ? ` · ${tx.note}` : ''}
                          </p>
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-900">
                          {formatCryptoQuantity(tx.quantity)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                          {formatCryptoUnitPriceEur(tx.price * tx.fxRateToEur)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600">
                          {formatEur(tx.feeEur)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-slate-900">
                          {formatEur(totalEur)}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {confirmDeleteId === tx.id ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={deletingId === tx.id}
                                onClick={() => handleConfirmDelete(tx.id)}
                                className="px-2 py-1 text-xs font-medium text-white bg-red-600 rounded hover:bg-red-700"
                              >
                                {deletingId === tx.id ? '...' : 'Conferma'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1 text-xs text-slate-600 hover:text-slate-900"
                              >
                                Annulla
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => onEditTransaction(tx)}
                                title="Modifica operazione crypto"
                                className="p-1.5 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(tx.id)}
                                title="Elimina operazione crypto"
                                className="p-1.5 text-slate-500 hover:text-red-700 rounded hover:bg-red-50"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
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
            {filtered.map((tx) => {
              const grossEur = tx.quantity * tx.price * tx.fxRateToEur;
              const totalEur =
                tx.type === 'BUY' ? grossEur + tx.feeEur : grossEur - tx.feeEur;

              return (
                <div
                  key={tx.id}
                  className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs text-slate-500 font-mono">
                        <span
                          className={`font-sans font-semibold mr-1.5 ${
                            tx.type === 'BUY' ? 'text-teal-700' : 'text-red-700'
                          }`}
                        >
                          {tx.type === 'BUY' ? 'Acquisto' : 'Vendita'}
                        </span>
                        · {formatDateIt(tx.date)} · {tx.baseCode}
                      </p>
                      <p className="text-sm font-semibold text-slate-900 mt-0.5 truncate">
                        {tx.assetName}
                      </p>
                    </div>
                    <p className="text-sm font-mono tabular-nums font-semibold text-slate-900 shrink-0">
                      {formatEur(totalEur)}
                    </p>
                  </div>

                  <p className="text-xs text-slate-600 font-mono tabular-nums">
                    {formatCryptoQuantity(tx.quantity)} ×{' '}
                    {formatCryptoUnitPriceEur(tx.price * tx.fxRateToEur)} · Fee{' '}
                    {formatEur(tx.feeEur)}
                  </p>

                  {tx.note && <p className="text-xs text-slate-500">{tx.note}</p>}

                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                    {confirmDeleteId === tx.id ? (
                      <>
                        <button
                          type="button"
                          disabled={deletingId === tx.id}
                          onClick={() => handleConfirmDelete(tx.id)}
                          className="px-3 py-1.5 text-xs font-medium text-white bg-red-600 rounded-md min-h-[36px]"
                        >
                          Conferma eliminazione
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-3 py-1.5 text-xs text-slate-600 min-h-[36px]"
                        >
                          Annulla
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => onEditTransaction(tx)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-md min-h-[36px]"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Modifica</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(tx.id)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 rounded-md min-h-[36px]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Elimina</span>
                        </button>
                      </>
                    )}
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
