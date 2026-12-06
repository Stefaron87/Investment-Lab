import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Building2,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  FileBarChart2,
  RefreshCw,
  Search,
  Trash2,
  UserCheck,
} from 'lucide-react';
import {
  formatDateIt,
  formatDateTimeIt,
  formatEur,
  formatNumber,
  formatPct,
  getSixMonthTrialStatus,
  normalizeSymbolKey,
} from '../lib/portfolioEngine';
import {
  generateCryptoReportDraft,
  generatePortfolioReportDraft,
} from '../lib/reportEngine';
import {
  deletePortfolioReport,
  savePortfolioReport,
} from '../services/firestoreOperatorsReports';
import { refreshOperatorHoldings } from '../services/marketRefreshService';
import {
  CryptoAsset,
  CryptoHistorySeries,
  CryptoMarketPulse,
  CryptoNewsItem,
  CryptoPortfolioSettings,
  CryptoPortfolioSummary,
  CryptoQuote,
  CryptoStrategySuggestionRecord,
  CryptoTransaction,
} from '../types/crypto';
import {
  ASSET_TYPE_SHORT,
  CatalogProduct,
  MacroContext,
  MarketHistorySeries,
  MarketOperatorSnapshot,
  MarketQuote,
  PortfolioAlertRecord,
  PortfolioExposureSummary,
  PortfolioId,
  PortfolioReportRecord,
  PortfolioReportType,
  PortfolioSettings,
  PortfolioSummary,
  REPORT_TYPE_LABELS,
  REPORT_VERDICT_LABELS,
  StrategySuggestionRecord,
  Transaction,
} from '../types/portfolio';

interface OperatorsReportsViewProps {
  userId: string;
  settings: PortfolioSettings;
  summary: PortfolioSummary;
  transactions: Transaction[];
  catalog: CatalogProduct[];
  marketHistory: MarketHistorySeries[];
  marketQuotes: MarketQuote[];
  exposures: PortfolioExposureSummary;
  alerts: PortfolioAlertRecord[];
  strategyRecords: StrategySuggestionRecord[];
  macroContext: MacroContext | null;
  operatorHoldings: MarketOperatorSnapshot[];
  savedReports: PortfolioReportRecord[];
  cryptoSettings?: CryptoPortfolioSettings;
  cryptoSummary?: CryptoPortfolioSummary;
  cryptoTransactions?: CryptoTransaction[];
  cryptoCatalog?: CryptoAsset[];
  cryptoHistory?: CryptoHistorySeries[];
  cryptoQuotes?: CryptoQuote[];
  cryptoPulse?: CryptoMarketPulse | null;
  cryptoStrategyRecords?: CryptoStrategySuggestionRecord[];
  cryptoNews?: CryptoNewsItem[];
  onExportTitoliExcel?: () => void;
  onExportCryptoExcel?: () => void;
  onAskAssistant?: (prompt?: string) => void;
  initialScope?: PortfolioId;
}

type SubTab = 'REPORTS' | 'OPERATORS';

function formatCompactUsd(val: number): string {
  if (!Number.isFinite(val) || val <= 0) return '-';
  if (val >= 1e9) return `$${formatNumber(val / 1e9, 2)} mld`;
  if (val >= 1e6) return `$${formatNumber(val / 1e6, 2)} mln`;
  if (val >= 1e3) return `$${formatNumber(val / 1e3, 1)}k`;
  return `$${formatNumber(val, 0)}`;
}

function formatSharesCount(val: number): string {
  if (!Number.isFinite(val) || val === 0) return '-';
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs >= 1e6) return `${sign}${formatNumber(abs / 1e6, 2)}M`;
  if (abs >= 1e3) return `${sign}${formatNumber(abs / 1e3, 1)}k`;
  return `${sign}${Math.round(abs)}`;
}

