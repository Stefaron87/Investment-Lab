import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BookmarkPlus,
  Bot,
  DownloadCloud,
  FlaskConical,
  History,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  buildPresetCoreAllocations,
  runHistoricalBacktest,
} from '../lib/backtestEngine';
import {
  formatDateIt,
  formatDateTimeIt,
  formatEur,
  formatNumber,
  formatPct,
  normalizeSymbolKey,
} from '../lib/portfolioEngine';
import { isLeveragedOrDerivativeProduct } from '../lib/strategyEngine';
import { deleteSavedBacktestRun, saveBacktestRun } from '../services/firestoreBacktest';
import { syncHistoryForBacktestSymbols } from '../services/marketRefreshService';
import {
  ASSET_TYPE_SHORT,
  BACKTEST_MODE_LABELS,
  BACKTEST_REBALANCE_LABELS,
  BacktestAllocationItem,
  BacktestConfig,
  BacktestHorizon,
  BacktestRebalanceFrequency,
  BacktestStrategyMode,
  CatalogProduct,
  MarketConfig,
  MarketHistorySeries,
  MarketQuote,
  PortfolioSettings,
  PortfolioSummary,
  SavedBacktestRecord,
} from '../types/portfolio';

interface BacktestViewProps {
  userId: string;
  settings: PortfolioSettings;
  summary: PortfolioSummary;
  catalog: CatalogProduct[];
  marketHistory: MarketHistorySeries[];
  marketQuotes: MarketQuote[];
  marketConfig: MarketConfig | null;
  savedBacktests: SavedBacktestRecord[];
  onAskAssistant?: (prompt?: string) => void;
}

type ChartMode = 'BASE100' | 'VALUE_EUR' | 'DRAWDOWN';

