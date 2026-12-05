import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import {
  formatEur,
  formatNumber,
  getDefaultCommissionForType,
  getTodayIsoDate,
  normalizeSymbolKey,
  previewTradeImpact,
} from '../lib/portfolioEngine';
import { extractCachedFxRates } from '../services/marketRefreshService';
import {
  ASSET_TYPE_LABELS,
  AssetType,
  CatalogProduct,
  CurrencyCode,
  MarketQuote,
  OpenPosition,
  PORTFOLIO_DESCRIPTORS,
  PortfolioId,
  PortfolioSettings,
  PortfolioSummary,
  PrefillSuggestionTrade,
  STRATEGY_ACTION_LABELS,
  Transaction,
  TransactionInput,
  TransactionType,
  VALIDATION_LIMITS,
} from '../types/portfolio';

interface TransactionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (input: TransactionInput, editingId?: string) => Promise<void>;
  portfolioId?: PortfolioId;
  settings: PortfolioSettings;
  summary: PortfolioSummary;
  catalog: CatalogProduct[];
  marketQuotes: MarketQuote[];
  initialEdit?: Transaction | null;
  prefillPosition?: OpenPosition | null;
  prefillCatalog?: { product: CatalogProduct; quote?: MarketQuote } | null;
  prefillSuggestion?: PrefillSuggestionTrade | null;
  prefillType?: TransactionType;
}