export const OperatorsReportsView: React.FC<OperatorsReportsViewProps> = ({
  userId,
  settings,
  summary,
  transactions,
  catalog,
  marketHistory,
  marketQuotes,
  exposures,
  alerts,
  strategyRecords,
  macroContext,
  operatorHoldings,
  savedReports,
  cryptoSettings,
  cryptoSummary,
  cryptoTransactions = [],
  cryptoCatalog = [],
  cryptoHistory = [],
  cryptoQuotes = [],
  cryptoPulse = null,
  cryptoStrategyRecords = [],
  cryptoNews = [],
  onExportTitoliExcel,
  onExportCryptoExcel,
  onAskAssistant,
  initialScope = 'titoli',
}) => {
  const [subTab, setSubTab] = useState<SubTab>('REPORTS');
  const [reportScope, setReportScope] = useState<PortfolioId>(initialScope);

  useEffect(() => {
    setReportScope(initialScope);
    if (initialScope === 'crypto') {
      setSubTab('REPORTS');
    }
  }, [initialScope]);

  const trialStatus = useMemo(() => {
    if (reportScope === 'crypto' && cryptoSettings) {
      const sortedCrypto = [...cryptoTransactions]
        .filter((t) => t.type === 'BUY' && Boolean(t.date))
        .sort((a, b) => a.date.localeCompare(b.date));
      const firstDate = sortedCrypto[0]?.date || null;
      return {
        hasStarted: Boolean(firstDate),
        firstBuyDate: firstDate,
        startDate: firstDate || cryptoSettings.startDate || null,
      };
    }
    return getSixMonthTrialStatus(transactions, settings);
  }, [reportScope, cryptoSettings, cryptoTransactions, transactions, settings]);

  // --- Report Generator State ---
  const [reportType, setReportType] = useState<PortfolioReportType>('SIX_MONTH_FINAL');
  const [eurBenchmarkTicker, setEurBenchmarkTicker] = useState<'CSSPX.MI' | 'SWDA.MI'>(
    'CSSPX.MI'
  );
  const [savingReport, setSavingReport] = useState(false);
  const [savedReportId, setSavedReportId] = useState<string | null>(null);
  const [copiedMarkdown, setCopiedMarkdown] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const [inspectingReport, setInspectingReport] = useState<PortfolioReportRecord | null>(
    null
  );

  // --- Operator 13F / Insider State ---
  const candidateSymbols = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{
      symbol: string;
      name: string;
      assetType: string;
      inPortfolio: boolean;
    }> = [];

    for (const pos of summary.openPositions) {
      const sym = normalizeSymbolKey(pos.ticker);
      if (!sym || seen.has(sym)) continue;
      seen.add(sym);
      list.push({
        symbol: sym,
        name: pos.productName,
        assetType: pos.assetType,
        inPortfolio: true,
      });
    }

    const stocksFirst = [...catalog].sort((a, b) => {
      if (a.assetType === 'AZIONE' && b.assetType !== 'AZIONE') return -1;
      if (b.assetType === 'AZIONE' && a.assetType !== 'AZIONE') return 1;
      return a.ticker.localeCompare(b.ticker);
    });

    for (const c of stocksFirst) {
      if (!c.active || c.assetType === 'INDICE') continue;
      const sym = normalizeSymbolKey(c.ticker);
      if (!sym || seen.has(sym)) continue;
      seen.add(sym);
      list.push({
        symbol: sym,
        name: c.name,
        assetType: c.assetType,
        inPortfolio: false,
      });
    }

    return list;
  }, [summary.openPositions, catalog]);

  const [selectedSymbol, setSelectedSymbol] = useState<string>(() => {
    const firstStock = candidateSymbols.find((c) => c.assetType === 'AZIONE');
    return firstStock?.symbol || candidateSymbols[0]?.symbol || 'NVDA';
  });

  useEffect(() => {
    if (
      candidateSymbols.length > 0 &&
      !candidateSymbols.some((c) => c.symbol === selectedSymbol)
    ) {
      const firstStock = candidateSymbols.find((c) => c.assetType === 'AZIONE');
      setSelectedSymbol(firstStock?.symbol || candidateSymbols[0].symbol);
    }
  }, [candidateSymbols, selectedSymbol]);

  const [syncingOperator, setSyncingOperator] = useState(false);
  const [syncingSearch, setSyncingSearch] = useState(false);
  const [syncingBatch, setSyncingBatch] = useState(false);
  const [operatorMessage, setOperatorMessage] = useState<string | null>(null);
  const [operatorWarnings, setOperatorWarnings] = useState<string[]>([]);

  const selectedCandidate = useMemo(
    () => candidateSymbols.find((c) => c.symbol === selectedSymbol),
    [candidateSymbols, selectedSymbol]
  );

  const selectedOperatorSnapshot = useMemo(
    () =>
      operatorHoldings.find(
        (h) => normalizeSymbolKey(h.symbolKey) === normalizeSymbolKey(selectedSymbol)
      ) || null,
    [operatorHoldings, selectedSymbol]
  );

  const reportDraft = useMemo(() => {
    if (reportScope === 'crypto' && cryptoSettings && cryptoSummary) {
      return generateCryptoReportDraft({
        reportType,
        settings: cryptoSettings,
        summary: cryptoSummary,
        transactions: cryptoTransactions,
        catalog: cryptoCatalog,
        historySeries: cryptoHistory,
        quotes: cryptoQuotes,
        pulse: cryptoPulse,
        strategyRecords: cryptoStrategyRecords,
        news: cryptoNews,
      });
    }
    return generatePortfolioReportDraft({
      reportType,
      eurBenchmarkTicker,
      settings,
      summary,
      transactions,
      catalog,
      marketHistory,
      marketQuotes,
      exposures,
      alerts,
      strategyRecords,
      macroContext,
      operators: operatorHoldings,
    });
  }, [
    reportScope,
    cryptoSettings,
    cryptoSummary,
    cryptoTransactions,
    cryptoCatalog,
    cryptoHistory,
    cryptoQuotes,
    cryptoPulse,
    cryptoStrategyRecords,
    cryptoNews,
    reportType,
    eurBenchmarkTicker,
    settings,
    summary,
    transactions,
    catalog,
    marketHistory,
    marketQuotes,
    exposures,
    alerts,
    strategyRecords,
    macroContext,
    operatorHoldings,
  ]);

  const scopedSavedReports = useMemo(
    () =>
      savedReports.filter(
        (rep) => (rep.portfolioId || 'titoli') === reportScope
      ),
    [savedReports, reportScope]
  );

  const handleSaveReport = async () => {
    setSavingReport(true);
    setReportError(null);
    setSavedReportId(null);
    try {
      const id = await savePortfolioReport({ userId, draft: reportDraft });
      setSavedReportId(id);
    } catch (err) {
      setReportError(
        err instanceof Error ? err.message : 'Errore durante il salvataggio del report.'
      );
    } finally {
      setSavingReport(false);
    }
  };

  const handleCopyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(reportDraft.markdownBody);
      setCopiedMarkdown(true);
      setTimeout(() => setCopiedMarkdown(false), 2500);
    } catch {
      setReportError('Impossibile copiare negli appunti dal browser.');
    }
  };

  const handleDownloadMarkdown = () => {
    const blob = new Blob([reportDraft.markdownBody], {
      type: 'text/markdown;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `investment_lab_${reportScope}_${reportDraft.reportType.toLowerCase()}_${reportDraft.periodEndDate}.md`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleDeleteReport = async (id: string) => {
    setReportError(null);
    try {
      await deletePortfolioReport(userId, id);
      if (inspectingReport?.id === id) {
        setInspectingReport(null);
      }
    } catch (err) {
      setReportError(
        err instanceof Error ? err.message : 'Errore eliminazione report.'
      );
    }
  };

  const handleRefreshSingleOperator = async (includeSearchSummary: boolean) => {
    if (!selectedSymbol) return;
    if (includeSearchSummary) setSyncingSearch(true);
    else setSyncingOperator(true);

    setOperatorMessage(null);
    setOperatorWarnings([]);

    try {
      const res = await refreshOperatorHoldings({
        userId,
        items: [
          {
            symbol: selectedSymbol,
            productName: selectedCandidate?.name || selectedSymbol,
          },
        ],
        includeSearchSummary,
      });
      setOperatorWarnings(res.warnings);
      setOperatorMessage(
        res.updatedSymbols.length > 0
          ? `Dati operatori aggiornati per ${res.updatedSymbols.join(', ')}.`
          : 'Nessun dato aggiornato.'
      );
    } catch (err) {
      setOperatorWarnings([
        err instanceof Error ? err.message : 'Errore chiamata API operatori.',
      ]);
    } finally {
      setSyncingOperator(false);
      setSyncingSearch(false);
    }
  };

  const handleRefreshEquityBatch = async () => {
    const stocks = candidateSymbols
      .filter((c) => c.assetType === 'AZIONE')
      .slice(0, 6)
      .map((c) => ({ symbol: c.symbol, productName: c.name }));

    if (stocks.length === 0) {
      setOperatorWarnings([
        'Nessuna azione trovata tra le posizioni o nel catalogo attivo.',
      ]);
      return;
    }

    setSyncingBatch(true);
    setOperatorMessage(null);
    setOperatorWarnings([]);
    try {
      const res = await refreshOperatorHoldings({
        userId,
        items: stocks,
        includeSearchSummary: false,
      });
      setOperatorWarnings(res.warnings);
      setOperatorMessage(
        `Sincronizzati ${res.updatedSymbols.length} titoli azionari (${res.updatedSymbols.join(', ')}).`
      );
    } catch (err) {
      setOperatorWarnings([
        err instanceof Error ? err.message : 'Errore sincronizzazione multipla operatori.',
      ]);
    } finally {
      setSyncingBatch(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl p-4">
        <div className="space-y-0.5">
          <h2 className="text-sm font-semibold text-slate-900">
            Operatori Istituzionali (13F / Insider) e Reportistica
          </h2>
          <p className="text-xs text-slate-500">
            Monitoraggio flussi istituzionali/Form 4 e bilanci periodici o finali a 6 mesi rispetto ai benchmark
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          {onAskAssistant && (
            <button
              type="button"
              onClick={() =>
                onAskAssistant(
                  'Spiegami come il motore dei Report valuta rendimento netto, benchmark EUR/S&P 500 e verdetto del test semestrale, e che ruolo hanno i dati istituzionali 13F/Insider rispetto ai segnali automatici.'
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-800 bg-teal-50/70 border border-teal-200 rounded-lg hover:bg-teal-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Bot className="w-3.5 h-3.5 text-teal-700" />
              <span>Spiega criteri</span>
            </button>
          )}

          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setSubTab('REPORTS')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                subTab === 'REPORTS'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileBarChart2 className="w-3.5 h-3.5" />
              <span>Report Periodici &amp; 6 Mesi</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('OPERATORS')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                subTab === 'OPERATORS'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>Dati Operatori (13F / Insider)</span>
            </button>
          </div>
        </div>
      </div>

      {subTab === 'REPORTS' ? (
        <div className="space-y-6">
          {/* Compartment Switcher + 6-Month Experiment Timeline + Controls */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            {cryptoSettings && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
                <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
                  <button
                    type="button"
                    onClick={() => {
                      setReportScope('titoli');
                      setSavedReportId(null);
                      setInspectingReport(null);
                    }}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      reportScope === 'titoli'
                        ? 'bg-indigo-700 text-white shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Report Titoli
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setReportScope('crypto');
                      setSavedReportId(null);
                      setInspectingReport(null);
                    }}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      reportScope === 'crypto'
                        ? 'bg-amber-600 text-white shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Report Crypto
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {reportScope === 'titoli' && onExportTitoliExcel && (
                    <button
                      type="button"
                      onClick={onExportTitoliExcel}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-indigo-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Esporta Excel Titoli</span>
                    </button>
                  )}
                  {reportScope === 'crypto' && onExportCryptoExcel && (
                    <button
                      type="button"
                      onClick={onExportCryptoExcel}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Esporta Excel Crypto</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1.5 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="font-semibold text-slate-900">
                    {reportScope === 'crypto'
                      ? 'Orizzonte Test Semestrale Crypto'
                      : 'Orizzonte Test Semestrale Titoli'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {trialStatus.hasStarted && trialStatus.startDate
                      ? `Avvio: ${formatDateIt(trialStatus.startDate)} (1° acquisto)`
                      : 'Avvio: al 1° acquisto'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span
                    className={`font-mono tabular-nums font-medium ${
                      reportScope === 'crypto' ? 'text-amber-700' : 'text-teal-700'
                    }`}
                  >
                    Giorno {reportDraft.elapsedTestDays} / {reportDraft.targetTestDays} (
                    {reportDraft.testProgressPct}%)
                  </span>
                </div>
                <div className="w-full max-w-xl h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${
                      reportScope === 'crypto' ? 'bg-amber-600' : 'bg-teal-700'
                    }`}
                    style={{ width: `${reportDraft.testProgressPct}%` }}
                  />
                </div>
                <p className="text-xs text-slate-500">
                  {!trialStatus.hasStarted
                    ? 'Il conteggio dei 180 giorni (6 mesi) inizierà automaticamente dalla data del primo acquisto.'
                    : reportDraft.isSixMonthComplete
                      ? 'I 180 giorni del test semestrale sono stati completati: il report finale riflette l’intero periodo.'
                      : `Mancano ${Math.max(
                          0,
                          reportDraft.targetTestDays - reportDraft.elapsedTestDays
                        )} giorni al completamento dei 6 mesi: il bilancio finale mostra lo stato progressivo attuale.`}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {(['WEEKLY', 'MONTHLY', 'SIX_MONTH_FINAL'] as PortfolioReportType[]).map(
                    (rt) => (
                      <button
                        key={rt}
                        type="button"
                        onClick={() => setReportType(rt)}
                        className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                          reportType === rt
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {rt === 'WEEKLY'
                          ? 'Settimanale'
                          : rt === 'MONTHLY'
                            ? 'Mensile'
                            : 'Finale 6 Mesi'}
                      </button>
                    )
                  )}
                </div>

                {reportScope === 'titoli' ? (
                  <select
                    aria-label="Benchmark EUR di confronto"
                    value={eurBenchmarkTicker}
                    onChange={(e) =>
                      setEurBenchmarkTicker(e.target.value as 'CSSPX.MI' | 'SWDA.MI')
                    }
                    className="px-3 py-2 text-base sm:text-xs bg-white border border-slate-300 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-teal-600"
                  >
                    <option value="CSSPX.MI">vs CSSPX.MI</option>
                    <option value="SWDA.MI">vs SWDA.MI</option>
                  </select>
                ) : (
                  <span className="px-3 py-2 text-xs font-mono text-amber-800 border border-amber-200 bg-amber-50/40 rounded-lg">
                    vs BTC-EUR &amp; ETH-EUR
                  </span>
                )}
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <p className="text-xs text-slate-500 font-mono tabular-nums">
                  Periodo analizzato: {formatDateIt(reportDraft.periodStartDate)} –{' '}
                  {formatDateIt(reportDraft.periodEndDate)}
                </p>
                <p className="text-sm font-semibold text-slate-900">
                  {reportDraft.title}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleCopyMarkdown}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap min-h-[38px]"
                >
                  {copiedMarkdown ? (
                    <Check className="w-3.5 h-3.5 text-emerald-700" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedMarkdown ? 'Copiato' : 'Copia testo'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadMarkdown}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap min-h-[38px]"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Esporta .MD</span>
                </button>
                <button
                  type="button"
                  onClick={handleSaveReport}
                  disabled={savingReport}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors whitespace-nowrap min-h-[38px]"
                >
                  <ClipboardCheck className="w-3.5 h-3.5" />
                  <span>
                    {savingReport ? 'Salvataggio...' : 'Salva in Archivio'}
                  </span>
                </button>
              </div>
            </div>

            {savedReportId && (
              <p className="text-xs text-emerald-700 font-medium flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Report salvato in modo permanente su Firestore.</span>
              </p>
            )}
            {reportError && (
              <p className="text-xs text-red-700 font-medium">{reportError}</p>
            )}
          </section>

          {/* 4-Column KPI Strip */}
          <section
            aria-label="Indicatori chiave del report"
            className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
          >
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
              <p className="text-xs font-medium text-slate-500">
                Valore &amp; Rendimento Netto
              </p>
              <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900">
                {formatEur(reportDraft.endingValueEur)}
              </p>
              <p
                className={`text-xs font-mono tabular-nums font-medium ${
                  reportDraft.netReturnPct >= 0 ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                {formatPct(reportDraft.netReturnPct)} ({formatEur(reportDraft.netPnlEur, true)})
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
              <p className="text-xs font-medium text-slate-500">
                {reportScope === 'crypto'
                  ? 'Confronto BTC-EUR & ETH-EUR'
                  : 'Confronto Benchmark'}
              </p>
              <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900">
                {reportScope === 'crypto'
                  ? reportDraft.eurBenchReturnPct !== null
                    ? formatPct(reportDraft.eurBenchReturnPct)
                    : 'n.d.'
                  : reportDraft.sp500ReturnPct !== null
                    ? formatPct(reportDraft.sp500ReturnPct)
                    : 'n.d.'}
              </p>
              <p className="text-xs text-slate-600 font-mono tabular-nums">
                {reportScope === 'crypto' ? (
                  <>
                    BTC-EUR · ETH-EUR:{' '}
                    {reportDraft.sp500ReturnPct !== null
                      ? formatPct(reportDraft.sp500ReturnPct)
                      : 'n.d.'}
                  </>
                ) : (
                  <>
                    S&amp;P 500 · {reportDraft.eurBenchmarkTicker}:{' '}
                    {reportDraft.eurBenchReturnPct !== null
                      ? formatPct(reportDraft.eurBenchReturnPct)
                      : 'n.d.'}
                  </>
                )}
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
              <p className="text-xs font-medium text-slate-500">
                {reportScope === 'crypto' ? 'Fee Simulate & Operazioni' : 'Commissioni & Operazioni'}
              </p>
              <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900">
                {formatEur(reportDraft.totalCommissionsEur)}
              </p>
              <p className="text-xs text-slate-600 font-mono tabular-nums">
                {reportDraft.tradesCount} ordini ({reportDraft.buyTradesCount} acq. /{' '}
                {reportDraft.sellTradesCount} vend.) · Imp.{' '}
                {formatNumber(reportDraft.commissionImpactPct, 2)}%
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
              <p className="text-xs font-medium text-slate-500">
                Esito &amp; Rischio Periodo
              </p>
              <p
                className={`text-base font-semibold ${
                  reportDraft.verdictStatus === 'POSITIVO'
                    ? 'text-emerald-700'
                    : reportDraft.verdictStatus === 'DA_OTTIMIZZARE'
                      ? 'text-red-700'
                      : 'text-slate-900'
                }`}
              >
                {REPORT_VERDICT_LABELS[reportDraft.verdictStatus]}
              </p>
              <p className="text-xs text-slate-600 font-mono tabular-nums">
                Max DD {formatPct(reportDraft.maxDrawdownPct)} · Regole{' '}
                {reportDraft.riskChecksPassed}/{reportDraft.riskChecksTotal}
              </p>
            </div>
          </section>

          {/* Sintesi Esecutiva + 2-Column Audit & Attribution */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
            <h3 className="text-sm font-semibold text-slate-900">Sintesi Esecutiva</h3>
            <p className="text-sm text-slate-700 leading-relaxed">
              {reportDraft.executiveSummary}
            </p>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
            {/* Left: Risk Discipline & Highlights */}
            <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Audit Regole di Rischio e Strategia
                  </h3>
                  <span className="text-xs font-mono tabular-nums text-slate-500">
                    {reportDraft.riskChecksPassed}/{reportDraft.riskChecksTotal} conformi
                  </span>
                </div>
                <div className="divide-y divide-slate-100">
                  {reportDraft.riskChecks.map((rc) => (
                    <div
                      key={rc.label}
                      className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {rc.passed ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                        ) : (
                          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                        )}
                        <span className="text-slate-800 truncate">{rc.label}</span>
                      </div>
                      <div className="text-right font-mono tabular-nums shrink-0">
                        <span
                          className={`font-medium ${
                            rc.passed ? 'text-slate-900' : 'text-amber-800'
                          }`}
                        >
                          {rc.actualText}
                        </span>
                        <span className="text-slate-400 ml-1.5">({rc.targetText})</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100 space-y-2">
                <h4 className="text-xs font-semibold text-slate-800">
                  Decisioni Strategia e Allarmi
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div>
                    <p className="text-slate-500">Applicati</p>
                    <p className="font-mono tabular-nums font-semibold text-emerald-700 text-sm">
                      {reportDraft.appliedSuggestionsCount}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Ignorati</p>
                    <p className="font-mono tabular-nums font-semibold text-slate-700 text-sm">
                      {reportDraft.ignoredSuggestionsCount}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">In attesa</p>
                    <p className="font-mono tabular-nums font-semibold text-slate-900 text-sm">
                      {reportDraft.pendingSuggestionsCount}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Allarmi attivi</p>
                    <p className="font-mono tabular-nums font-semibold text-amber-700 text-sm">
                      {reportDraft.activeAlertsCount}
                    </p>
                  </div>
                </div>
              </div>
            </section>

            {/* Right: Attribution & Action Items */}
            <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
              <div className="space-y-2.5">
                <h3 className="text-sm font-semibold text-slate-900">
                  Punti Rilevati e Azioni per il Periodo
                </h3>
                <ul className="space-y-1.5 text-xs text-slate-700">
                  {reportDraft.highlights.map((h, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="text-teal-700 font-mono font-bold">&bull;</span>
                      <span>{h}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="pt-4 border-t border-slate-100 space-y-2.5">
                <h4 className="text-xs font-semibold text-slate-800">
                  Conclusioni e Prossimi Passi
                </h4>
                <ul className="space-y-1.5 text-xs text-slate-700">
                  {reportDraft.actionItems.map((a, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="text-slate-500 font-mono font-bold">&rarr;</span>
                      <span>{a}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {(reportDraft.topContributors.length > 0 ||
                reportDraft.laggingPositions.length > 0) && (
                <div className="pt-4 border-t border-slate-100 space-y-2">
                  <h4 className="text-xs font-semibold text-slate-800">
                    Contributo Posizioni Aperte
                  </h4>
                  <div className="divide-y divide-slate-100 text-xs">
                    {reportDraft.topContributors.map((pos) => (
                      <div
                        key={`top-${pos.symbolKey}`}
                        className="py-1.5 flex items-center justify-between gap-3"
                      >
                        <span className="truncate text-slate-800">
                          <span className="font-mono font-semibold text-slate-900 mr-1.5">
                            {pos.ticker}
                          </span>
                          {pos.productName}
                        </span>
                        <span className="font-mono tabular-nums text-emerald-700 shrink-0">
                          {formatEur(pos.unrealizedPnlEur, true)} (
                          {formatPct(pos.unrealizedPnlPct)})
                        </span>
                      </div>
                    ))}
                    {reportDraft.laggingPositions.map((pos) => (
                      <div
                        key={`lag-${pos.symbolKey}`}
                        className="py-1.5 flex items-center justify-between gap-3"
                      >
                        <span className="truncate text-slate-800">
                          <span className="font-mono font-semibold text-slate-900 mr-1.5">
                            {pos.ticker}
                          </span>
                          {pos.productName}
                        </span>
                        <span className="font-mono tabular-nums text-red-700 shrink-0">
                          {formatEur(pos.unrealizedPnlEur, true)} (
                          {formatPct(pos.unrealizedPnlPct)})
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </div>

          {/* Saved Reports Archive */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Archivio Report Salvati ({reportScope === 'crypto' ? 'Crypto' : 'Titoli'})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Snapshot storici salvati su Firestore separatamente per Titoli e Criptovalute
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {scopedSavedReports.length} archiviati ({savedReports.length} totali)
              </span>
            </div>

            {scopedSavedReports.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center border border-dashed border-slate-200 rounded-lg">
                Nessun report {reportScope === 'crypto' ? 'Cripto' : 'Titoli'} archiviato finora. Usa &ldquo;Salva in Archivio&rdquo; per memorizzare la fotografia corrente.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 pr-3 font-medium">Report</th>
                      <th className="py-2 px-3 font-medium">Periodo</th>
                      <th className="py-2 px-3 font-medium text-right">Valore EUR</th>
                      <th className="py-2 px-3 font-medium text-right">Rend. Netto</th>
                      <th className="py-2 px-3 font-medium text-right">
                        {reportScope === 'crypto' ? 'BTC-EUR' : 'S&P 500'}
                      </th>
                      <th className="py-2 px-3 font-medium">Esito</th>
                      <th className="py-2 pl-3 font-medium text-right">Azioni</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {scopedSavedReports.map((rep) => (
                      <tr key={rep.id} className="hover:bg-slate-50">
                        <td className="py-2.5 pr-3">
                          <p className="font-medium text-slate-900 truncate max-w-xs">
                            {rep.title}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            <span
                              className={`font-semibold mr-1.5 ${
                                rep.portfolioId === 'crypto' ? 'text-amber-700' : 'text-indigo-700'
                              }`}
                            >
                              {rep.portfolioId === 'crypto' ? 'Crypto' : 'Titoli'}
                            </span>
                            {REPORT_TYPE_LABELS[rep.reportType]} · Giorno{' '}
                            <span className="font-mono tabular-nums">
                              {rep.elapsedTestDays}
                            </span>
                          </p>
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {formatDateIt(rep.periodStartDate)} –{' '}
                          {formatDateIt(rep.periodEndDate)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900">
                          {formatEur(rep.endingValueEur)}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono tabular-nums font-medium ${
                            rep.netReturnPct >= 0 ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {formatPct(rep.netReturnPct)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                          {(reportScope === 'crypto' ? rep.eurBenchReturnPct : rep.sp500ReturnPct) !== null
                            ? formatPct((reportScope === 'crypto' ? rep.eurBenchReturnPct : rep.sp500ReturnPct)!)
                            : '-'}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`font-medium ${
                              rep.verdictStatus === 'POSITIVO'
                                ? 'text-emerald-700'
                                : rep.verdictStatus === 'DA_OTTIMIZZARE'
                                  ? 'text-red-700'
                                  : 'text-slate-700'
                            }`}
                          >
                            {REPORT_VERDICT_LABELS[rep.verdictStatus]}
                          </span>
                        </td>
                        <td className="py-2.5 pl-3 text-right whitespace-nowrap space-x-2">
                          <button
                            type="button"
                            onClick={() =>
                              setInspectingReport(
                                inspectingReport?.id === rep.id ? null : rep
                              )
                            }
                            className="text-teal-700 hover:text-teal-800 font-medium"
                          >
                            {inspectingReport?.id === rep.id ? 'Chiudi' : 'Dettagli'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteReport(rep.id)}
                            aria-label={`Elimina report ${rep.title}`}
                            className="inline-flex items-center text-slate-400 hover:text-red-700 align-middle"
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

            {inspectingReport && (
              <div className="mt-4 pt-4 border-t border-slate-200 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-900">
                    Testo completo archiviato ({formatDateTimeIt(inspectingReport.createdAtIso)})
                  </p>
                  <button
                    type="button"
                    onClick={() => setInspectingReport(null)}
                    className="text-xs text-slate-500 hover:text-slate-900"
                  >
                    Chiudi
                  </button>
                </div>
                <pre className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 font-mono whitespace-pre-wrap overflow-x-auto max-h-80">
                  {inspectingReport.markdownBody}
                </pre>
              </div>
            )}
          </section>
        </div>
      ) : (
        /* TAB 2: Dati Operatori (13F / Insider) */
        <div className="space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
              <div className="flex-1 max-w-md space-y-1">
                <label className="block text-xs font-medium text-slate-700">
                  Strumento da esaminare (Azioni in portafoglio / Catalogo)
                </label>
                <select
                  value={selectedSymbol}
                  onChange={(e) => {
                    setSelectedSymbol(e.target.value);
                    setOperatorMessage(null);
                    setOperatorWarnings([]);
                  }}
                  className="w-full px-3 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                >
                  {candidateSymbols.map((c) => (
                    <option key={c.symbol} value={c.symbol}>
                      {c.symbol} — {c.name} ({ASSET_TYPE_SHORT[c.assetType as keyof typeof ASSET_TYPE_SHORT] || c.assetType}
                      {c.inPortfolio ? ' · In portafoglio' : ''})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleRefreshSingleOperator(false)}
                  disabled={syncingOperator || syncingSearch || syncingBatch}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors whitespace-nowrap min-h-[40px]"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${syncingOperator ? 'animate-spin' : ''}`}
                  />
                  <span>
                    {syncingOperator ? 'Aggiorno...' : `Aggiorna ${selectedSymbol}`}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => handleRefreshSingleOperator(true)}
                  disabled={syncingOperator || syncingSearch || syncingBatch}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-60 transition-colors whitespace-nowrap min-h-[40px]"
                >
                  <Search className="w-3.5 h-3.5" />
                  <span>
                    {syncingSearch ? 'Ricerca SEC...' : 'Sintesi SEC Search'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleRefreshEquityBatch}
                  disabled={syncingOperator || syncingSearch || syncingBatch}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-60 transition-colors whitespace-nowrap min-h-[40px]"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${syncingBatch ? 'animate-spin' : ''}`}
                  />
                  <span>
                    {syncingBatch ? 'Sincronizzo azioni...' : 'Aggiorna prime azioni'}
                  </span>
                </button>
              </div>
            </div>

            {operatorMessage && (
              <p className="text-xs font-medium text-emerald-700">{operatorMessage}</p>
            )}
            {operatorWarnings.length > 0 && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 space-y-1">
                {operatorWarnings.map((w, idx) => (
                  <p key={idx}>{w}</p>
                ))}
              </div>
            )}
          </section>

          {!selectedOperatorSnapshot ? (
            <section className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-3">
              <Building2 className="w-6 h-6 text-slate-400 mx-auto" />
              <div className="space-y-1">
                <p className="text-sm font-medium text-slate-900">
                  Nessun dato operatori in cache per {selectedSymbol}
                </p>
                <p className="text-xs text-slate-500 max-w-lg mx-auto leading-relaxed">
                  I dati istituzionali (Form 13F) e le operazioni insider (Form 4) vengono recuperati solo su richiesta manuale per mantenere i costi operativi a zero.
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleRefreshSingleOperator(false)}
                disabled={syncingOperator}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors min-h-[40px]"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${syncingOperator ? 'animate-spin' : ''}`}
                />
                <span>Carica dati operatori {selectedSymbol}</span>
              </button>
            </section>
          ) : (
            <div className="space-y-6">
              {/* Coverage Banner */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="space-y-0.5">
                  <p className="font-semibold text-slate-900">
                    {selectedOperatorSnapshot.productName} ({selectedOperatorSnapshot.symbolKey})
                  </p>
                  <p className="text-slate-600">
                    {selectedOperatorSnapshot.coverageNote}
                  </p>
                </div>
                <div className="font-mono tabular-nums text-slate-500 shrink-0">
                  Fonte: {selectedOperatorSnapshot.provider} ·{' '}
                  {formatDateTimeIt(selectedOperatorSnapshot.fetchedAtIso)}
                </div>
              </div>

              {/* 4-Column Ownership Summary */}
              <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
                  <p className="text-xs font-medium text-slate-500">
                    Quota Istituzionale (13F)
                  </p>
                  <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900">
                    {selectedOperatorSnapshot.institutionsPercentHeld !== null
                      ? `${formatNumber(selectedOperatorSnapshot.institutionsPercentHeld, 1)}%`
                      : 'n.d.'}
                  </p>
                  <p className="text-xs text-slate-500 font-mono tabular-nums">
                    {selectedOperatorSnapshot.institutionsCount !== null
                      ? `${selectedOperatorSnapshot.institutionsCount} fondi censiti`
                      : 'Numero fondi n.d.'}
                  </p>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
                  <p className="text-xs font-medium text-slate-500">
                    Quota Flottante Istituzionale
                  </p>
                  <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900">
                    {selectedOperatorSnapshot.floatPercentHeld !== null
                      ? `${formatNumber(selectedOperatorSnapshot.floatPercentHeld, 1)}%`
                      : 'n.d.'}
                  </p>
                  <p className="text-xs text-slate-500">Su capitale flottante</p>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
                  <p className="text-xs font-medium text-slate-500">
                    Quota Insider / Management
                  </p>
                  <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900">
                    {selectedOperatorSnapshot.insidersPercentHeld !== null
                      ? `${formatNumber(selectedOperatorSnapshot.insidersPercentHeld, 2)}%`
                      : 'n.d.'}
                  </p>
                  <p className="text-xs text-slate-500">Partecipazioni dirette</p>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
                  <p className="text-xs font-medium text-slate-500">
                    Attività Netta Insider ({selectedOperatorSnapshot.insiderPeriod || 'ultimi 6M'})
                  </p>
                  <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900">
                    {selectedOperatorSnapshot.netInsiderBuysCount !== null &&
                    selectedOperatorSnapshot.netInsiderSellsCount !== null
                      ? `${selectedOperatorSnapshot.netInsiderBuysCount} / ${selectedOperatorSnapshot.netInsiderSellsCount}`
                      : 'n.d.'}
                  </p>
                  <p className="text-xs text-slate-500 font-mono tabular-nums">
                    Acquisti / Vendite · Saldo:{' '}
                    {selectedOperatorSnapshot.netInsiderShares !== null
                      ? `${formatSharesCount(selectedOperatorSnapshot.netInsiderShares)} azioni`
                      : 'n.d.'}
                  </p>
                </div>
              </section>

              {selectedOperatorSnapshot.secSearchSummary && (
                <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Sintesi SEC 13F / Form 4 via Search Grounding
                  </h3>
                  <p className="text-xs text-slate-700 leading-relaxed">
                    {selectedOperatorSnapshot.secSearchSummary}
                  </p>
                </section>
              )}

              {/* Tables: Top 13F Institutional Holders & Recent Form 4 Insiders */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
                <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Building2 className="w-4 h-4 text-teal-700 shrink-0" />
                      <h3 className="text-sm font-semibold text-slate-900">
                        Principali Istituzionali (13F)
                      </h3>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-slate-500">
                      {selectedOperatorSnapshot.topInstitutions.length}
                    </span>
                  </div>

                  {selectedOperatorSnapshot.topInstitutions.length === 0 ? (
                    <p className="text-xs text-slate-500 py-4">
                      Nessuna tabella 13F disponibile per questo simbolo.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-500">
                            <th className="py-2 pr-2 font-medium">Fondo / Gestore</th>
                            <th className="py-2 px-2 font-medium text-right">Quota %</th>
                            <th className="py-2 px-2 font-medium text-right">Valore USD</th>
                            <th className="py-2 pl-2 font-medium text-right">Data</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {selectedOperatorSnapshot.topInstitutions.map((inst, idx) => (
                            <tr key={`${inst.organization}-${idx}`}>
                              <td className="py-2 pr-2 text-slate-900 font-medium">
                                {inst.organization}
                              </td>
                              <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-700">
                                {formatNumber(inst.pctHeld, 2)}%
                              </td>
                              <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                                {formatCompactUsd(inst.valueUsd)}
                              </td>
                              <td className="py-2 pl-2 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                                {inst.reportDate ? formatDateIt(inst.reportDate) : '-'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>

                <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <UserCheck className="w-4 h-4 text-teal-700 shrink-0" />
                      <h3 className="text-sm font-semibold text-slate-900">
                        Operazioni Insider Recenti (Form 4)
                      </h3>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-slate-500">
                      {selectedOperatorSnapshot.recentInsiders.length}
                    </span>
                  </div>

                  {selectedOperatorSnapshot.recentInsiders.length === 0 ? (
                    <p className="text-xs text-slate-500 py-4">
                      Nessuna comunicazione insider Form 4 disponibile per questo simbolo.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-500">
                            <th className="py-2 pr-2 font-medium">Soggetto / Ruolo</th>
                            <th className="py-2 px-2 font-medium">Tipo</th>
                            <th className="py-2 px-2 font-medium text-right">Azioni</th>
                            <th className="py-2 pl-2 font-medium text-right">Data</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {selectedOperatorSnapshot.recentInsiders.map((ins, idx) => (
                            <tr key={`${ins.filerName}-${ins.startDate}-${idx}`}>
                              <td className="py-2 pr-2">
                                <p className="font-medium text-slate-900 truncate max-w-[180px]">
                                  {ins.filerName}
                                </p>
                                {ins.filerRelation && (
                                  <p className="text-[11px] text-slate-500 truncate max-w-[180px]">
                                    {ins.filerRelation}
                                  </p>
                                )}
                              </td>
                              <td className="py-2 px-2 whitespace-nowrap">
                                <span
                                  className={`font-medium ${
                                    ins.transactionType === 'BUY'
                                      ? 'text-emerald-700'
                                      : ins.transactionType === 'SELL'
                                        ? 'text-red-700'
                                        : 'text-slate-600'
                                  }`}
                                >
                                  {ins.transactionType === 'BUY'
                                    ? 'Acquisto'
                                    : ins.transactionType === 'SELL'
                                      ? 'Vendita'
                                      : 'Altro'}
                                </span>
                              </td>
                              <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                                {formatSharesCount(ins.shares)}
                                {ins.valueUsd > 0 ? ` (${formatCompactUsd(ins.valueUsd)})` : ''}
                              </td>
                              <td className="py-2 pl-2 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                                {ins.startDate ? formatDateIt(ins.startDate) : '-'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              </div>
            </div>
          )}

          {/* Cached operators quick list */}
          {operatorHoldings.length > 0 && (
            <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">
                Riepilogo Titoli Analizzati in Cache ({operatorHoldings.length})
              </h3>
              <div className="divide-y divide-slate-100 text-xs">
                {operatorHoldings.map((op) => (
                  <div
                    key={op.id}
                    className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => setSelectedSymbol(op.symbolKey)}
                        className="font-mono font-semibold text-teal-700 hover:text-teal-800 mr-2"
                      >
                        {op.symbolKey}
                      </button>
                      <span className="text-slate-900 font-medium">{op.productName}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums text-slate-600">
                      <span>
                        Istituzionali:{' '}
                        {op.institutionsPercentHeld !== null
                          ? `${formatNumber(op.institutionsPercentHeld, 1)}%`
                          : 'n.d.'}
                      </span>
                      <span>
                        Insider A/V:{' '}
                        {op.netInsiderBuysCount !== null && op.netInsiderSellsCount !== null
                          ? `${op.netInsiderBuysCount}/${op.netInsiderSellsCount}`
                          : 'n.d.'}
                      </span>
                      <span className="text-slate-400">
                        {formatDateTimeIt(op.fetchedAtIso)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
};
