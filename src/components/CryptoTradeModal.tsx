import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Coins, X } from 'lucide-react';
import {
  formatCryptoQuantity,
  normalizeCryptoBaseCode,
  normalizeCryptoSymbol,
  previewCryptoTradeImpact,
} from '../lib/cryptoEngine';
import { formatDateTimeIt, formatEur, getTodayIsoDate } from '../lib/portfolioEngine';
import {
  CRYPTO_CATEGORY_LABELS,
  CryptoAsset,
  CryptoCategory,
  CryptoPortfolioSettings,
  CryptoPortfolioSummary,
  CryptoPrefillTrade,
  CryptoQuote,
  CryptoTradeCurrency,
  CryptoTransaction,
  CryptoTransactionInput,
  CryptoTransactionType,
} from '../types/crypto';
import { PORTFOLIO_DESCRIPTORS } from '../types/portfolio';

interface CryptoTradeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (input: CryptoTransactionInput, editingId?: string) => Promise<void>;
  settings: CryptoPortfolioSettings;
  summary: CryptoPortfolioSummary;
  catalog: CryptoAsset[];
  quotes: CryptoQuote[];
  prefill?: CryptoPrefillTrade | null;
  initialEdit?: CryptoTransaction | null;
}

export const CryptoTradeModal: React.FC<CryptoTradeModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  settings,
  summary,
  catalog,
  quotes,
  prefill,
  initialEdit,
}) => {
  const [type, setType] = useState<CryptoTransactionType>('BUY');
  const [symbol, setSymbol] = useState('BTC-EUR');
  const [baseCode, setBaseCode] = useState('BTC');
  const [assetName, setAssetName] = useState('Bitcoin');
  const [category, setCategory] = useState<CryptoCategory>('RISERVA_VALORE');
  const [currency, setCurrency] = useState<CryptoTradeCurrency>('EUR');
  const [fxRateToEur, setFxRateToEur] = useState('1');
  const [date, setDate] = useState(getTodayIsoDate());
  const [quantity, setQuantity] = useState('');
  const [price, setPrice] = useState('');
  const [feeEur, setFeeEur] = useState('0');
  const [feeTouched, setFeeTouched] = useState(false);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const quoteBySym = useMemo(() => {
    const m = new Map<string, CryptoQuote>();
    for (const q of quotes) {
      m.set(normalizeCryptoSymbol(q.symbolKey), q);
    }
    return m;
  }, [quotes]);

  const activeCatalog = useMemo(() => catalog.filter((a) => a.active), [catalog]);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg('');
    setSaving(false);

    if (initialEdit) {
      setType(initialEdit.type);
      setSymbol(initialEdit.symbol);
      setBaseCode(initialEdit.baseCode);
      setAssetName(initialEdit.assetName);
      setCategory(initialEdit.category);
      setCurrency(initialEdit.currency);
      setFxRateToEur(String(initialEdit.fxRateToEur));
      setDate(initialEdit.date);
      setQuantity(String(initialEdit.quantity));
      setPrice(String(initialEdit.price));
      setFeeEur(String(initialEdit.feeEur));
      setFeeTouched(true);
      setNote(initialEdit.note);
      return;
    }

    if (prefill) {
      setType(prefill.type);
      setSymbol(prefill.symbol);
      setBaseCode(prefill.baseCode);
      setAssetName(prefill.assetName);
      setCategory(prefill.category);
      setCurrency('EUR');
      setFxRateToEur('1');
      setDate(getTodayIsoDate());
      setPrice(prefill.priceEur > 0 ? String(Number(prefill.priceEur.toFixed(4))) : '');
      setQuantity(prefill.quantity && prefill.quantity > 0 ? String(prefill.quantity) : '');
      setFeeTouched(false);
      setNote(prefill.note || '');
      return;
    }

    const first = activeCatalog[0] || {
      symbol: 'BTC-EUR',
      baseCode: 'BTC',
      name: 'Bitcoin',
      category: 'RISERVA_VALORE' as CryptoCategory,
    };
    const q = quoteBySym.get(normalizeCryptoSymbol(first.symbol));
    setType('BUY');
    setSymbol(first.symbol);
    setBaseCode(first.baseCode);
    setAssetName(first.name);
    setCategory(first.category);
    setCurrency('EUR');
    setFxRateToEur('1');
    setDate(getTodayIsoDate());
    setPrice(q && q.priceEur > 0 ? String(Number(q.priceEur.toFixed(4))) : '');
    setQuantity('');
    setFeeTouched(false);
    setNote('');
  }, [isOpen, initialEdit, prefill, activeCatalog, quoteBySym]);

  const numQty = parseFloat(quantity.replace(',', '.')) || 0;
  const numPrice = parseFloat(price.replace(',', '.')) || 0;
  const numFx = parseFloat(fxRateToEur.replace(',', '.')) || 1;
  const grossEur = numQty * numPrice * numFx;

  useEffect(() => {
    if (!feeTouched) {
      const autoFee = Number(((grossEur * settings.tradingFeePct) / 100).toFixed(2));
      setFeeEur(String(autoFee));
    }
  }, [grossEur, settings.tradingFeePct, feeTouched]);

  const numFee = parseFloat(feeEur.replace(',', '.')) || 0;

  const impact = useMemo(
    () =>
      previewCryptoTradeImpact({
        summary,
        settings,
        type,
        symbol,
        baseCode,
        quantity: numQty,
        price: numPrice,
        fxRateToEur: numFx,
        feeEur: numFee,
      }),
    [summary, settings, type, symbol, baseCode, numQty, numPrice, numFx, numFee]
  );

  if (!isOpen) return null;

  const handleSelectCatalogAsset = (sym: string) => {
    const found = catalog.find((c) => normalizeCryptoSymbol(c.symbol) === sym);
    if (!found) return;
    setSymbol(found.symbol);
    setBaseCode(found.baseCode);
    setAssetName(found.name);
    setCategory(found.category);
    const q = quoteBySym.get(normalizeCryptoSymbol(found.symbol));
    if (q) {
      if (currency === 'EUR' && q.priceEur > 0) {
        setPrice(String(Number(q.priceEur.toFixed(4))));
        setFxRateToEur('1');
      } else if (currency === 'USD' && q.priceUsd > 0) {
        setPrice(String(Number(q.priceUsd.toFixed(4))));
        setFxRateToEur(String(Number((q.priceEur / q.priceUsd).toFixed(4))));
      }
    }
  };

  const applyBudgetEur = (budgetEur: number) => {
    if (numPrice <= 0 || numFx <= 0) return;
    const unitEur = numPrice * numFx;
    const rawQty = budgetEur / (unitEur * (1 + settings.tradingFeePct / 100));
    setQuantity(String(Number(rawQty.toFixed(8))));
  };

  const heldPosition = summary.openPositions.find(
    (p) => normalizeCryptoSymbol(p.symbolKey) === normalizeCryptoSymbol(symbol)
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (numQty <= 0 || numPrice <= 0 || numFx <= 0) {
      setErrorMsg('Inserisci quantità, prezzo e tasso di cambio maggiori di zero.');
      return;
    }
    if (!initialEdit && impact.errors.length > 0) {
      setErrorMsg(impact.errors[0]);
      return;
    }

    setSaving(true);
    try {
      await onSubmit(
        {
          type,
          symbol: normalizeCryptoSymbol(symbol),
          baseCode: normalizeCryptoBaseCode(baseCode || symbol),
          assetName: assetName.trim() || baseCode,
          category,
          currency,
          fxRateToEur: numFx,
          date,
          quantity: numQty,
          price: numPrice,
          feeEur: Math.max(0, numFee),
          note: note.trim(),
          source: prefill?.suggestionKey ? 'SUGGESTION' : 'MANUAL',
          suggestionId: prefill?.suggestionKey || '',
        },
        initialEdit?.id
      );
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Errore salvataggio operazione cripto.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 p-0 sm:p-4 overflow-x-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Operazione Portafoglio Criptovalute"
    >
      <div className="bg-white border border-slate-200 sm:rounded-xl shadow-xl w-full max-w-full sm:max-w-lg max-h-[92vh] overflow-y-auto overflow-x-hidden">
        <div className="sticky top-0 z-10 bg-white px-4 sm:px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Coins className="w-4 h-4 text-amber-600 shrink-0" />
              <h2 className="text-base font-semibold text-slate-900 truncate">
                {initialEdit ? 'Modifica operazione cripto' : 'Nuova operazione cripto'}
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              {PORTFOLIO_DESCRIPTORS.crypto.name} (ID: <span className="font-mono">crypto</span>) · Liquidità:{' '}
              {formatEur(summary.cashEur)}
              {summary.stablecoinsEur > 0 ? ` (+ ${formatEur(summary.stablecoinsEur)} stable)` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi"
            className="p-2 text-slate-500 hover:text-slate-900 rounded-lg min-h-[40px] min-w-[40px] flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg">
            {(['BUY', 'SELL'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setType(t)}
                className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                  type === t
                    ? t === 'BUY'
                      ? 'bg-teal-700 text-white'
                      : 'bg-red-700 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t === 'BUY' ? 'Acquista (BUY)' : 'Vendi (SELL)'}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Criptovaluta dal catalogo
              </label>
              <select
                value={normalizeCryptoSymbol(symbol)}
                onChange={(e) => handleSelectCatalogAsset(e.target.value)}
                className="px-3 py-2 text-base sm:text-sm border border-slate-300 rounded-lg w-full min-w-0 max-w-full box-border bg-white"
              >
                {catalog.map((a) => (
                  <option key={a.id} value={normalizeCryptoSymbol(a.symbol)}>
                    {a.baseCode} — {a.name} ({CRYPTO_CATEGORY_LABELS[a.category]}){!a.active ? ' · Disattivo' : ''}
                  </option>
                ))}
                {!catalog.some(
                  (a) => normalizeCryptoSymbol(a.symbol) === normalizeCryptoSymbol(symbol)
                ) && (
                  <option value={normalizeCryptoSymbol(symbol)}>
                    {baseCode} — {assetName}
                  </option>
                )}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Data esecuzione
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="px-3 py-2 text-base sm:text-sm border border-slate-300 rounded-lg w-full min-w-0 max-w-full box-border font-mono"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Valuta</label>
              <select
                value={currency}
                onChange={(e) => {
                  const nextCur = e.target.value as CryptoTradeCurrency;
                  setCurrency(nextCur);
                  const q = quoteBySym.get(normalizeCryptoSymbol(symbol));
                  if (nextCur === 'EUR') {
                    setFxRateToEur('1');
                    if (q && q.priceEur > 0) setPrice(String(Number(q.priceEur.toFixed(4))));
                  } else {
                    const fx =
                      q && q.priceUsd > 0 ? Number((q.priceEur / q.priceUsd).toFixed(4)) : 0.925;
                    setFxRateToEur(String(fx));
                    if (q && q.priceUsd > 0) setPrice(String(Number(q.priceUsd.toFixed(4))));
                  }
                }}
                className="px-3 py-2 text-base sm:text-sm border border-slate-300 rounded-lg w-full min-w-0 max-w-full box-border bg-white"
              >
                <option value="EUR">EUR (€)</option>
                <option value="USD">USD ($)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Prezzo unit. ({currency})
              </label>
              <input
                type="number"
                step="any"
                min="0"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                className="px-3 py-2 text-base sm:text-sm border border-slate-300 rounded-lg w-full min-w-0 max-w-full box-border font-mono tabular-nums"
                required
              />
              {(() => {
                const q = quoteBySym.get(normalizeCryptoSymbol(symbol));
                if (!q?.fetchedAtIso) return null;
                return (
                  <p className="text-[10px] font-mono text-slate-500 mt-1 truncate">
                    Ultimo 24/7: {formatDateTimeIt(q.fetchedAtIso)} ({q.provider})
                  </p>
                );
              })()}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Cambio in EUR
              </label>
              <input
                type="number"
                step="0.0001"
                min="0.01"
                value={fxRateToEur}
                disabled={currency === 'EUR'}
                onChange={(e) => setFxRateToEur(e.target.value)}
                className="px-3 py-2 text-base sm:text-sm border border-slate-300 rounded-lg w-full min-w-0 max-w-full box-border font-mono tabular-nums disabled:opacity-60"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-slate-700">
                Quantità ({baseCode})
              </label>
              {type === 'SELL' && heldPosition && (
                <span className="text-[11px] font-mono text-slate-500">
                  Disponibili: {formatCryptoQuantity(heldPosition.quantity)} {baseCode}
                </span>
              )}
            </div>
            <input
              type="number"
              step="any"
              min="0"
              placeholder="Es. 0.00125000 (fino a 8 decimali)"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              className="px-3 py-2 text-base sm:text-sm border border-slate-300 rounded-lg w-full min-w-0 max-w-full box-border font-mono tabular-nums"
              required
            />
            {type === 'BUY' ? (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                {[1000, 2500, 5000, 10000].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => applyBudgetEur(amt)}
                    className="px-2 py-1 text-[11px] font-mono text-slate-700 bg-slate-100 hover:bg-slate-200 rounded"
                  >
                    {formatEur(amt)}
                  </button>
                ))}
              </div>
            ) : (
              heldPosition && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  {[0.25, 0.5, 1].map((frac) => (
                    <button
                      key={frac}
                      type="button"
                      onClick={() =>
                        setQuantity(String(Number((heldPosition.quantity * frac).toFixed(8))))
                      }
                      className="px-2 py-1 text-[11px] font-mono text-slate-700 bg-slate-100 hover:bg-slate-200 rounded"
                    >
                      {Math.round(frac * 100)}%
                    </button>
                  ))}
                </div>
              )
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Commissioni e spread simulati (EUR · {settings.tradingFeePct}%)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={feeEur}
                onChange={(e) => {
                  setFeeTouched(true);
                  setFeeEur(e.target.value);
                }}
                className="px-3 py-2 text-base sm:text-sm border border-slate-300 rounded-lg w-full min-w-0 max-w-full box-border font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Controvalore lordo (EUR)
              </label>
              <div className="px-3 py-2 text-sm border border-slate-200 bg-slate-50 rounded-lg font-mono tabular-nums font-semibold text-slate-900">
                {formatEur(grossEur)}
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Nota</label>
            <input
              type="text"
              maxLength={300}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Es. Prima tranche accumulo Core"
              className="px-3 py-2 text-base sm:text-sm border border-slate-300 rounded-lg w-full min-w-0 max-w-full box-border"
            />
          </div>

          {grossEur > 0 && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-1 font-mono tabular-nums">
              <div className="flex justify-between">
                <span className="font-sans text-slate-600">Impatto cassa cripto:</span>
                <span className="font-semibold text-slate-900">
                  {formatEur(impact.netCashImpactEur, true)} (cassa finale{' '}
                  {formatEur(impact.projectedCashEur)})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="font-sans text-slate-600">Peso stimato {baseCode}:</span>
                <span className="text-slate-900">
                  {impact.projectedAssetWeightPct.toFixed(1)}% (limite {settings.maxSingleAssetPct}%)
                </span>
              </div>
              {impact.warnings.map((w, idx) => (
                <p key={idx} className="font-sans text-amber-700 pt-1">
                  • {w}
                </p>
              ))}
            </div>
          )}

          {errorMsg && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2 text-xs text-red-800">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Annulla
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold text-white bg-amber-600 rounded-lg hover:bg-amber-700 disabled:opacity-50 min-h-[40px]"
            >
              {saving ? 'Salvataggio...' : initialEdit ? 'Salva modifiche' : 'Conferma operazione'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