export const TransactionModal: React.FC<TransactionModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  portfolioId = 'titoli',
  settings,
  summary,
  catalog,
  marketQuotes,
  initialEdit,
  prefillPosition,
  prefillCatalog,
  prefillSuggestion,
  prefillType = 'BUY',
}) => {
  const [type, setType] = useState<TransactionType>('BUY');
  const [productName, setProductName] = useState('');
  const [ticker, setTicker] = useState('');
  const [isin, setIsin] = useState('');
  const [assetType, setAssetType] = useState<AssetType>('ETF');
  const [currency, setCurrency] = useState<CurrencyCode>('EUR');
  const [fxRateToEur, setFxRateToEur] = useState('1');
  const [date, setDate] = useState(getTodayIsoDate());
  const [quantity, setQuantity] = useState('');
  const [price, setPrice] = useState('');
  const [commission, setCommission] = useState('2.95');
  const [commissionTouched, setCommissionTouched] = useState(false);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fxRates = useMemo(() => extractCachedFxRates(marketQuotes), [marketQuotes]);

  const quoteBySymbol = useMemo(() => {
    const map = new Map<string, MarketQuote>();
    for (const q of marketQuotes) {
      map.set(normalizeSymbolKey(q.symbolKey), q);
    }
    return map;
  }, [marketQuotes]);

  const tradeableCatalog = useMemo(
    () => catalog.filter((c) => c.active && c.assetType !== 'INDICE'),
    [catalog]
  );

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setSaving(false);

    if (initialEdit) {
      setType(initialEdit.type);
      setProductName(initialEdit.productName);
      setTicker(initialEdit.ticker);
      setIsin(initialEdit.isin);
      setAssetType(initialEdit.assetType);
      setCurrency(initialEdit.currency);
      setFxRateToEur(String(initialEdit.fxRateToEur));
      setDate(initialEdit.date);
      setQuantity(String(initialEdit.quantity));
      setPrice(String(initialEdit.price));
      setCommission(String(initialEdit.commission));
      setCommissionTouched(true);
      setNote(initialEdit.note);
    } else if (prefillPosition) {
      setType(prefillType);
      setProductName(prefillPosition.productName);
      setTicker(prefillPosition.ticker);
      setIsin(prefillPosition.isin);
      setAssetType(prefillPosition.assetType);
      setCurrency(prefillPosition.currency);
      setFxRateToEur(String(prefillPosition.currentFxRateToEur));
      setDate(getTodayIsoDate());
      setQuantity(prefillType === 'SELL' ? String(prefillPosition.quantity) : '');
      setPrice(String(prefillPosition.currentPrice));
      setCommission(String(getDefaultCommissionForType(settings, prefillPosition.assetType)));
      setCommissionTouched(false);
      setNote('');
    } else if (prefillSuggestion) {
      const txType: TransactionType =
        prefillSuggestion.action === 'REDUCE' || prefillSuggestion.action === 'SELL'
          ? 'SELL'
          : 'BUY';
      const fx =
        prefillSuggestion.currency === 'EUR'
          ? 1
          : prefillSuggestion.fxRateToEur || fxRates[prefillSuggestion.currency] || 1;
      setType(txType);
      setProductName(
        prefillSuggestion.productName.slice(0, VALIDATION_LIMITS.MAX_PRODUCT_NAME_LENGTH)
      );
      setTicker(prefillSuggestion.ticker);
      setIsin(prefillSuggestion.isin);
      setAssetType(prefillSuggestion.assetType);
      setCurrency(prefillSuggestion.currency);
      setFxRateToEur(String(fx));
      setDate(getTodayIsoDate());
      setQuantity(String(prefillSuggestion.quantity));
      setPrice(prefillSuggestion.price > 0 ? String(prefillSuggestion.price) : '');
      setCommission(
        String(getDefaultCommissionForType(settings, prefillSuggestion.assetType))
      );
      setCommissionTouched(false);
      setNote(prefillSuggestion.note.slice(0, VALIDATION_LIMITS.MAX_NOTE_LENGTH));
    } else if (prefillCatalog) {
      const p = prefillCatalog.product;
      const q = prefillCatalog.quote;
      const safeType: AssetType = p.assetType === 'INDICE' ? 'ETF' : p.assetType;
      const cur = q?.currency || p.currency;
      const fx = cur === 'EUR' ? 1 : q?.fxRateToEur || fxRates[cur] || 1;
      setType('BUY');
      setProductName(p.name.slice(0, VALIDATION_LIMITS.MAX_PRODUCT_NAME_LENGTH));
      setTicker(p.ticker);
      setIsin(p.isin);
      setAssetType(safeType);
      setCurrency(cur);
      setFxRateToEur(String(fx));
      setDate(getTodayIsoDate());
      setQuantity('');
      setPrice(q && q.price > 0 ? String(q.price) : '');
      setCommission(String(getDefaultCommissionForType(settings, safeType)));
      setCommissionTouched(false);
      setNote('');
    } else {
      setType(prefillType);
      setProductName('');
      setTicker('');
      setIsin('');
      setAssetType('ETF');
      setCurrency('EUR');
      setFxRateToEur('1');
      setDate(getTodayIsoDate());
      setQuantity('');
      setPrice('');
      setCommission(String(getDefaultCommissionForType(settings, 'ETF')));
      setCommissionTouched(false);
      setNote('');
    }
  }, [
    isOpen,
    initialEdit,
    prefillPosition,
    prefillCatalog,
    prefillSuggestion,
    prefillType,
    settings,
    fxRates,
  ]);

  const handleSelectExistingPosition = (symbolKey: string) => {
    const pos = summary.openPositions.find((p) => p.symbolKey === symbolKey);
    if (!pos) return;
    setProductName(pos.productName);
    setTicker(pos.ticker);
    setIsin(pos.isin);
    setAssetType(pos.assetType);
    setCurrency(pos.currency);
    setFxRateToEur(String(pos.currentFxRateToEur));
    setPrice(String(pos.currentPrice));
    if (!commissionTouched) {
      setCommission(String(getDefaultCommissionForType(settings, pos.assetType)));
    }
  };

  const handleSelectFromCatalog = (tickerKey: string) => {
    const item = tradeableCatalog.find((c) => c.ticker === tickerKey);
    if (!item) return;
    const q = quoteBySymbol.get(normalizeSymbolKey(item.ticker));
    const safeType: AssetType = item.assetType === 'INDICE' ? 'ETF' : item.assetType;
    const cur = q?.currency || item.currency;
    const fx = cur === 'EUR' ? 1 : q?.fxRateToEur || fxRates[cur] || 1;

    setProductName(item.name.slice(0, VALIDATION_LIMITS.MAX_PRODUCT_NAME_LENGTH));
    setTicker(item.ticker);
    setIsin(item.isin);
    setAssetType(safeType);
    setCurrency(cur);
    setFxRateToEur(String(fx));
    if (q && q.price > 0) {
      setPrice(String(q.price));
    }
    if (!commissionTouched) {
      setCommission(String(getDefaultCommissionForType(settings, safeType)));
    }
  };

  const handleAssetTypeChange = (nextType: AssetType) => {
    setAssetType(nextType);
    if (!commissionTouched) {
      setCommission(String(getDefaultCommissionForType(settings, nextType)));
    }
  };

  const handleCurrencyChange = (nextCur: CurrencyCode) => {
    setCurrency(nextCur);
    if (nextCur === 'EUR') {
      setFxRateToEur('1');
    } else if (fxRates[nextCur]) {
      setFxRateToEur(String(fxRates[nextCur]));
    }
  };

  const matchedExisting = useMemo(() => {
    const clean = ticker.trim().toUpperCase();
    if (!clean) return undefined;
    return summary.openPositions.find((p) => p.symbolKey === clean);
  }, [ticker, summary.openPositions]);

  const matchedQuote = useMemo(() => {
    const clean = ticker.trim().toUpperCase();
    if (!clean) return undefined;
    return quoteBySymbol.get(clean);
  }, [ticker, quoteBySymbol]);

  const parsedDraft: TransactionInput = useMemo(() => {
    const q = parseFloat(quantity.replace(',', '.')) || 0;
    const p = parseFloat(price.replace(',', '.')) || 0;
    const c = parseFloat(commission.replace(',', '.')) || 0;
    const fx = parseFloat(fxRateToEur.replace(',', '.')) || 1;
    return {
      type,
      productName: productName.trim(),
      ticker: ticker.trim().toUpperCase(),
      isin: isin.trim().toUpperCase(),
      assetType,
      currency,
      fxRateToEur: fx,
      date,
      quantity: q,
      price: p,
      commission: c,
      note: note.trim(),
      source: initialEdit
        ? initialEdit.source
        : prefillSuggestion
          ? 'SUGGESTION'
          : 'MANUAL',
      suggestionId: initialEdit
        ? initialEdit.suggestionId
        : prefillSuggestion
          ? prefillSuggestion.suggestionKey
          : '',
    };
  }, [
    type,
    productName,
    ticker,
    isin,
    assetType,
    currency,
    fxRateToEur,
    date,
    quantity,
    price,
    commission,
    note,
    initialEdit,
    prefillSuggestion,
  ]);

  const impact = useMemo(
    () => previewTradeImpact(summary, settings, parsedDraft),
    [summary, settings, parsedDraft]
  );

  if (!isOpen) return null;

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!parsedDraft.productName) {
      setErrorMsg('Inserisci il nome del prodotto.');
      return;
    }
    if (!VALIDATION_LIMITS.TICKER_REGEX.test(parsedDraft.ticker)) {
      setErrorMsg('Inserisci un ticker valido (es. VWCE.DE, AAPL, ENI.MI).');
      return;
    }
    if (!VALIDATION_LIMITS.ISIN_REGEX.test(parsedDraft.isin)) {
      setErrorMsg('ISIN non valido: deve essere di 12 caratteri (es. IE00BK5BQT80) o vuoto.');
      return;
    }
    if (parsedDraft.quantity <= 0) {
      setErrorMsg('La quantità deve essere maggiore di zero.');
      return;
    }
    if (parsedDraft.price < 0) {
      setErrorMsg('Il prezzo non può essere negativo.');
      return;
    }
    if (parsedDraft.fxRateToEur <= 0) {
      setErrorMsg('Il cambio verso EUR deve essere maggiore di zero.');
      return;
    }

    setSaving(true);
    try {
      await onSubmit(parsedDraft, initialEdit?.id);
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
      aria-labelledby="tx-modal-title"
    >
      <div className="bg-white w-full max-w-full sm:max-w-2xl sm:rounded-xl border border-slate-200 max-h-[92vh] overflow-y-auto overflow-x-hidden">
        <div className="sticky top-0 z-10 bg-white border-b border-slate-200 px-4 sm:px-5 py-4 flex items-center justify-between gap-2 min-w-0">
          <div className="min-w-0 flex-1">
            <h2 id="tx-modal-title" className="text-lg font-semibold text-slate-900 truncate">
              {initialEdit
                ? 'Modifica operazione'
                : prefillSuggestion
                  ? 'Applica suggerimento strategia'
                  : 'Nuova operazione manuale'}
            </h2>
            <p className="text-xs text-slate-500">
              {PORTFOLIO_DESCRIPTORS[portfolioId].name} (ID: <span className="font-mono">{portfolioId}</span>) · Conto virtuale separato, nessun ordine reale inviato
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi finestra"
            className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors min-h-[40px] min-w-[40px] shrink-0 flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleFormSubmit} className="p-4 sm:p-5 space-y-5 w-full max-w-full min-w-0">
          {prefillSuggestion && !initialEdit && (
            <div className="bg-teal-50 border border-teal-200 rounded-lg px-3.5 py-2.5 text-xs text-teal-900 break-words">
              <span className="font-semibold">
                Precompilato da Strategia ({STRATEGY_ACTION_LABELS[prefillSuggestion.action]}):
              </span>{' '}
              puoi modificare prezzo, quantità e commissione prima di confermare. Alla conferma il
              suggerimento verrà segnato come applicato nello storico decisioni.
            </div>
          )}

          {/* Tipo operazione + Selettori rapidi */}
          <div className="space-y-3 min-w-0">
            <div className="inline-flex p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setType('BUY')}
                className={`px-4 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  type === 'BUY'
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Acquisto
              </button>
              <button
                type="button"
                onClick={() => setType('SELL')}
                className={`px-4 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  type === 'SELL'
                    ? 'bg-red-600 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Vendita
              </button>
            </div>

            {!initialEdit && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
                {tradeableCatalog.length > 0 && (
                  <div className="min-w-0 w-full">
                    <select
                      aria-label="Scegli dal Catalogo prodotti"
                      defaultValue=""
                      onChange={(e) => {
                        if (e.target.value) handleSelectFromCatalog(e.target.value);
                      }}
                      className="w-full min-w-0 max-w-full box-border h-[42px] px-3 text-base sm:text-xs bg-white border border-slate-300 rounded-lg text-slate-700 truncate focus:outline-none focus:ring-2 focus:ring-teal-600"
                    >
                      <option value="">Scegli dal Catalogo prodotti...</option>
                      {tradeableCatalog.map((item) => (
                        <option key={item.id} value={item.ticker}>
                          {item.ticker} — {item.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {summary.openPositions.length > 0 && (
                  <div className="min-w-0 w-full">
                    <select
                      aria-label="Compila da posizione aperta"
                      defaultValue=""
                      onChange={(e) => {
                        if (e.target.value) handleSelectExistingPosition(e.target.value);
                      }}
                      className="w-full min-w-0 max-w-full box-border h-[42px] px-3 text-base sm:text-xs bg-white border border-slate-300 rounded-lg text-slate-700 truncate focus:outline-none focus:ring-2 focus:ring-teal-600"
                    >
                      <option value="">Compila da posizione aperta...</option>
                      {summary.openPositions.map((pos) => (
                        <option key={pos.symbolKey} value={pos.symbolKey}>
                          {pos.ticker} — {formatNumber(pos.quantity, 4)} quote in portafoglio
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 min-w-0">
            <div className="sm:col-span-2 min-w-0 w-full">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nome prodotto *
              </label>
              <input
                type="text"
                required
                maxLength={VALIDATION_LIMITS.MAX_PRODUCT_NAME_LENGTH}
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
                placeholder="Es. Vanguard FTSE All-World UCITS ETF (Acc)"
                className="w-full min-w-0 max-w-full box-border h-[44px] px-3 text-base sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div className="min-w-0 w-full">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Ticker API / Borsa *
              </label>
              <input
                type="text"
                required
                maxLength={VALIDATION_LIMITS.MAX_TICKER_LENGTH}
                value={ticker}
                onChange={(e) => setTicker(e.target.value)}
                placeholder="Es. VWCE.DE, ENI.MI, AAPL"
                className="w-full min-w-0 max-w-full box-border h-[44px] px-3 text-base sm:text-sm font-mono uppercase border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div className="min-w-0 w-full">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                ISIN (facoltativo)
              </label>
              <input
                type="text"
                maxLength={VALIDATION_LIMITS.MAX_ISIN_LENGTH}
                value={isin}
                onChange={(e) => setIsin(e.target.value)}
                placeholder="Es. IE00BK5BQT80"
                className="w-full min-w-0 max-w-full box-border h-[44px] px-3 text-base sm:text-sm font-mono uppercase border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div className="min-w-0 w-full">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Tipo prodotto
              </label>
              <select
                value={assetType}
                onChange={(e) => handleAssetTypeChange(e.target.value as AssetType)}
                className="w-full min-w-0 max-w-full box-border h-[44px] px-3 text-base sm:text-sm bg-white border border-slate-300 rounded-lg truncate focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                {(Object.keys(ASSET_TYPE_LABELS) as AssetType[]).map((key) => (
                  <option key={key} value={key}>
                    {ASSET_TYPE_LABELS[key]}
                  </option>
                ))}
              </select>
            </div>

            <div className="min-w-0 w-full">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Data esecuzione *
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="block w-full min-w-0 max-w-full box-border appearance-none h-[44px] px-3 text-base sm:text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div className="min-w-0 w-full">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Valuta di quotazione
              </label>
              <select
                value={currency}
                onChange={(e) => handleCurrencyChange(e.target.value as CurrencyCode)}
                className="w-full min-w-0 max-w-full box-border h-[44px] px-3 text-base sm:text-sm bg-white border border-slate-300 rounded-lg truncate focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="EUR">EUR (€)</option>
                <option value="USD">USD ($)</option>
                <option value="GBP">GBP (£)</option>
                <option value="CHF">CHF</option>
                <option value="DKK">DKK</option>
              </select>
            </div>

            <div className="min-w-0 w-full">
              <label className="block text-xs font-medium text-slate-700 mb-1 truncate">
                Cambio verso EUR (1 {currency} = ? EUR)
              </label>
              <input
                type="number"
                step="any"
                min="0.0001"
                disabled={currency === 'EUR'}
                value={fxRateToEur}
                onChange={(e) => setFxRateToEur(e.target.value)}
                className="w-full min-w-0 max-w-full box-border h-[44px] px-3 text-base sm:text-sm font-mono border border-slate-300 rounded-lg disabled:bg-slate-100 disabled:text-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div className="min-w-0 w-full">
              <div className="flex items-center justify-between gap-2 mb-1 min-w-0">
                <label className="block text-xs font-medium text-slate-700 truncate">
                  Quantità / Quote *
                </label>
                {type === 'SELL' && matchedExisting && (
                  <button
                    type="button"
                    onClick={() => setQuantity(String(matchedExisting.quantity))}
                    className="text-xs text-teal-700 hover:underline shrink-0 whitespace-nowrap"
                  >
                    Max ({formatNumber(matchedExisting.quantity, 4)})
                  </button>
                )}
              </div>
              <input
                type="number"
                required
                step="any"
                min="0.000001"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                placeholder="0"
                className="w-full min-w-0 max-w-full box-border h-[44px] px-3 text-base sm:text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div className="min-w-0 w-full">
              <div className="flex items-center justify-between gap-2 mb-1 min-w-0">
                <label className="block text-xs font-medium text-slate-700 truncate">
                  Prezzo ({currency}) *
                </label>
                {(matchedQuote || matchedExisting) && (
                  <button
                    type="button"
                    onClick={() =>
                      setPrice(
                        String(
                          matchedQuote?.price || matchedExisting?.currentPrice || ''
                        )
                      )
                    }
                    className="text-xs text-teal-700 hover:underline shrink-0 whitespace-nowrap"
                  >
                    Usa ultimo (
                    {formatNumber(
                      matchedQuote?.price || matchedExisting?.currentPrice || 0,
                      2
                    )}
                    )
                  </button>
                )}
              </div>
              <input
                type="number"
                required
                step="any"
                min="0"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="0.00"
                className="w-full min-w-0 max-w-full box-border h-[44px] px-3 text-base sm:text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div className="min-w-0 w-full">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Commissione simulata (EUR)
              </label>
              <input
                type="number"
                step="any"
                min="0"
                value={commission}
                onChange={(e) => {
                  setCommissionTouched(true);
                  setCommission(e.target.value);
                }}
                className="w-full min-w-0 max-w-full box-border h-[44px] px-3 text-base sm:text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div className="min-w-0 w-full">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nota facoltativa
              </label>
              <input
                type="text"
                maxLength={VALIDATION_LIMITS.MAX_NOTE_LENGTH}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Motivazione o piano d'ingresso"
                className="w-full min-w-0 max-w-full box-border h-[44px] px-3 text-base sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
          </div>

          {/* Riepilogo simulato operazione */}
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-2.5 min-w-0">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs min-w-0">
              <div className="min-w-0">
                <span className="text-slate-500 block">Controvalore lordo</span>
                <span className="font-mono tabular-nums font-medium text-slate-900">
                  {formatEur(impact.grossEur)}
                </span>
              </div>
              <div className="min-w-0">
                <span className="text-slate-500 block">Impatto liquidità</span>
                <span
                  className={`font-mono tabular-nums font-medium ${
                    impact.netCashImpactEur >= 0 ? 'text-emerald-700' : 'text-slate-900'
                  }`}
                >
                  {formatEur(impact.netCashImpactEur, true)}
                </span>
              </div>
              <div className="col-span-2 sm:col-span-1 min-w-0">
                <span className="text-slate-500 block">Liquidità dopo operazione</span>
                <span
                  className={`font-mono tabular-nums font-medium ${
                    impact.projectedCashEur < 0 ? 'text-red-700' : 'text-slate-900'
                  }`}
                >
                  {formatEur(impact.projectedCashEur)} ({formatNumber(impact.projectedCashPct, 1)}%)
                </span>
              </div>
            </div>

            {impact.alerts.length > 0 && parsedDraft.quantity > 0 && (
              <div className="pt-2 border-t border-slate-200 space-y-1">
                {impact.alerts.map((alertText, idx) => (
                  <div key={idx} className="flex items-start gap-2 text-xs text-amber-800">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600" />
                    <span>{alertText}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800"
            >
              {errorMsg}
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors min-h-[44px]"
            >
              Annulla
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors min-h-[44px]"
            >
              {saving
                ? 'Salvataggio...'
                : initialEdit
                  ? 'Salva modifiche'
                  : type === 'BUY'
                    ? 'Registra acquisto'
                    : 'Registra vendita'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
