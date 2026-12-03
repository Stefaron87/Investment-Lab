import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  LogOut,
  Monitor,
  Moon,
  RotateCcw,
  ShieldCheck,
  Sun,
  Trash2,
} from 'lucide-react';
import { formatDateIt, formatDateTimeIt } from '../lib/portfolioEngine';
import { ThemeMode, useTheme } from '../lib/theme';
import {
  fetchMarketProvidersStatus,
  ProvidersStatusResponse,
} from '../services/marketRefreshService';
import {
  MarketConfig,
  MarketProviderPreference,
  PortfolioSettings,
} from '../types/portfolio';

interface SettingsViewProps {
  settings: PortfolioSettings;
  firstBuyDate: string | null;
  marketConfig: MarketConfig | null;
  userEmail: string;
  onSaveSettings: (
    updates: Omit<PortfolioSettings, 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onChangeProvider: (provider: MarketProviderPreference) => Promise<void>;
  onResetExperiment: (includeCatalogAndCache: boolean) => Promise<void>;
  onSignOut: () => Promise<void>;
}

const ROADMAP_MODULES = [
  { num: 1, title: 'Struttura base, login e portafoglio virtuale manuale', done: true },
  { num: 2, title: 'Catalogo prodotti Fineco, API serverless e aggiornamento prezzi', done: true },
  { num: 3, title: 'Storico ricostruito e grafico vs S&P 500 e benchmark EUR', done: true },
  { num: 4, title: 'Analisi tecnica e fondamentale', done: true },
  { num: 5, title: 'Modulo notizie con Gemini Search grounding e calendario eventi', done: true },
  { num: 6, title: 'Contesto macro, collegamento notizie-portafoglio e allarmi', done: true },
  { num: 7, title: 'Motore di strategia con regole di rischio e Applica / Ignora', done: true },
  { num: 8, title: 'Backtest storico con commissioni', done: true },
  { num: 9, title: 'Dati operatori (13F / insider), report periodici e report finale a 6 mesi', done: true },
  { num: 10, title: 'Dashboard personalizzabile con widget trascinabili', done: true },
];

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  firstBuyDate,
  marketConfig,
  userEmail,
  onSaveSettings,
  onChangeProvider,
  onResetExperiment,
  onSignOut,
}) => {
  const { mode: themeMode, setMode: setThemeMode } = useTheme();
  const [initialCapital, setInitialCapital] = useState(String(settings.initialCapital));
  const [startDate, setStartDate] = useState(settings.startDate);
  const [commissionStock, setCommissionStock] = useState(String(settings.commissionStock));
  const [commissionEtf, setCommissionEtf] = useState(String(settings.commissionEtf));
  const [commissionBond, setCommissionBond] = useState(String(settings.commissionBond));
  const [commissionFund, setCommissionFund] = useState(String(settings.commissionFund));
  const [maxSingleStockPct, setMaxSingleStockPct] = useState(String(settings.maxSingleStockPct));
  const [maxSectorPct, setMaxSectorPct] = useState(String(settings.maxSectorPct));
  const [minCashPct, setMinCashPct] = useState(String(settings.minCashPct));
  const [defaultStopLossPct, setDefaultStopLossPct] = useState(String(settings.defaultStopLossPct));
  const [minPositions, setMinPositions] = useState(String(settings.minPositions));
  const [maxBroadEtfPct, setMaxBroadEtfPct] = useState(String(settings.maxBroadEtfPct));

  const [providersStatus, setProvidersStatus] = useState<ProvidersStatusResponse | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedOk, setSavedOk] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [includeCatalogAndCache, setIncludeCatalogAndCache] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetSuccessMsg, setResetSuccessMsg] = useState<string | null>(null);
  const [resetErrorMsg, setResetErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setInitialCapital(String(settings.initialCapital));
    setStartDate(settings.startDate);
    setCommissionStock(String(settings.commissionStock));
    setCommissionEtf(String(settings.commissionEtf));
    setCommissionBond(String(settings.commissionBond));
    setCommissionFund(String(settings.commissionFund));
    setMaxSingleStockPct(String(settings.maxSingleStockPct));
    setMaxSectorPct(String(settings.maxSectorPct));
    setMinCashPct(String(settings.minCashPct));
    setDefaultStopLossPct(String(settings.defaultStopLossPct));
    setMinPositions(String(settings.minPositions));
    setMaxBroadEtfPct(String(settings.maxBroadEtfPct));
  }, [settings]);

  useEffect(() => {
    fetchMarketProvidersStatus()
      .then(setProvidersStatus)
      .catch(() => {
        // Ignore non-fatal status check failure
      });
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedOk(false);
    setErrorMsg(null);

    try {
      await onSaveSettings({
        initialCapital: parseFloat(initialCapital.replace(',', '.')) || 0,
        startDate,
        commissionStock: parseFloat(commissionStock.replace(',', '.')) || 0,
        commissionEtf: parseFloat(commissionEtf.replace(',', '.')) || 0,
        commissionBond: parseFloat(commissionBond.replace(',', '.')) || 0,
        commissionFund: parseFloat(commissionFund.replace(',', '.')) || 0,
        maxSingleStockPct: parseFloat(maxSingleStockPct.replace(',', '.')) || 10,
        maxSectorPct: parseFloat(maxSectorPct.replace(',', '.')) || 30,
        minCashPct: parseFloat(minCashPct.replace(',', '.')) || 10,
        defaultStopLossPct: parseFloat(defaultStopLossPct.replace(',', '.')) || 10,
        minPositions: parseInt(minPositions, 10) || 8,
        maxBroadEtfPct: parseFloat(maxBroadEtfPct.replace(',', '.')) || 40,
      });
      setSavedOk(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Errore nel salvataggio.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmReset = async () => {
    if (resetting) return;
    setResetting(true);
    setResetErrorMsg(null);
    setResetSuccessMsg(null);
    try {
      await onResetExperiment(includeCatalogAndCache);
      setConfirmResetOpen(false);
      setResetSuccessMsg(
        'Esperimento azzerato: operazioni, report, backtest e conteggio 6 mesi sono stati resettati. Tutto pronto per iniziare dal primo acquisto.'
      );
    } catch (err) {
      setResetErrorMsg(
        err instanceof Error ? err.message : 'Errore durante l’azzeramento dei dati.'
      );
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Aspetto dell'interfaccia (Chiaro / Scuro) */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Aspetto interfaccia
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Scegli tema chiaro, scuro oppure automatico in base al dispositivo
            </p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          {(
            [
              { id: 'light', label: 'Chiaro', icon: Sun },
              { id: 'dark', label: 'Scuro', icon: Moon },
              { id: 'system', label: 'Sistema', icon: Monitor },
            ] as { id: ThemeMode; label: string; icon: React.ComponentType<{ className?: string }> }[]
          ).map((opt) => {
            const Icon = opt.icon;
            const active = themeMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setThemeMode(opt.id)}
                className={`flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-medium rounded-lg border transition-colors min-h-[42px] ${
                  active
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Fonti Dati di Mercato (API Gratuite) */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Fonti dati di mercato (API gratuite server-side)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Aggiornamento esclusivamente manuale (pulsante &ldquo;Aggiorna&rdquo; in alto o nelle
              singole schede) per evitare consumi automatici di token e quota all’apertura
            </p>
          </div>
          {marketConfig?.lastRefreshIso && (
            <span className="text-xs text-slate-500 font-mono">
              Ultimo agg.: {formatDateTimeIt(marketConfig.lastRefreshIso)}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start min-w-0">
          <div className="min-w-0 w-full">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Provider preferito
            </label>
            <select
              value={marketConfig?.preferredProvider || 'AUTO'}
              onChange={(e) =>
                onChangeProvider(e.target.value as MarketProviderPreference)
              }
              className="w-full min-w-0 max-w-full box-border h-[44px] px-3 text-sm bg-white border border-slate-300 rounded-lg truncate focus:outline-none focus:ring-2 focus:ring-teal-600"
            >
              <option value="AUTO">Automatico (Yahoo Finance + fallback configurati)</option>
              <option value="YAHOO">Yahoo Finance (gratuito, senza chiave)</option>
              <option value="TWELVEDATA">Twelve Data (richiede TWELVE_DATA_API_KEY)</option>
              <option value="ALPHAVANTAGE">Alpha Vantage (richiede ALPHA_VANTAGE_API_KEY)</option>
            </select>
          </div>

          <div className="text-xs text-slate-600 space-y-1.5 bg-slate-50 border border-slate-200 rounded-lg p-3 min-w-0 w-full">
            <p className="font-medium text-slate-800">Stato chiavi sul server / Vercel:</p>
            {providersStatus ? (
              <ul className="space-y-1">
                {(['YAHOO', 'TWELVEDATA', 'ALPHAVANTAGE', 'GEMINI'] as const).map((k) => {
                  const info = providersStatus.providers[k];
                  if (!info) return null;
                  return (
                    <li key={k} className="flex items-center justify-between gap-2">
                      <span className="truncate">{info.label}</span>
                      <span
                        className={`font-medium shrink-0 ${
                          info.configured ? 'text-emerald-700' : 'text-slate-400'
                        }`}
                      >
                        {info.configured ? 'Attivo' : 'Non impostata'}
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-slate-400">Verifica configurazione server in corso...</p>
            )}
          </div>
        </div>
      </section>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Capitale e data di partenza */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Capitale virtuale e data di inizio
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Base di calcolo per il test semestrale e il confronto con il benchmark
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 min-w-0">
            <div className="min-w-0 w-full">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Capitale iniziale (EUR)
              </label>
              <input
                type="number"
                step="any"
                min="0"
                required
                value={initialCapital}
                onChange={(e) => setInitialCapital(e.target.value)}
                className="w-full min-w-0 max-w-full box-border h-[44px] px-3 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <div className="min-w-0 w-full">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Data di partenza registrata
              </label>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="block w-full min-w-0 max-w-full box-border appearance-none h-[44px] px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
              <p className="text-[11px] text-slate-500 mt-1.5">
                {firstBuyDate
                  ? `Primo acquisto registrato il ${formatDateIt(firstBuyDate)}: il conteggio dei 6 mesi (180 giorni) decorre da questa data.`
                  : 'Nessun acquisto registrato: il conteggio dei 6 mesi (180 giorni) partirà automaticamente dalla data del primo acquisto.'}
              </p>
            </div>
          </div>
        </section>

        {/* Commissioni simulate per tipo prodotto */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Commissioni di negoziazione simulate (EUR per ordine)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Precompilate automaticamente all'inserimento di una nuova operazione
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 min-w-0">
            <div className="min-w-0 w-full">
              <label className="block text-xs font-medium text-slate-700 mb-1">Azioni</label>
              <input
                type="number"
                step="any"
                min="0"
                value={commissionStock}
                onChange={(e) => setCommissionStock(e.target.value)}
                className="w-full min-w-0 max-w-full box-border h-[44px] px-3 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <div className="min-w-0 w-full">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                ETF / ETC / ETN
              </label>
              <input
                type="number"
                step="any"
                min="0"
                value={commissionEtf}
                onChange={(e) => setCommissionEtf(e.target.value)}
                className="w-full min-w-0 max-w-full box-border h-[44px] px-3 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <div className="min-w-0 w-full">
              <label className="block text-xs font-medium text-slate-700 mb-1">Obbligazioni</label>
              <input
                type="number"
                step="any"
                min="0"
                value={commissionBond}
                onChange={(e) => setCommissionBond(e.target.value)}
                className="w-full min-w-0 max-w-full box-border h-[44px] px-3 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <div className="min-w-0 w-full">
              <label className="block text-xs font-medium text-slate-700 mb-1">Fondi / SICAV</label>
              <input
                type="number"
                step="any"
                min="0"
                value={commissionFund}
                onChange={(e) => setCommissionFund(e.target.value)}
                className="w-full min-w-0 max-w-full box-border h-[44px] px-3 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
          </div>
        </section>

        {/* Regole di rischio */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Regole di gestione del rischio
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Applicate come avvisi durante le operazioni manuali e come vincoli nel motore di strategia
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 min-w-0">
            <div className="min-w-0 w-full">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Max singola azione (%)
              </label>
              <input
                type="number"
                step="any"
                min="1"
                max="100"
                value={maxSingleStockPct}
                onChange={(e) => setMaxSingleStockPct(e.target.value)}
                className="w-full min-w-0 max-w-full box-border h-[44px] px-3 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <div className="min-w-0 w-full">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Max ETF diversificato (%)
              </label>
              <input
                type="number"
                step="any"
                min="1"
                max="100"
                value={maxBroadEtfPct}
                onChange={(e) => setMaxBroadEtfPct(e.target.value)}
                className="w-full min-w-0 max-w-full box-border h-[44px] px-3 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <div className="min-w-0 w-full">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Max singolo settore (%)
              </label>
              <input
                type="number"
                step="any"
                min="1"
                max="100"
                value={maxSectorPct}
                onChange={(e) => setMaxSectorPct(e.target.value)}
                className="w-full min-w-0 max-w-full box-border h-[44px] px-3 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <div className="min-w-0 w-full">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Liquidità minima (%)
              </label>
              <input
                type="number"
                step="any"
                min="0"
                max="100"
                value={minCashPct}
                onChange={(e) => setMinCashPct(e.target.value)}
                className="w-full min-w-0 max-w-full box-border h-[44px] px-3 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <div className="min-w-0 w-full">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Stop loss di default (%)
              </label>
              <input
                type="number"
                step="any"
                min="1"
                max="100"
                value={defaultStopLossPct}
                onChange={(e) => setDefaultStopLossPct(e.target.value)}
                className="w-full min-w-0 max-w-full box-border h-[44px] px-3 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <div className="min-w-0 w-full">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Numero minimo posizioni
              </label>
              <input
                type="number"
                step="1"
                min="1"
                max="100"
                value={minPositions}
                onChange={(e) => setMinPositions(e.target.value)}
                className="w-full min-w-0 max-w-full box-border h-[44px] px-3 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
          </div>
        </section>

        {errorMsg && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
            {errorMsg}
          </div>
        )}

        <div className="flex items-center justify-between gap-4">
          <div>
            {savedOk && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                <Check className="w-4 h-4" />
                <span>Impostazioni salvate su Firestore</span>
              </span>
            )}
          </div>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors min-h-[44px]"
          >
            {saving ? 'Salvataggio...' : 'Salva impostazioni'}
          </button>
        </div>
      </form>

      {/* Azzera tutto e ricomincia l'esperimento */}
      <section className="bg-white border border-red-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-red-700">
              <RotateCcw className="w-4 h-4 shrink-0" />
              <h2 className="text-sm font-semibold text-slate-900">
                Azzera e ricomincia l’esperimento
              </h2>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Cancella tutte le operazioni registrate, prezzi manuali, report periodici, backtest
              salvati, allarmi e storico decisioni strategia. Ripristina il capitale iniziale a
              100.000 € e azzera il conteggio dei 6 mesi (che ripartirà dal prossimo primo acquisto).
            </p>
          </div>
          {!confirmResetOpen && (
            <button
              type="button"
              onClick={() => {
                setConfirmResetOpen(true);
                setResetSuccessMsg(null);
                setResetErrorMsg(null);
              }}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Cancella tutto e ricomincia</span>
            </button>
          )}
        </div>

        {resetSuccessMsg && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800 flex items-start gap-2">
            <Check className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{resetSuccessMsg}</span>
          </div>
        )}

        {confirmResetOpen && (
          <div className="p-4 bg-red-50 border border-red-200 rounded-lg space-y-3">
            <div className="flex items-start gap-2 text-xs text-red-900">
              <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold">Confermi l’azzeramento completo dell’esperimento?</p>
                <p className="text-red-800">
                  L’operazione elimina definitivamente tutto lo storico operazioni, report e
                  simulazioni salvate su Firebase e non può essere annullata.
                </p>
              </div>
            </div>

            <label className="flex items-start gap-2 text-xs text-slate-800 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={includeCatalogAndCache}
                onChange={(e) => setIncludeCatalogAndCache(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-red-600 focus:ring-red-500"
              />
              <span>
                Ripristina anche il catalogo prodotti predefinito e svuota la cache locale di
                prezzi, storici, fondamentali, macro e notizie
              </span>
            </label>

            {resetErrorMsg && (
              <div className="p-2.5 bg-white border border-red-300 rounded text-xs text-red-800">
                {resetErrorMsg}
              </div>
            )}

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={resetting}
                onClick={() => {
                  setConfirmResetOpen(false);
                  setResetErrorMsg(null);
                }}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 min-h-[40px]"
              >
                Annulla
              </button>
              <button
                type="button"
                disabled={resetting}
                onClick={handleConfirmReset}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-60 min-h-[40px]"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>
                  {resetting ? 'Cancellazione in corso...' : 'Sì, cancella tutto e ricomincia'}
                </span>
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Account e Sicurezza */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-teal-700 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Account connesso</h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Autenticazione Google attiva su <span className="font-mono">{userEmail}</span> · Accesso
              esclusivo protetto da regole Firestore.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Disconnetti</span>
        </button>
      </section>

      {/* Stato avanzamento moduli */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Avanzamento sviluppo Investment Lab
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Sviluppo incrementale un modulo alla volta per verifica diretta
          </p>
        </div>
        <ol className="divide-y divide-slate-100 text-xs">
          {ROADMAP_MODULES.map((m) => (
            <li key={m.num} className="py-2 flex items-center justify-between gap-3">
              <span className={m.done ? 'text-slate-900 font-medium' : 'text-slate-500'}>
                {String(m.num).padStart(2, '0')}. {m.title}
              </span>
              <span
                className={`shrink-0 font-medium ${
                  m.done ? 'text-emerald-700' : 'text-slate-400'
                }`}
              >
                {m.done ? 'Attivo' : 'Prossimo'}
              </span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
};