export const BacktestView: React.FC<BacktestViewProps> = ({
  userId,
  settings,
  summary,
  catalog,
  marketHistory,
  marketQuotes,
  marketConfig,
  savedBacktests,
  onAskAssistant,
}) => {
  const eligibleCatalog = useMemo(
    () =>
      catalog.filter(
        (c) =>
          c.active &&
          c.assetType !== 'INDICE' &&
          !isLeveragedOrDerivativeProduct(c)
      ),
    [catalog]
  );

  const initialAllocations = useMemo<BacktestAllocationItem[]>(() => {
    if (summary.openPositions.length > 0 && summary.investedValueEur > 0) {
      return summary.openPositions.map((p) => ({
        ticker: normalizeSymbolKey(p.ticker),
        weightPct: Number(Math.max(1, p.weightPct).toFixed(1)),
      }));
    }
    return buildPresetCoreAllocations(catalog);
  }, [summary.openPositions, summary.investedValueEur, catalog]);

  const [strategyMode, setStrategyMode] =
    useState<BacktestStrategyMode>('CUSTOM_ALLOCATION');
  const [horizon, setHorizon] = useState<BacktestHorizon>('6M');
  const [rebalanceFrequency, setRebalanceFrequency] =
    useState<BacktestRebalanceFrequency>('MONTHLY');
  const [initialCapital, setInitialCapital] = useState<string>(
    String(settings.initialCapital)
  );
  const [minCashPct, setMinCashPct] = useState<string>(String(settings.minCashPct));
  const [stopLossPct, setStopLossPct] = useState<string>(
    String(settings.defaultStopLossPct)
  );
  const [eurBenchmarkTicker, setEurBenchmarkTicker] = useState<
    'CSSPX.MI' | 'SWDA.MI'
  >('CSSPX.MI');
  const [allocations, setAllocations] =
    useState<BacktestAllocationItem[]>(initialAllocations);
  const [initializedFromPortfolio, setInitializedFromPortfolio] = useState(false);

  const [addTicker, setAddTicker] = useState('');
  const [chartMode, setChartMode] = useState<ChartMode>('BASE100');
  const [showGrossCurve, setShowGrossCurve] = useState(true);
  const [tradeFilter, setTradeFilter] = useState<'ALL' | 'BUY' | 'SELL'>('ALL');
  const [syncingHistory, setSyncingHistory] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [saveName, setSaveName] = useState('');
  const [savingRun, setSavingRun] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!initializedFromPortfolio && initialAllocations.length > 0) {
      setAllocations(initialAllocations);
      setInitializedFromPortfolio(true);
    }
  }, [initializedFromPortfolio, initialAllocations]);

  const historyMap = useMemo(() => {
    const map = new Map<string, MarketHistorySeries>();
    for (const h of marketHistory) {
      map.set(normalizeSymbolKey(h.symbolKey), h);
    }
    return map;
  }, [marketHistory]);

  const catalogByTicker = useMemo(() => {
    const map = new Map<string, CatalogProduct>();
    for (const c of catalog) {
      map.set(normalizeSymbolKey(c.ticker), c);
    }
    return map;
  }, [catalog]);

  const config: BacktestConfig = useMemo(
    () => ({
      name: saveName.trim() || BACKTEST_MODE_LABELS[strategyMode],
      strategyMode,
      horizon,
      rebalanceFrequency,
      initialCapital: Math.max(
        100,
        parseFloat(initialCapital.replace(',', '.')) || settings.initialCapital
      ),
      minCashPct: Math.min(
        95,
        Math.max(0, parseFloat(minCashPct.replace(',', '.')) || 0)
      ),
      stopLossPct: Math.min(
        95,
        Math.max(0, parseFloat(stopLossPct.replace(',', '.')) || 0)
      ),
      eurBenchmarkTicker,
      allocations,
    }),
    [
      saveName,
      strategyMode,
      horizon,
      rebalanceFrequency,
      initialCapital,
      minCashPct,
      stopLossPct,
      eurBenchmarkTicker,
      allocations,
      settings.initialCapital,
    ]
  );

  const result = useMemo(
    () =>
      runHistoricalBacktest({
        config,
        settings,
        catalog,
        marketHistory,
        marketQuotes,
      }),
    [config, settings, catalog, marketHistory, marketQuotes]
  );

  const symbolsNeedingHistory = useMemo(() => {
    const needed = new Set<string>(['^GSPC', eurBenchmarkTicker]);
    for (const a of allocations) {
      needed.add(normalizeSymbolKey(a.ticker));
    }
    const missingOrShort: string[] = [];
    for (const sym of needed) {
      const h = historyMap.get(sym);
      if (!h || h.bars.length < 180) {
        missingOrShort.push(sym);
      }
    }
    return missingOrShort;
  }, [allocations, eurBenchmarkTicker, historyMap]);

  const totalAssignedWeight = useMemo(
    () => allocations.reduce((s, a) => s + (Number(a.weightPct) || 0), 0),
    [allocations]
  );

  const filteredTrades = useMemo(() => {
    const list = [...result.trades].reverse();
    if (tradeFilter === 'ALL') return list;
    return list.filter((t) => t.type === tradeFilter);
  }, [result.trades, tradeFilter]);

  const handleLoadPortfolioWeights = () => {
    if (summary.openPositions.length === 0) return;
    setAllocations(
      summary.openPositions.map((p) => ({
        ticker: normalizeSymbolKey(p.ticker),
        weightPct: Number(Math.max(1, p.weightPct).toFixed(1)),
      }))
    );
    setStrategyMode('CUSTOM_ALLOCATION');
  };

  const handleLoadCorePreset = () => {
    setAllocations(buildPresetCoreAllocations(catalog));
    setStrategyMode('DEFENSIVE_CORE');
    setRebalanceFrequency('QUARTERLY');
  };

  const handleEqualizeWeights = () => {
    if (allocations.length === 0) return;
    const investable = Math.max(10, 100 - config.minCashPct);
    const each = Number((investable / allocations.length).toFixed(1));
    setAllocations(allocations.map((a) => ({ ...a, weightPct: each })));
  };

  const handleWeightChange = (ticker: string, rawVal: string) => {
    const num = Math.max(0, Math.min(100, parseFloat(rawVal.replace(',', '.')) || 0));
    setAllocations((prev) =>
      prev.map((item) =>
        item.ticker === ticker ? { ...item, weightPct: num } : item
      )
    );
  };

  const handleRemoveAllocation = (ticker: string) => {
    setAllocations((prev) => prev.filter((item) => item.ticker !== ticker));
  };

  const handleAddAllocation = () => {
    const clean = normalizeSymbolKey(addTicker);
    if (!clean || allocations.some((a) => a.ticker === clean)) return;
    setAllocations((prev) => [...prev, { ticker: clean, weightPct: 15 }]);
    setAddTicker('');
  };

  const handleSyncMissingHistory = async () => {
    setSyncingHistory(true);
    setSyncNotice(null);
    try {
      const syms = allocations.map((a) => a.ticker);
      const res = await syncHistoryForBacktestSymbols({
        userId,
        symbols: syms,
        catalog,
        existingHistory: marketHistory,
        preferredProvider: marketConfig?.preferredProvider || 'AUTO',
      });
      if (res.warnings.length > 0) {
        setSyncNotice(
          `Storici aggiornati (${res.fetchedSymbols.length}). Avvisi: ${res.warnings.slice(0, 2).join(' · ')}`
        );
      } else if (res.fetchedSymbols.length > 0) {
        setSyncNotice(
          `Scaricate serie storiche reali per: ${res.fetchedSymbols.join(', ')}.`
        );
      } else {
        setSyncNotice('Tutte le serie storiche selezionate sono già aggiornate in cache.');
      }
    } catch (err) {
      setSyncNotice(
        err instanceof Error ? err.message : 'Errore nel recupero storici.'
      );
    } finally {
      setSyncingHistory(false);
    }
  };

  const handleSaveSimulation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!result.canRun) return;
    setSavingRun(true);
    setSaveFeedback(null);
    try {
      const label =
        saveName.trim() ||
        `${BACKTEST_MODE_LABELS[strategyMode]} (${horizon})`;
      await saveBacktestRun({
        userId,
        name: label,
        config,
        result,
      });
      setSaveName('');
      setSaveFeedback('Simulazione salvata su Firestore.');
    } catch (err) {
      setSaveFeedback(
        err instanceof Error ? err.message : 'Errore nel salvataggio backtest.'
      );
    } finally {
      setSavingRun(false);
    }
  };

  const availableToAdd = eligibleCatalog.filter(
    (c) => !allocations.some((a) => a.ticker === normalizeSymbolKey(c.ticker))
  );

  return (
    <div className="space-y-6">
      {/* Pannello Configurazione Backtest */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <FlaskConical className="w-4 h-4 text-teal-700 shrink-0" />
              <h2 className="text-base font-semibold text-slate-900">
                Backtest storico con commissioni reali
              </h2>
            </div>
            <p className="text-xs text-slate-600 mt-1">
              Simulazione sui prezzi storici giornalieri reali in EUR, con applicazione delle
              commissioni configurate (Azioni{' '}
              <span className="font-mono">{formatEur(settings.commissionStock)}</span>, ETF/ETC{' '}
              <span className="font-mono">{formatEur(settings.commissionEtf)}</span>, Obbligazioni{' '}
              <span className="font-mono">{formatEur(settings.commissionBond)}</span>).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onAskAssistant && (
              <button
                type="button"
                onClick={() =>
                  onAskAssistant(
                    `Spiegami come funziona il modello di backtest "${BACKTEST_MODE_LABELS[strategyMode]}" (orizzonte ${horizon}), come vengono applicati cambio EUR, commissioni reali e controllo causale SMA senza look-ahead bias.`
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-teal-800 bg-teal-50/70 border border-teal-200 rounded-lg hover:bg-teal-50 transition-colors whitespace-nowrap min-h-[38px]"
              >
                <Bot className="w-3.5 h-3.5 text-teal-700" />
                <span>Spiega logica</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleSyncMissingHistory}
              disabled={syncingHistory}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-60 transition-colors whitespace-nowrap min-h-[38px]"
            >
              <DownloadCloud className="w-3.5 h-3.5" />
              <span>
                {syncingHistory
                  ? 'Scarico storici...'
                  : symbolsNeedingHistory.length > 0
                    ? `Carica storici mancanti (${symbolsNeedingHistory.length})`
                    : 'Aggiorna storici paniere'}
              </span>
            </button>
          </div>
        </div>

        {syncNotice && (
          <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 text-xs text-slate-700">
            {syncNotice}
          </div>
        )}

        {/* Griglia parametri principali */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Modello di strategia
            </label>
            <select
              value={strategyMode}
              onChange={(e) => {
                const next = e.target.value as BacktestStrategyMode;
                setStrategyMode(next);
                if (next === 'DEFENSIVE_CORE') {
                  setAllocations(buildPresetCoreAllocations(catalog));
                }
              }}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
            >
              {(Object.keys(BACKTEST_MODE_LABELS) as BacktestStrategyMode[]).map(
                (k) => (
                  <option key={k} value={k}>
                    {BACKTEST_MODE_LABELS[k]}
                  </option>
                )
              )}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Orizzonte temporale
            </label>
            <div className="grid grid-cols-4 p-1 bg-slate-100 rounded-lg">
              {(['3M', '6M', '1Y', 'MAX'] as BacktestHorizon[]).map((h) => (
                <button
                  key={h}
                  type="button"
                  onClick={() => setHorizon(h)}
                  className={`py-1.5 text-xs font-medium rounded-md transition-colors ${
                    horizon === h
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {h}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Ribilanciamento / Controllo segnali
            </label>
            <select
              value={rebalanceFrequency}
              onChange={(e) =>
                setRebalanceFrequency(e.target.value as BacktestRebalanceFrequency)
              }
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
            >
              {(
                Object.keys(BACKTEST_REBALANCE_LABELS) as BacktestRebalanceFrequency[]
              ).map((k) => (
                <option key={k} value={k}>
                  {BACKTEST_REBALANCE_LABELS[k]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Capitale iniziale simulato (EUR)
            </label>
            <input
              type="number"
              min="100"
              step="100"
              value={initialCapital}
              onChange={(e) => setInitialCapital(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Cassa min. (%)
              </label>
              <input
                type="number"
                min="0"
                max="95"
                step="1"
                value={minCashPct}
                onChange={(e) => setMinCashPct(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Stop Loss (%)
              </label>
              <input
                type="number"
                min="0"
                max="90"
                step="1"
                value={stopLossPct}
                onChange={(e) => setStopLossPct(e.target.value)}
                title="0 = disattivato"
                className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Benchmark europeo di confronto
            </label>
            <select
              value={eurBenchmarkTicker}
              onChange={(e) =>
                setEurBenchmarkTicker(e.target.value as 'CSSPX.MI' | 'SWDA.MI')
              }
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
            >
              <option value="CSSPX.MI">CSSPX.MI (S&amp;P 500 UCITS EUR)</option>
              <option value="SWDA.MI">SWDA.MI (MSCI World UCITS EUR)</option>
            </select>
          </div>
        </div>

        {/* Editor Paniere Titoli */}
        <div className="pt-3 border-t border-slate-100 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold text-slate-900">
                Paniere strumenti e pesi target (somma attuale:{' '}
                <span className="font-mono">{formatNumber(totalAssignedWeight, 1)}%</span>
                )
              </h3>
              <p className="text-[11px] text-slate-500">
                La quota residua rispetto al 100% (almeno {config.minCashPct}%) rimane in
                liquidità EUR.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              {summary.openPositions.length > 0 && (
                <button
                  type="button"
                  onClick={handleLoadPortfolioWeights}
                  className="px-2.5 py-1.5 font-medium text-slate-700 bg-slate-100 rounded-md hover:bg-slate-200 transition-colors"
                >
                  Usa portafoglio attuale
                </button>
              )}
              <button
                type="button"
                onClick={handleLoadCorePreset}
                className="px-2.5 py-1.5 font-medium text-slate-700 bg-slate-100 rounded-md hover:bg-slate-200 transition-colors"
              >
                Preset Core Fineco
              </button>
              <button
                type="button"
                onClick={handleEqualizeWeights}
                className="px-2.5 py-1.5 font-medium text-slate-700 bg-slate-100 rounded-md hover:bg-slate-200 transition-colors"
              >
                Equipesa
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {allocations.map((item) => {
              const prod = catalogByTicker.get(item.ticker);
              const hist = historyMap.get(item.ticker);
              const barsCount = hist?.bars.length || 0;
              return (
                <div
                  key={item.ticker}
                  className="border border-slate-200 rounded-lg px-3 py-2 flex items-center justify-between gap-2 bg-slate-50/50"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-xs">
                      <span className="font-mono font-semibold text-slate-900">
                        {item.ticker}
                      </span>
                      {prod && (
                        <span className="text-[11px] text-slate-500">
                          {ASSET_TYPE_SHORT[prod.assetType]}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 truncate">
                      {prod?.name || item.ticker}
                    </p>
                    <p
                      className={`text-[10px] font-mono ${
                        barsCount >= 20 ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {barsCount >= 20
                        ? `${barsCount} sedute in cache`
                        : 'Storico da scaricare'}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="1"
                      aria-label={`Peso percentuale ${item.ticker}`}
                      value={item.weightPct}
                      onChange={(e) =>
                        handleWeightChange(item.ticker, e.target.value)
                      }
                      className="w-16 px-2 py-1 text-xs font-mono tabular-nums text-right border border-slate-300 rounded bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                    <span className="text-xs text-slate-500">%</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveAllocation(item.ticker)}
                      aria-label={`Rimuovi ${item.ticker}`}
                      className="p-1 text-slate-400 hover:text-red-700"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {availableToAdd.length > 0 && (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
              <select
                value={addTicker}
                onChange={(e) => setAddTicker(e.target.value)}
                aria-label="Aggiungi strumento dal catalogo al backtest"
                className="flex-1 max-w-md px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="">Aggiungi prodotto dal catalogo...</option>
                {availableToAdd.map((c) => (
                  <option key={c.id} value={c.ticker}>
                    {c.ticker} — {c.name} ({ASSET_TYPE_SHORT[c.assetType]})
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!addTicker}
                onClick={handleAddAllocation}
                className="inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Aggiungi al paniere</span>
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Stato errore o avvisi storici */}
      {!result.canRun ? (
        <section className="bg-white border border-amber-300 rounded-xl p-6 text-center space-y-3">
          <AlertTriangle className="w-6 h-6 text-amber-600 mx-auto" />
          <p className="text-sm font-semibold text-slate-900">
            Impossibile calcolare il backtest con i dati attualmente in cache
          </p>
          <p className="text-xs text-slate-600 max-w-xl mx-auto">
            {result.errorMessage}
          </p>
          {result.missingHistoryTickers.length > 0 && (
            <button
              type="button"
              onClick={handleSyncMissingHistory}
              disabled={syncingHistory}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 min-h-[40px]"
            >
              <DownloadCloud className="w-3.5 h-3.5" />
              <span>
                {syncingHistory
                  ? 'Scarico in corso...'
                  : 'Carica subito storici mancanti'}
              </span>
            </button>
          )}
        </section>
      ) : (
        <>
          {result.warnings.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-xs text-amber-900 space-y-1">
              {result.warnings.map((w, i) => (
                <div key={i} className="flex items-start gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}

          {/* KPI Confronto Backtest */}
          <section
            aria-label="Metriche backtest storico"
            className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
          >
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
              <p className="text-xs font-medium text-slate-500">
                Rendimento Netto (dopo comm.)
              </p>
              <div className="flex items-baseline gap-2">
                <p
                  className={`text-2xl font-semibold font-mono tabular-nums ${
                    result.totalReturnPct >= 0
                      ? 'text-emerald-700'
                      : 'text-red-700'
                  }`}
                >
                  {formatPct(result.totalReturnPct)}
                </p>
                <span className="text-xs font-mono tabular-nums text-slate-600">
                  {formatEur(result.finalValueEur)}
                </span>
              </div>
              <p className="text-xs text-slate-500 font-mono tabular-nums">
                Lordo: {formatPct(result.grossReturnPct)} · Impatto comm.: -
                {formatEur(result.commissionDragEur)} (-
                {formatNumber(result.commissionDragPct, 2)}%)
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
              <p className="text-xs font-medium text-slate-500">
                Confronto S&amp;P 500 &amp; Alpha
              </p>
              <div className="flex items-baseline gap-2">
                <p
                  className={`text-2xl font-semibold font-mono tabular-nums ${
                    (result.alphaVsSp500Pct ?? 0) >= 0
                      ? 'text-teal-700'
                      : 'text-red-700'
                  }`}
                >
                  {result.alphaVsSp500Pct !== null
                    ? formatPct(result.alphaVsSp500Pct)
                    : '—'}
                </p>
                <span className="text-xs text-slate-500">vs S&amp;P 500</span>
              </div>
              <p className="text-xs text-slate-500 font-mono tabular-nums">
                S&amp;P 500:{' '}
                {result.sp500ReturnPct !== null
                  ? formatPct(result.sp500ReturnPct)
                  : 'N/D'}{' '}
                · {eurBenchmarkTicker}:{' '}
                {result.eurBenchReturnPct !== null
                  ? formatPct(result.eurBenchReturnPct)
                  : 'N/D'}
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
              <p className="text-xs font-medium text-slate-500">
                Max Drawdown &amp; Volatilità
              </p>
              <div className="flex items-baseline gap-2">
                <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900">
                  {formatPct(result.maxDrawdownPct)}
                </p>
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  Vol. {formatNumber(result.volatilityPct, 1)}%
                </span>
              </div>
              <p className="text-xs text-slate-500 font-mono tabular-nums">
                S&amp;P 500 Max DD:{' '}
                {result.sp500MaxDrawdownPct !== null
                  ? formatPct(result.sp500MaxDrawdownPct)
                  : 'N/D'}{' '}
                · Vol:{' '}
                {result.sp500VolatilityPct !== null
                  ? `${formatNumber(result.sp500VolatilityPct, 1)}%`
                  : 'N/D'}
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
              <p className="text-xs font-medium text-slate-500">
                Sharpe &amp; Costi Simulati
              </p>
              <div className="flex items-baseline gap-2">
                <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900">
                  {result.sharpeRatio !== null
                    ? formatNumber(result.sharpeRatio, 2)
                    : '—'}
                </p>
                <span className="text-xs text-slate-500 font-mono tabular-nums">
                  ({result.tradesCount} op.)
                </span>
              </div>
              <p className="text-xs text-slate-500 font-mono tabular-nums">
                Commissioni totali: {formatEur(result.totalCommissionsEur)} · Sedute +:{' '}
                {formatNumber(result.winDaysPct, 1)}%
              </p>
            </div>
          </section>

          {/* Grafico Backtest */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Curva di rendimento simulata ({formatDateIt(result.startDate)} &rarr;{' '}
                  {formatDateIt(result.endDate)}, {result.tradingDays} sedute)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Confronto tra portafoglio netto commissioni, curva lorda e benchmark di
                  mercato
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {chartMode === 'BASE100' && (
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showGrossCurve}
                      onChange={(e) => setShowGrossCurve(e.target.checked)}
                      className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                    />
                    <span>Mostra curva zero-commissioni</span>
                  </label>
                )}

                <div className="inline-flex p-1 bg-slate-100 rounded-lg">
                  {(
                    [
                      { id: 'BASE100', label: 'Base 100 vs S&P 500' },
                      { id: 'VALUE_EUR', label: 'Capitale EUR' },
                      { id: 'DRAWDOWN', label: 'Drawdown %' },
                    ] as { id: ChartMode; label: string }[]
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setChartMode(m.id)}
                      className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        chartMode === m.id
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="h-72 sm:h-80 w-full">
              <ResponsiveContainer width="100%" height="100%">
                {chartMode === 'BASE100' ? (
                  <LineChart
                    data={result.points}
                    margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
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
                      width={48}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        borderColor: '#CBD5E1',
                        borderRadius: '0.5rem',
                        fontSize: '12px',
                      }}
                      formatter={(val: unknown, name: unknown) => [
                        typeof val === 'number' ? formatNumber(val, 2) : String(val ?? ''),
                        String(name ?? ''),
                      ]}
                      labelFormatter={(lbl, payload) => {
                        const row = payload?.[0]?.payload as
                          | { date?: string }
                          | undefined;
                        return row?.date ? formatDateIt(row.date) : String(lbl);
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <ReferenceLine y={100} stroke="#94A3B8" strokeDasharray="3 3" />
                    <Line
                      type="monotone"
                      dataKey="netBase100"
                      name="Strategia Netta"
                      stroke="#0F766E"
                      strokeWidth={2.2}
                      dot={false}
                    />
                    {showGrossCurve && (
                      <Line
                        type="monotone"
                        dataKey="grossBase100"
                        name="Strategia Lorda (0 comm.)"
                        stroke="#14B8A6"
                        strokeWidth={1.5}
                        strokeDasharray="4 4"
                        dot={false}
                      />
                    )}
                    <Line
                      type="monotone"
                      dataKey="sp500Base100"
                      name="S&P 500 (^GSPC)"
                      stroke="#1D4ED8"
                      strokeWidth={1.8}
                      dot={false}
                      connectNulls
                    />
                    <Line
                      type="monotone"
                      dataKey="eurBenchBase100"
                      name={`${eurBenchmarkTicker}`}
                      stroke="#B45309"
                      strokeWidth={1.5}
                      dot={false}
                      connectNulls
                    />
                  </LineChart>
                ) : chartMode === 'VALUE_EUR' ? (
                  <AreaChart
                    data={result.points}
                    margin={{ top: 8, right: 12, left: 4, bottom: 0 }}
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
                      width={60}
                      tickFormatter={(v) => `${Math.round(Number(v) / 1000)}k`}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        borderColor: '#CBD5E1',
                        borderRadius: '0.5rem',
                        fontSize: '12px',
                      }}
                      formatter={(val: unknown, name: unknown) => [
                        typeof val === 'number' ? formatEur(val) : String(val ?? ''),
                        String(name ?? ''),
                      ]}
                      labelFormatter={(lbl, payload) => {
                        const row = payload?.[0]?.payload as
                          | { date?: string }
                          | undefined;
                        return row?.date ? formatDateIt(row.date) : String(lbl);
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <ReferenceLine
                      y={config.initialCapital}
                      stroke="#94A3B8"
                      strokeDasharray="3 3"
                    />
                    <Area
                      type="monotone"
                      dataKey="netValueEur"
                      name="Valore Netto EUR"
                      stroke="#0F766E"
                      fill="#CCFBF1"
                      strokeWidth={2}
                    />
                    <Area
                      type="monotone"
                      dataKey="cashEur"
                      name="Liquidità EUR"
                      stroke="#64748B"
                      fill="#E2E8F0"
                      strokeWidth={1.2}
                    />
                  </AreaChart>
                ) : (
                  <AreaChart
                    data={result.points}
                    margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis
                      dataKey="dateLabel"
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      minTickGap={24}
                    />
                    <YAxis
                      domain={['auto', 0]}
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      width={48}
                      tickFormatter={(v) => `${v}%`}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        borderColor: '#CBD5E1',
                        borderRadius: '0.5rem',
                        fontSize: '12px',
                      }}
                      formatter={(val: unknown, name: unknown) => [
                        typeof val === 'number' ? formatPct(val) : String(val ?? ''),
                        String(name ?? ''),
                      ]}
                      labelFormatter={(lbl, payload) => {
                        const row = payload?.[0]?.payload as
                          | { date?: string }
                          | undefined;
                        return row?.date ? formatDateIt(row.date) : String(lbl);
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Area
                      type="monotone"
                      dataKey="drawdownPct"
                      name="Drawdown Strategia %"
                      stroke="#B91C1C"
                      fill="#FEE2E2"
                      strokeWidth={1.8}
                    />
                    <Line
                      type="monotone"
                      dataKey="sp500DrawdownPct"
                      name="Drawdown S&P 500 %"
                      stroke="#1D4ED8"
                      strokeWidth={1.5}
                      dot={false}
                      connectNulls
                    />
                  </AreaChart>
                )}
              </ResponsiveContainer>
            </div>

            {/* Salva simulazione su Firestore */}
            <form
              onSubmit={handleSaveSimulation}
              className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3"
            >
              <div className="flex-1 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <input
                  type="text"
                  maxLength={120}
                  value={saveName}
                  onChange={(e) => setSaveName(e.target.value)}
                  placeholder="Nome simulazione (es. Core 6M con ribilanciamento mensile)"
                  className="flex-1 max-w-md px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
                <button
                  type="submit"
                  disabled={savingRun}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap min-h-[38px]"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  <span>{savingRun ? 'Salvo...' : 'Salva risultato su Firestore'}</span>
                </button>
              </div>
              {saveFeedback && (
                <span className="text-xs font-medium text-teal-700">{saveFeedback}</span>
              )}
            </form>
          </section>

          {/* Registro operazioni simulate */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Operazioni simulate nel backtest ({result.trades.length})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Dettaglio completo di ingressi, ribilanciamenti, stop loss e commissioni
                  applicate
                </p>
              </div>

              <div className="inline-flex p-1 bg-slate-100 rounded-lg self-start sm:self-auto">
                {(
                  [
                    { id: 'ALL', label: 'Tutte' },
                    { id: 'BUY', label: 'Acquisti' },
                    { id: 'SELL', label: 'Vendite' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setTradeFilter(f.id)}
                    className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                      tradeFilter === f.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredTrades.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                Nessuna operazione in questa categoria.
              </p>
            ) : (
              <div className="overflow-x-auto max-h-96">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 bg-white">
                    <tr className="border-b border-slate-200 text-slate-500 font-medium">
                      <th className="py-2 pr-3">Data</th>
                      <th className="py-2 pr-3">Tipo</th>
                      <th className="py-2 pr-3">Titolo</th>
                      <th className="py-2 pr-3 text-right">Quantità</th>
                      <th className="py-2 pr-3 text-right">Prezzo</th>
                      <th className="py-2 pr-3 text-right">Controvalore</th>
                      <th className="py-2 pr-3 text-right">Comm.</th>
                      <th className="py-2">Motivazione</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredTrades.slice(0, 120).map((t) => (
                      <tr key={t.id}>
                        <td className="py-2 pr-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {formatDateIt(t.date)}
                        </td>
                        <td className="py-2 pr-3 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 font-medium ${
                              t.type === 'BUY' ? 'text-teal-700' : 'text-red-700'
                            }`}
                          >
                            {t.type === 'BUY' ? (
                              <ArrowUpRight className="w-3 h-3" />
                            ) : (
                              <ArrowDownRight className="w-3 h-3" />
                            )}
                            {t.type === 'BUY' ? 'Acquisto' : 'Vendita'}
                          </span>
                        </td>
                        <td className="py-2 pr-3 font-mono font-semibold text-slate-900 whitespace-nowrap">
                          {t.ticker}
                        </td>
                        <td className="py-2 pr-3 text-right font-mono tabular-nums">
                          {formatNumber(t.quantity, 4)}
                        </td>
                        <td className="py-2 pr-3 text-right font-mono tabular-nums whitespace-nowrap">
                          {formatNumber(t.price, 2)} {t.currency}
                        </td>
                        <td className="py-2 pr-3 text-right font-mono tabular-nums font-medium whitespace-nowrap">
                          {formatEur(t.grossAmountEur)}
                        </td>
                        <td className="py-2 pr-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {formatEur(t.commissionEur)}
                        </td>
                        <td className="py-2 text-slate-600 max-w-xs truncate">
                          {t.reason}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {/* Storico Simulazioni Salvate su Firestore */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <History className="w-4 h-4 text-teal-700 shrink-0" />
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Backtest salvati per confronto ({savedBacktests.length})
            </h3>
            <p className="text-xs text-slate-500">
              Confronto tra strategie, frequenze di ribilanciamento e impatto commissionale
            </p>
          </div>
        </div>

        {savedBacktests.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 text-center border border-dashed border-slate-200 rounded-lg">
            Nessun backtest ancora salvato. Configura una strategia qui sopra e premi
            &ldquo;Salva risultato su Firestore&rdquo;.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-medium">
                  <th className="py-2 pr-3">Nome &amp; Paniere</th>
                  <th className="py-2 pr-3">Periodo</th>
                  <th className="py-2 pr-3 text-right">Netto %</th>
                  <th className="py-2 pr-3 text-right">Lordo %</th>
                  <th className="py-2 pr-3 text-right">S&amp;P 500</th>
                  <th className="py-2 pr-3 text-right">Max DD</th>
                  <th className="py-2 pr-3 text-right">Sharpe</th>
                  <th className="py-2 pr-3 text-right">Comm. EUR</th>
                  <th className="py-2 text-right">Elimina</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {savedBacktests.map((rec) => (
                  <tr key={rec.id} className="align-top">
                    <td className="py-2.5 pr-3">
                      <p className="font-semibold text-slate-900">{rec.name}</p>
                      <p className="text-[11px] text-slate-500">
                        {BACKTEST_MODE_LABELS[rec.strategyMode]} ·{' '}
                        {BACKTEST_REBALANCE_LABELS[rec.rebalanceFrequency]}
                      </p>
                      <p className="text-[11px] text-slate-500 line-clamp-1 max-w-xs font-mono">
                        {rec.allocationsSummary}
                      </p>
                    </td>
                    <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      <span className="block">
                        {formatDateIt(rec.startDate)} &rarr; {formatDateIt(rec.endDate)}
                      </span>
                      <span className="text-[10px] text-slate-400">
                        {formatDateTimeIt(rec.createdAtIso)}
                      </span>
                    </td>
                    <td
                      className={`py-2.5 pr-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                        rec.totalReturnPct >= 0 ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {formatPct(rec.totalReturnPct)}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {formatPct(rec.grossReturnPct)}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {rec.sp500ReturnPct !== null
                        ? formatPct(rec.sp500ReturnPct)
                        : '—'}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-red-700 whitespace-nowrap">
                      {formatPct(rec.maxDrawdownPct)}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {rec.sharpeRatio !== null ? formatNumber(rec.sharpeRatio, 2) : '—'}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {formatEur(rec.totalCommissionsEur)} ({rec.tradesCount})
                    </td>
                    <td className="py-2.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => deleteSavedBacktestRun(userId, rec.id)}
                        aria-label={`Elimina backtest ${rec.name}`}
                        className="p-1.5 text-slate-400 hover:text-red-700"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
