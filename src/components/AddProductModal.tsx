import React, { useState } from 'react';
import { Loader2, Plus, Search, X } from 'lucide-react';
import { searchCatalogProductsApi } from '../services/marketRefreshService';
import {
  ASSET_TYPE_SHORT,
  CatalogAssetType,
  CatalogProductInput,
  CurrencyCode,
  FinecoAvailability,
  ProductSearchCandidate,
  VALIDATION_LIMITS,
} from '../types/portfolio';

interface AddProductModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaveProduct: (input: CatalogProductInput) => Promise<void>;
}

export const AddProductModal: React.FC<AddProductModalProps> = ({
  isOpen,
  onClose,
  onSaveProduct,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<ProductSearchCandidate[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [ticker, setTicker] = useState('');
  const [isin, setIsin] = useState('');
  const [assetType, setAssetType] = useState<CatalogAssetType>('ETF');
  const [currency, setCurrency] = useState<CurrencyCode>('EUR');
  const [exchange, setExchange] = useState('');
  const [terPct, setTerPct] = useState('0.20');
  const [finecoAvailable, setFinecoAvailable] = useState<FinecoAvailability>('TO_VERIFY');
  const [inWatchlist, setInWatchlist] = useState(true);
  const [broadDiversified, setBroadDiversified] = useState(true);
  const [sector, setSector] = useState('');
  const [geography, setGeography] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim().length < 2) {
      setSearchError('Inserisci almeno 2 caratteri (ISIN, ticker o nome).');
      return;
    }
    setSearching(true);
    setSearchError(null);
    try {
      const results = await searchCatalogProductsApi(searchQuery);
      setSearchResults(results);
      if (results.length === 0) {
        setSearchError(
          'Nessun risultato automatico trovato. Puoi inserire manualmente i campi qui sotto.'
        );
      }
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Ricerca non disponibile.');
    } finally {
      setSearching(false);
    }
  };

  const applyCandidate = (c: ProductSearchCandidate) => {
    setName(c.name);
    setTicker(c.ticker);
    if (c.isin) setIsin(c.isin);
    setAssetType(c.assetType);
    setCurrency(c.currency);
    setExchange(c.exchange);
    setTerPct(c.assetType === 'ETF' || c.assetType === 'ETC' ? '0.20' : '');
    setBroadDiversified(c.assetType === 'ETF');
    setFormError(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const cleanTicker = ticker.trim().toUpperCase();
    const cleanIsin = isin.trim().toUpperCase();

    if (!name.trim()) {
      setFormError('Il nome del prodotto è obbligatorio.');
      return;
    }
    if (!VALIDATION_LIMITS.TICKER_REGEX.test(cleanTicker)) {
      setFormError('Ticker non valido.');
      return;
    }
    if (!VALIDATION_LIMITS.ISIN_REGEX.test(cleanIsin)) {
      setFormError('ISIN non valido (12 caratteri alfanumerici, es. IE00BK5BQT80, o vuoto).');
      return;
    }

    const parsedTer =
      terPct.trim() === '' ? -1 : parseFloat(terPct.replace(',', '.'));

    setSaving(true);
    try {
      await onSaveProduct({
        isin: cleanIsin,
        name: name.trim(),
        ticker: cleanTicker,
        assetType,
        currency,
        exchange: exchange.trim(),
        terPct: Number.isFinite(parsedTer) ? parsedTer : -1,
        finecoAvailable,
        active: assetType !== 'INDICE',
        inWatchlist,
        isBenchmark: assetType === 'INDICE',
        broadDiversified,
        sector: sector.trim(),
        geography: geography.trim(),
        dataQuality: 'UNVERIFIED',
        verificationNote: 'Aggiunto dall’utente; verifica prezzi al prossimo aggiornamento.',
        lastCheckedAtMs: 0,
      });
      onClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Errore nel salvataggio.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 p-0 sm:p-4 overflow-x-hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-catalog-title"
    >
      <div className="bg-white w-full max-w-full sm:max-w-2xl sm:rounded-xl border border-slate-200 max-h-[92vh] overflow-y-auto overflow-x-hidden">
        <div className="sticky top-0 z-10 bg-white border-b border-slate-200 px-4 sm:px-5 py-4 flex items-center justify-between gap-2 min-w-0">
          <div className="min-w-0 flex-1">
            <h2 id="add-catalog-title" className="text-lg font-semibold text-slate-900 truncate">
              Aggiungi prodotto al catalogo
            </h2>
            <p className="text-xs text-slate-500">
              Cerca per ISIN o nome (Yahoo Finance + OpenFIGI) oppure inserisci manualmente
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi"
            className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-5 w-full max-w-full min-w-0">
          {/* Ricerca per ISIN o nome */}
          <form onSubmit={handleSearch} className="space-y-2 min-w-0">
            <label className="block text-xs font-medium text-slate-700">
              Cerca per ISIN, nome o ticker
            </label>
            <div className="flex gap-2 min-w-0">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Es. IE00BK5BQT80 oppure Vanguard FTSE All-World"
                  className="w-full min-w-0 max-w-full box-border h-[42px] pl-9 pr-3 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
              <button
                type="submit"
                disabled={searching}
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap shrink-0 h-[42px]"
              >
                {searching ? (
                  <span className="inline-flex items-center gap-1.5">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Cerco...</span>
                  </span>
                ) : (
                  'Cerca'
                )}
              </button>
            </div>
            {searchError && <p className="text-xs text-amber-700">{searchError}</p>}

            {searchResults.length > 0 && (
              <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-48 overflow-y-auto">
                {searchResults.map((c) => (
                  <button
                    key={`${c.ticker}-${c.provider}`}
                    type="button"
                    onClick={() => applyCandidate(c)}
                    className="w-full text-left px-3 py-2.5 hover:bg-slate-50 flex items-center justify-between gap-3 text-xs transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 truncate">{c.name}</p>
                      <p className="text-slate-500 font-mono truncate">
                        {c.ticker} · {ASSET_TYPE_SHORT[c.assetType]} · {c.currency}
                        {c.exchange ? ` · ${c.exchange}` : ''}
                      </p>
                    </div>
                    <span className="text-teal-700 font-medium shrink-0">Seleziona</span>
                  </button>
                ))}
              </div>
            )}
          </form>

          {/* Form dettagli prodotto */}
          <form onSubmit={handleSave} className="space-y-4 border-t border-slate-200 pt-4 min-w-0 w-full max-w-full">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 min-w-0">
              <div className="sm:col-span-2 min-w-0 w-full">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nome prodotto *
                </label>
                <input
                  type="text"
                  required
                  maxLength={VALIDATION_LIMITS.MAX_CATALOG_NAME_LENGTH}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full min-w-0 max-w-full box-border h-[42px] px-3 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div className="min-w-0 w-full">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Ticker API (con suffisso borsa, es. .MI, .DE) *
                </label>
                <input
                  type="text"
                  required
                  maxLength={VALIDATION_LIMITS.MAX_TICKER_LENGTH}
                  value={ticker}
                  onChange={(e) => setTicker(e.target.value)}
                  placeholder="Es. VWCE.MI"
                  className="w-full min-w-0 max-w-full box-border h-[42px] px-3 text-sm font-mono uppercase border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div className="min-w-0 w-full">
                <label className="block text-xs font-medium text-slate-700 mb-1">ISIN</label>
                <input
                  type="text"
                  maxLength={VALIDATION_LIMITS.MAX_ISIN_LENGTH}
                  value={isin}
                  onChange={(e) => setIsin(e.target.value)}
                  placeholder="Es. IE00BK5BQT80"
                  className="w-full min-w-0 max-w-full box-border h-[42px] px-3 text-sm font-mono uppercase border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div className="min-w-0 w-full">
                <label className="block text-xs font-medium text-slate-700 mb-1">Tipo</label>
                <select
                  value={assetType}
                  onChange={(e) => setAssetType(e.target.value as CatalogAssetType)}
                  className="w-full min-w-0 max-w-full box-border h-[42px] px-3 text-sm bg-white border border-slate-300 rounded-lg truncate focus:outline-none focus:ring-2 focus:ring-teal-600"
                >
                  <option value="ETF">ETF / ETN</option>
                  <option value="AZIONE">Azione</option>
                  <option value="OBBLIGAZIONE">Obbligazione / Titolo di Stato</option>
                  <option value="FONDO">Fondo / SICAV</option>
                  <option value="ETC">ETC (Materie Prime)</option>
                  <option value="INDICE">Indice Benchmark</option>
                </select>
              </div>

              <div className="min-w-0 w-full">
                <label className="block text-xs font-medium text-slate-700 mb-1">Valuta</label>
                <select
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                  className="w-full min-w-0 max-w-full box-border h-[42px] px-3 text-sm bg-white border border-slate-300 rounded-lg truncate focus:outline-none focus:ring-2 focus:ring-teal-600"
                >
                  <option value="EUR">EUR</option>
                  <option value="USD">USD</option>
                  <option value="GBP">GBP</option>
                  <option value="CHF">CHF</option>
                  <option value="DKK">DKK</option>
                </select>
              </div>

              <div className="min-w-0 w-full">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Mercato di quotazione
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={exchange}
                  onChange={(e) => setExchange(e.target.value)}
                  placeholder="Es. Borsa Italiana, XETRA, NASDAQ"
                  className="w-full min-w-0 max-w-full box-border h-[42px] px-3 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div className="min-w-0 w-full">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  TER annuo % (vuoto se azione)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max="15"
                  value={terPct}
                  onChange={(e) => setTerPct(e.target.value)}
                  placeholder="0.20"
                  className="w-full min-w-0 max-w-full box-border h-[42px] px-3 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div className="min-w-0 w-full">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Disponibile su Fineco
                </label>
                <select
                  value={finecoAvailable}
                  onChange={(e) => setFinecoAvailable(e.target.value as FinecoAvailability)}
                  className="w-full min-w-0 max-w-full box-border h-[42px] px-3 text-sm bg-white border border-slate-300 rounded-lg truncate focus:outline-none focus:ring-2 focus:ring-teal-600"
                >
                  <option value="TO_VERIFY">Da verificare</option>
                  <option value="YES">Sì (disponibile)</option>
                  <option value="NO">No</option>
                </select>
              </div>

              <div className="min-w-0 w-full">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Settore / Categoria
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={sector}
                  onChange={(e) => setSector(e.target.value)}
                  placeholder="Es. Azionario Globale"
                  className="w-full min-w-0 max-w-full box-border h-[42px] px-3 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div className="min-w-0 w-full">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Area geografica
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={geography}
                  onChange={(e) => setGeography(e.target.value)}
                  placeholder="Es. Globale, USA, Europa, Italia"
                  className="w-full min-w-0 max-w-full box-border h-[42px] px-3 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div className="sm:col-span-2 flex flex-wrap gap-5 pt-1">
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={inWatchlist}
                    onChange={(e) => setInWatchlist(e.target.checked)}
                    className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                  />
                  <span>Includi in Watchlist (aggiornato ad ogni apertura)</span>
                </label>

                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={broadDiversified}
                    onChange={(e) => setBroadDiversified(e.target.checked)}
                    className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                  />
                  <span>ETF ampiamente diversificato (limite peso fino al 40%)</span>
                </label>
              </div>
            </div>

            {formError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
                {formError}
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
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 min-h-[40px]"
              >
                <Plus className="w-4 h-4" />
                <span>{saving ? 'Salvataggio...' : 'Salva nel catalogo'}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
