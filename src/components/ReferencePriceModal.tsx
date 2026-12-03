import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { getTodayIsoDate } from '../lib/portfolioEngine';
import { CurrencyCode, OpenPosition } from '../types/portfolio';

interface ReferencePriceModalProps {
  position: OpenPosition | null;
  onClose: () => void;
  onSave: (params: {
    symbolKey: string;
    referencePrice: number;
    currency: CurrencyCode;
    fxRateToEur: number;
    priceDate: string;
  }) => Promise<void>;
}

export const ReferencePriceModal: React.FC<ReferencePriceModalProps> = ({
  position,
  onClose,
  onSave,
}) => {
  const [price, setPrice] = useState('');
  const [fxRate, setFxRate] = useState('1');
  const [priceDate, setPriceDate] = useState(getTodayIsoDate());
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!position) return;
    setPrice(String(position.currentPrice));
    setFxRate(String(position.currentFxRateToEur));
    setPriceDate(getTodayIsoDate());
    setErrorMsg(null);
    setSaving(false);
  }, [position]);

  if (!position) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const parsedPrice = parseFloat(price.replace(',', '.'));
    const parsedFx = parseFloat(fxRate.replace(',', '.'));

    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      setErrorMsg('Inserisci un prezzo di riferimento valido maggiore di zero.');
      return;
    }
    if (!Number.isFinite(parsedFx) || parsedFx <= 0) {
      setErrorMsg('Inserisci un tasso di cambio verso EUR valido.');
      return;
    }

    setSaving(true);
    try {
      await onSave({
        symbolKey: position.symbolKey,
        referencePrice: parsedPrice,
        currency: position.currency,
        fxRateToEur: position.currency === 'EUR' ? 1 : parsedFx,
        priceDate,
      });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Errore nel salvataggio.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 p-0 sm:p-4 overflow-x-hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ref-price-modal-title"
    >
      <div className="bg-white w-full max-w-full sm:max-w-md sm:rounded-xl border border-slate-200 overflow-x-hidden">
        <div className="border-b border-slate-200 px-4 sm:px-5 py-4 flex items-center justify-between gap-2 min-w-0">
          <div className="min-w-0 flex-1">
            <h2 id="ref-price-modal-title" className="text-base font-semibold text-slate-900 truncate">
              Aggiorna prezzo di riferimento
            </h2>
            <p className="text-xs text-slate-500 truncate">
              {position.ticker} · {position.productName}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi finestra"
            className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-4 w-full max-w-full min-w-0">
          <p className="text-xs text-slate-600 leading-relaxed">
            Puoi inserire o correggere manualmente l’ultima quotazione nota per calcolare il
            controvalore e il P&amp;L, oppure premere &ldquo;Aggiorna&rdquo; in alto per scaricare i
            prezzi dalle API di mercato.
          </p>

          <div className="min-w-0 w-full">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Prezzo attuale ({position.currency}) *
            </label>
            <input
              type="number"
              required
              step="any"
              min="0.0001"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              className="w-full min-w-0 max-w-full box-border h-[44px] px-3 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          {position.currency !== 'EUR' && (
            <div className="min-w-0 w-full">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Cambio verso EUR (1 {position.currency} = ? EUR)
              </label>
              <input
                type="number"
                required
                step="any"
                min="0.0001"
                value={fxRate}
                onChange={(e) => setFxRate(e.target.value)}
                className="w-full min-w-0 max-w-full box-border h-[44px] px-3 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
          )}

          <div className="min-w-0 w-full">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Data rilevazione
            </label>
            <input
              type="date"
              required
              value={priceDate}
              onChange={(e) => setPriceDate(e.target.value)}
              className="block w-full min-w-0 max-w-full box-border appearance-none h-[44px] px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          {errorMsg && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
              {errorMsg}
            </div>
          )}

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 min-h-[40px]"
            >
              Annulla
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 min-h-[40px]"
            >
              {saving ? 'Salvataggio...' : 'Salva prezzo'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
