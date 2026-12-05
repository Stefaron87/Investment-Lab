import * as XLSX from 'xlsx';
import {
  buildCryptoPortfolioCurve,
  normalizeCryptoBaseCode,
  normalizeCryptoSymbol,
  sortCryptoTransactionsChronologically,
} from './cryptoEngine';
import { reconstructPortfolioHistory } from './historyEngine';
import {
  getSixMonthTrialStatus,
  getTodayIsoDate,
  normalizeSymbolKey,
  sortTransactionsChronologically,
} from './portfolioEngine';
import {
  CRYPTO_CATEGORY_LABELS,
  CryptoAsset,
  CryptoHistorySeries,
  CryptoPortfolioSettings,
  CryptoPortfolioSummary,
  CryptoQuote,
  CryptoStrategySuggestionRecord,
  CryptoTransaction,
} from '../types/crypto';
import {
  ALERT_CATEGORY_LABELS,
  ASSET_TYPE_SHORT,
  CatalogProduct,
  MarketHistorySeries,
  MarketQuote,
  PortfolioAlertRecord,
  PortfolioReportRecord,
  PortfolioReportType,
  PortfolioSettings,
  PortfolioSummary,
  REPORT_TYPE_LABELS,
  REPORT_VERDICT_LABELS,
  STRATEGY_ACTION_LABELS,
  StrategySuggestionRecord,
  Transaction,
} from '../types/portfolio';

export interface ExportPortfolioExcelParams {
  settings: PortfolioSettings;
  summary: PortfolioSummary;
  transactions: Transaction[];
  catalog: CatalogProduct[];
  marketQuotes: MarketQuote[];
  marketHistory: MarketHistorySeries[];
  strategyRecords: StrategySuggestionRecord[];
  alerts: PortfolioAlertRecord[];
  savedReports: PortfolioReportRecord[];
}

function round2(n: number): number {
  return Number.isFinite(n) ? Number(n.toFixed(2)) : 0;
}

function round4(n: number): number {
  return Number.isFinite(n) ? Number(n.toFixed(4)) : 0;
}

function round6(n: number): number {
  return Number.isFinite(n) ? Number(n.toFixed(6)) : 0;
}

function extractCreatedAtIso(ts: unknown): string {
  if (!ts) return '';
  if (typeof ts === 'string') return ts;
  if (ts instanceof Date && !Number.isNaN(ts.getTime())) {
    return ts.toISOString();
  }
  if (
    typeof ts === 'object' &&
    'seconds' in ts &&
    typeof (ts as { seconds: unknown }).seconds === 'number'
  ) {
    const secs = (ts as { seconds: number }).seconds;
    const d = new Date(secs * 1000);
    return Number.isNaN(d.getTime()) ? '' : d.toISOString();
  }
  return '';
}

function diffDaysIso(fromIso: string, toIso: string): number {
  const fromMs = Date.parse(`${fromIso}T00:00:00Z`);
  const toMs = Date.parse(`${toIso}T00:00:00Z`);
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs)) return 0;
  return Math.max(0, Math.floor((toMs - fromMs) / 86_400_000));
}

function autoFitSheetColumns(rows: unknown[][]): XLSX.ColInfo[] {
  if (rows.length === 0) return [];
  const colCount = rows.reduce((max, r) => Math.max(max, r.length), 0);
  const widths: number[] = Array(colCount).fill(10);

  for (const row of rows) {
    for (let c = 0; c < colCount; c++) {
      const val = row[c];
      if (val === null || val === undefined) continue;
      const len = String(val).length;
      if (len + 2 > widths[c]) {
        widths[c] = Math.min(48, len + 2);
      }
    }
  }

  return widths.map((wch) => ({ wch }));
}

function buildSheetFromRows(rows: unknown[][]): XLSX.WorkSheet {
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = autoFitSheetColumns(rows);
  return ws;
}

export function exportPortfolioHistoryToExcel(
  params: ExportPortfolioExcelParams
): { fileName: string; rowsExported: number } {
  const {
    settings,
    summary,
    transactions,
    catalog,
    marketQuotes,
    marketHistory,
    strategyRecords,
    alerts,
    savedReports,
  } = params;

  const today = getTodayIsoDate();
  const exportTimestampIso = new Date().toISOString();
  const trialStatus = getSixMonthTrialStatus(transactions, settings, today);
  const sortedTx = sortTransactionsChronologically(transactions);

  const catalogBySym = new Map<string, CatalogProduct>();
  for (const item of catalog) {
    catalogBySym.set(normalizeSymbolKey(item.ticker), item);
  }

  // ---------------------------------------------------------------------------
  // Foglio 1: Log Operazioni (cronologico con stato cassa e lotto passo-passo)
  // ---------------------------------------------------------------------------
  const ledgerHeaders = [
    'N. Seq',
    'Data Operazione',
    'Ora Registrazione (UTC)',
    'Giorno Test 6M',
    'Tipo Attività',
    'Ticker',
    'ISIN',
    'Prodotto',
    'Classe Asset',
    'Settore',
    'Geografia',
    'Quantità',
    'Prezzo Eseguito (Valuta)',
    'Valuta',
    'Cambio verso EUR',
    'Prezzo Eseguito (EUR)',
    'Controvalore Lordo (EUR)',
    'Commissioni (EUR)',
    'Flusso Cassa Netto (EUR)',
    'Prezzo Medio Carico (EUR)',
    'Quantità Residua Titolo',
    'Liquidità Residua (EUR)',
    'P&L Realizzato Op. (EUR)',
    'P&L Realizzato Cumulato (EUR)',
    'Commissioni Cumulate (EUR)',
    'Origine',
    'ID Suggerimento',
    'Note',
    'ID Operazione Firestore',
  ];

  const lots = new Map<string, { quantity: number; costBasisEur: number }>();
  let runningCashEur = settings.initialCapital;
  let runningRealizedPnlEur = 0;
  let runningCommissionsEur = 0;
  const tradesByDate = new Map<string, string[]>();

  const ledgerRows: unknown[][] = [ledgerHeaders];

  sortedTx.forEach((tx, index) => {
    const symKey = normalizeSymbolKey(tx.ticker);
    const cat = catalogBySym.get(symKey);
    const grossEur = tx.quantity * tx.price * tx.fxRateToEur;
    const priceEur = tx.price * tx.fxRateToEur;
    runningCommissionsEur += tx.commission;

    let netCashFlowEur = 0;
    let realizedOpPnlEur = 0;
    let avgCostAfterOpEur = 0;
    let remainingQtyAfterOp = 0;

    if (tx.type === 'BUY') {
      const totalOutflow = grossEur + tx.commission;
      netCashFlowEur = -totalOutflow;
      runningCashEur -= totalOutflow;

      const existing = lots.get(symKey) || { quantity: 0, costBasisEur: 0 };
      existing.quantity += tx.quantity;
      existing.costBasisEur += totalOutflow;
      lots.set(symKey, existing);

      remainingQtyAfterOp = existing.quantity;
      avgCostAfterOpEur =
        existing.quantity > 0 ? existing.costBasisEur / existing.quantity : 0;
    } else {
      const existing = lots.get(symKey);
      const actualProceedsEur = grossEur - tx.commission;
      netCashFlowEur = actualProceedsEur;
      runningCashEur += actualProceedsEur;

      if (existing && existing.quantity > 1e-8) {
        const sellQty = Math.min(tx.quantity, existing.quantity);
        const avgBeforeSell = existing.costBasisEur / existing.quantity;
        const costSoldEur = existing.costBasisEur * (sellQty / existing.quantity);

        realizedOpPnlEur = actualProceedsEur - costSoldEur;
        runningRealizedPnlEur += realizedOpPnlEur;

        existing.quantity -= sellQty;
        existing.costBasisEur -= costSoldEur;

        avgCostAfterOpEur = avgBeforeSell;
        remainingQtyAfterOp = existing.quantity > 1e-8 ? existing.quantity : 0;
        if (existing.quantity <= 1e-8) {
          lots.delete(symKey);
        }
      }
    }

    const trialDay =
      trialStatus.firstBuyDate && tx.date >= trialStatus.firstBuyDate
        ? diffDaysIso(trialStatus.firstBuyDate, tx.date)
        : 0;

    const listForDate = tradesByDate.get(tx.date) || [];
    listForDate.push(
      `${tx.type} ${round4(tx.quantity)} ${tx.ticker} @ ${round4(tx.price)} ${tx.currency}`
    );
    tradesByDate.set(tx.date, listForDate);

    ledgerRows.push([
      index + 1,
      tx.date,
      extractCreatedAtIso(tx.createdAt),
      trialDay,
      tx.type === 'BUY' ? 'Acquisto (BUY)' : 'Vendita (SELL)',
      tx.ticker,
      tx.isin || '',
      tx.productName,
      ASSET_TYPE_SHORT[tx.assetType] || tx.assetType,
      cat?.sector || '',
      cat?.geography || '',
      round6(tx.quantity),
      round4(tx.price),
      tx.currency,
      round6(tx.fxRateToEur),
      round4(priceEur),
      round2(grossEur),
      round2(tx.commission),
      round2(netCashFlowEur),
      round4(avgCostAfterOpEur),
      round6(remainingQtyAfterOp),
      round2(runningCashEur),
      round2(realizedOpPnlEur),
      round2(runningRealizedPnlEur),
      round2(runningCommissionsEur),
      tx.source === 'SUGGESTION' ? 'Suggerimento Strategia' : 'Manuale',
      tx.suggestionId || '',
      tx.note || '',
      tx.id,
    ]);
  });

  if (sortedTx.length === 0) {
    ledgerRows.push([
      'Nessuna operazione di acquisto o vendita registrata alla data di esportazione.',
    ]);
  }

  // ---------------------------------------------------------------------------
  // Foglio 2: Riepilogo e Posizioni Aperte
  // ---------------------------------------------------------------------------
  const summaryRows: unknown[][] = [
    ['RIEPILOGO CONTO VIRTUALE INVESTMENT LAB'],
    ['Data / Ora Esportazione (UTC)', exportTimestampIso],
    ['Data Inizio Registrata', settings.startDate],
    [
      'Avvio Test 6 Mesi (1° Acquisto)',
      trialStatus.hasStarted && trialStatus.firstBuyDate
        ? trialStatus.firstBuyDate
        : 'In attesa del 1° acquisto',
    ],
    [
      'Avanzamento Test 6 Mesi',
      `${trialStatus.elapsedDays} / ${trialStatus.targetDays} giorni (${trialStatus.progressPct}%)`,
    ],
    ['Capitale Iniziale (EUR)', round2(settings.initialCapital)],
    ['Valore Totale Portafoglio (EUR)', round2(summary.totalPortfolioValueEur)],
    ['Valore Investito Attuale (EUR)', round2(summary.investedValueEur)],
    ['Costo di Carico Posizioni Aperte (EUR)', round2(summary.totalCostBasisEur)],
    ['Liquidità Residua (EUR)', round2(summary.cashEur)],
    ['Liquidità Residua (%)', round2(summary.cashPct)],
    ['P&L Non Realizzato (EUR)', round2(summary.unrealizedPnlEur)],
    ['P&L Non Realizzato (%)', round2(summary.unrealizedPnlPct)],
    ['P&L Realizzato (EUR)', round2(summary.realizedPnlEur)],
    ['P&L Totale Netto (EUR)', round2(summary.totalPnlEur)],
    ['P&L Totale Netto (%)', round2(summary.totalPnlPct)],
    ['Commissioni Totali Pagate (EUR)', round2(summary.totalCommissionsEur)],
    ['Numero Operazioni Totali', sortedTx.length],
    ['Numero Posizioni Aperte', summary.openPositions.length],
    [],
    ['REGOLE DI RISCHIO CONFIGURATE'],
    ['Max Singola Azione (%)', settings.maxSingleStockPct],
    ['Max Singolo ETF Broad (%)', settings.maxBroadEtfPct],
    ['Max Esposizione Settoriale (%)', settings.maxSectorPct],
    ['Liquidità Minima (%)', settings.minCashPct],
    ['Stop Loss Predefinito (%)', settings.defaultStopLossPct],
    ['Numero Minimo Posizioni', settings.minPositions],
    [
      'Commissioni Default (EUR)',
      `Azioni ${settings.commissionStock} | ETF ${settings.commissionEtf} | Obbligazioni ${settings.commissionBond} | Fondi ${settings.commissionFund}`,
    ],
    [],
    ['POSIZIONI APERTE ATTUALI'],
    [
      'Ticker',
      'ISIN',
      'Prodotto',
      'Classe Asset',
      'Valuta',
      'Quantità',
      'Prezzo Medio Carico (EUR)',
      'Costo Carico Totale (EUR)',
      'Prezzo Attuale (Valuta)',
      'Cambio EUR',
      'Prezzo Attuale (EUR)',
      'Data Prezzo',
      'Fonte Prezzo',
      'Valore Mercato (EUR)',
      'Peso (%)',
      'P&L Non Realizzato (EUR)',
      'P&L Non Realizzato (%)',
      'Ultimo Eseguito (Data)',
    ],
  ];

  if (summary.openPositions.length === 0) {
    summaryRows.push(['Nessuna posizione aperta al momento dell’esportazione.']);
  } else {
    for (const pos of summary.openPositions) {
      summaryRows.push([
        pos.ticker,
        pos.isin || '',
        pos.productName,
        ASSET_TYPE_SHORT[pos.assetType] || pos.assetType,
        pos.currency,
        round6(pos.quantity),
        round4(pos.avgCostEur),
        round2(pos.costBasisEur),
        round4(pos.currentPrice),
        round6(pos.currentFxRateToEur),
        round4(pos.currentPriceEur),
        pos.priceDate,
        pos.priceSource,
        round2(pos.marketValueEur),
        round2(pos.weightPct),
        round2(pos.unrealizedPnlEur),
        round2(pos.unrealizedPnlPct),
        pos.lastExecutionDate,
      ]);
    }
  }

  // ---------------------------------------------------------------------------
  // Foglio 3: Storico Giornaliero Portafoglio vs Benchmark
  // ---------------------------------------------------------------------------
  const recon = reconstructPortfolioHistory({
    settings,
    transactions,
    marketHistory,
    marketQuotes,
    period: 'ALL',
    eurBenchmarkTicker: 'CSSPX.MI',
  });

  const historyRows: unknown[][] = [
    [
      'Data',
      'Valore Portafoglio (EUR)',
      'Liquidità (EUR)',
      'Investito (EUR)',
      'Indice Portafoglio (Base 100)',
      'S&P 500 ^GSPC (Base 100)',
      'Benchmark EUR CSSPX.MI (Base 100)',
      'Alpha vs S&P 500 (pt%)',
      'Alpha vs CSSPX.MI (pt%)',
      'Drawdown Portafoglio (%)',
      'Operazioni del Giorno',
    ],
  ];

  let peakPortfolioEur = 0;
  for (const pt of recon.points) {
    if (pt.portfolioValueEur > peakPortfolioEur) {
      peakPortfolioEur = pt.portfolioValueEur;
    }
    const drawdownPct =
      peakPortfolioEur > 0
        ? ((pt.portfolioValueEur - peakPortfolioEur) / peakPortfolioEur) * 100
        : 0;
    const dayTrades = tradesByDate.get(pt.date)?.join(' | ') || '';

    historyRows.push([
      pt.date,
      round2(pt.portfolioValueEur),
      round2(pt.cashEur),
      round2(pt.investedEur),
      pt.portfolioBase100 !== null ? round2(pt.portfolioBase100) : '',
      pt.sp500Base100 !== null ? round2(pt.sp500Base100) : '',
      pt.eurBenchBase100 !== null ? round2(pt.eurBenchBase100) : '',
      pt.alphaVsSp500Pct !== null ? round2(pt.alphaVsSp500Pct) : '',
      pt.alphaVsEurBenchPct !== null ? round2(pt.alphaVsEurBenchPct) : '',
      round2(drawdownPct),
      dayTrades,
    ]);
  }

  if (recon.points.length === 0) {
    historyRows.push(['Nessuna serie storica giornaliera disponibile.']);
  }

  // ---------------------------------------------------------------------------
  // Foglio 4: Decisioni Strategia, Storico Allarmi e Report Archiviati
  // ---------------------------------------------------------------------------
  const auditRows: unknown[][] = [
    ['STORICO DECISIONI MOTORE DI STRATEGIA'],
    [
      'Data Decisione',
      'Stato',
      'Azione',
      'Ticker',
      'Prodotto',
      'Score (/100)',
      'Confidenza',
      'Quantità Suggerita',
      'Prezzo Rif.',
      'Importo Suggerito (EUR)',
      'Nota Decisione',
      'Motivazione Motore',
      'ID Transazione Collegata',
    ],
  ];

  const sortedDecisions = [...strategyRecords].sort(
    (a, b) => b.decidedAtMs - a.decidedAtMs
  );
  if (sortedDecisions.length === 0) {
    auditRows.push(['Nessuna decisione strategia registrata.']);
  } else {
    for (const rec of sortedDecisions) {
      auditRows.push([
        rec.decidedAtIso || rec.createdAtIso,
        rec.status === 'APPLIED'
          ? 'Applicato'
          : rec.status === 'IGNORED'
            ? 'Ignorato'
            : 'In attesa',
        STRATEGY_ACTION_LABELS[rec.action] || rec.action,
        rec.ticker,
        rec.productName,
        rec.compositeScore,
        rec.confidence,
        round6(rec.suggestedQuantity),
        round4(rec.suggestedPrice),
        round2(rec.suggestedAmountEur),
        rec.decisionNote || '',
        rec.rationale || '',
        rec.linkedTransactionId || '',
      ]);
    }
  }

  auditRows.push([]);
  auditRows.push(['STORICO ALLARMI PORTAFOGLIO']);
  auditRows.push([
    'Rilevato il',
    'Ultimo Controllo',
    'Stato',
    'Preso Visione',
    'Severità',
    'Categoria',
    'Ticker',
    'Titolo',
    'Dettaglio',
  ]);

  const sortedAlerts = [...alerts].sort(
    (a, b) => b.lastSeenAtMs - a.lastSeenAtMs
  );
  if (sortedAlerts.length === 0) {
    auditRows.push(['Nessun allarme registrato.']);
  } else {
    for (const al of sortedAlerts) {
      auditRows.push([
        al.firstDetectedAtIso,
        al.lastSeenAtIso,
        al.active ? 'Attivo' : 'Risolto',
        al.acknowledged ? 'Sì' : 'No',
        al.severity,
        ALERT_CATEGORY_LABELS[al.category] || al.category,
        al.relatedTicker || '',
        al.title,
        al.detail,
      ]);
    }
  }

  auditRows.push([]);
  auditRows.push(['REPORT PERIODICI ARCHIVIATI']);
  auditRows.push([
    'Data Generazione',
    'Tipo Report',
    'Titolo',
    'Esito',
    'Giorni Test 6M',
    'Periodo Dal',
    'Periodo Al',
    'Valore Finale (EUR)',
    'Rendimento Netto (%)',
    'S&P 500 (%)',
    'Benchmark EUR (%)',
    'Alpha vs S&P 500 (pt%)',
    'Commissioni (EUR)',
    'Max Drawdown (%)',
    'Operazioni Periodo',
  ]);

  const sortedReports = [...savedReports].sort(
    (a, b) => b.createdAtMs - a.createdAtMs
  );
  if (sortedReports.length === 0) {
    auditRows.push(['Nessun report periodico archiviato.']);
  } else {
    for (const rpt of sortedReports) {
      auditRows.push([
        rpt.createdAtIso,
        REPORT_TYPE_LABELS[rpt.reportType] || rpt.reportType,
        rpt.title,
        REPORT_VERDICT_LABELS[rpt.verdictStatus] || rpt.verdictStatus,
        rpt.elapsedTestDays,
        rpt.periodStartDate,
        rpt.periodEndDate,
        round2(rpt.endingValueEur),
        round2(rpt.netReturnPct),
        rpt.sp500ReturnPct !== null ? round2(rpt.sp500ReturnPct) : '',
        rpt.eurBenchReturnPct !== null ? round2(rpt.eurBenchReturnPct) : '',
        rpt.alphaVsSp500Pct !== null ? round2(rpt.alphaVsSp500Pct) : '',
        round2(rpt.totalCommissionsEur),
        round2(rpt.maxDrawdownPct),
        rpt.tradesCount,
      ]);
    }
  }

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, buildSheetFromRows(ledgerRows), 'Log Operazioni');
  XLSX.utils.book_append_sheet(
    wb,
    buildSheetFromRows(summaryRows),
    'Riepilogo e Posizioni'
  );
  XLSX.utils.book_append_sheet(
    wb,
    buildSheetFromRows(historyRows),
    'Storico Giornaliero'
  );
  XLSX.utils.book_append_sheet(
    wb,
    buildSheetFromRows(auditRows),
    'Strategia Allarmi Report'
  );

  const fileName = `InvestmentLab_Log_Portafoglio_${today}.xlsx`;
  const arrayBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  const blob = new Blob([arrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  return { fileName, rowsExported: sortedTx.length };
}

export interface ExportCryptoExcelParams {
  settings: CryptoPortfolioSettings;
  summary: CryptoPortfolioSummary;
  transactions: CryptoTransaction[];
  catalog: CryptoAsset[];
  quotes: CryptoQuote[];
  historySeries: CryptoHistorySeries[];
  strategyRecords: CryptoStrategySuggestionRecord[];
  savedReports: PortfolioReportRecord[];
}

export function exportCryptoPortfolioToExcel(
  params: ExportCryptoExcelParams
): { fileName: string; rowsExported: number } {
  const {
    settings,
    summary,
    transactions,
    catalog,
    quotes,
    historySeries,
    strategyRecords,
    savedReports,
  } = params;

  const today = getTodayIsoDate();
  const exportTimestampIso = new Date().toISOString();
  const sortedTx = sortCryptoTransactionsChronologically(transactions);

  const catalogBySym = new Map<string, CryptoAsset>();
  for (const item of catalog) {
    catalogBySym.set(normalizeCryptoSymbol(item.symbol), item);
  }

  // Sheet 1: Log Operazioni Cripto
  const ledgerHeaders = [
    'N. Seq',
    'Data Operazione',
    'Ora Registrazione (UTC)',
    'Tipo',
    'Simbolo',
    'Codice',
    'Nome Asset',
    'Categoria',
    'Quantità',
    'Prezzo (Valuta)',
    'Valuta',
    'Cambio EUR',
    'Prezzo (EUR)',
    'Controvalore Lordo (EUR)',
    'Fee Simulate (EUR)',
    'Flusso Cassa Netto (EUR)',
    'Prezzo Medio Carico (EUR)',
    'Quantità Residua',
    'Liquidità EUR Residua',
    'P&L Realizzato Op. (EUR)',
    'P&L Realizzato Cumulato (EUR)',
    'Fee Cumulate (EUR)',
    'Origine',
    'ID Suggerimento',
    'Note',
    'ID Firestore',
  ];

  const lots = new Map<string, { quantity: number; costBasisEur: number }>();
  let runningCashEur = settings.initialCapital;
  let runningRealizedPnlEur = 0;
  let runningFeesEur = 0;
  const tradesByDate = new Map<string, string[]>();

  const ledgerRows: unknown[][] = [ledgerHeaders];

  sortedTx.forEach((tx, index) => {
    const symKey = normalizeCryptoSymbol(tx.symbol);
    const cat = catalogBySym.get(symKey);
    const priceEur = tx.price * tx.fxRateToEur;
    const grossEur = tx.quantity * priceEur;
    runningFeesEur += tx.feeEur;

    let netCashFlowEur = 0;
    let realizedOpPnlEur = 0;
    let avgCostAfterOpEur = 0;
    let remainingQtyAfterOp = 0;

    if (tx.type === 'BUY') {
      const totalOutflow = grossEur + tx.feeEur;
      netCashFlowEur = -totalOutflow;
      runningCashEur -= totalOutflow;

      const existing = lots.get(symKey) || { quantity: 0, costBasisEur: 0 };
      existing.quantity += tx.quantity;
      existing.costBasisEur += totalOutflow;
      lots.set(symKey, existing);

      remainingQtyAfterOp = existing.quantity;
      avgCostAfterOpEur =
        existing.quantity > 0 ? existing.costBasisEur / existing.quantity : 0;
    } else {
      const existing = lots.get(symKey);
      const actualProceedsEur = grossEur - tx.feeEur;
      netCashFlowEur = actualProceedsEur;
      runningCashEur += actualProceedsEur;

      if (existing && existing.quantity > 1e-9) {
        const sellQty = Math.min(tx.quantity, existing.quantity);
        const avgBeforeSell = existing.costBasisEur / existing.quantity;
        const costSoldEur = existing.costBasisEur * (sellQty / existing.quantity);

        realizedOpPnlEur = actualProceedsEur - costSoldEur;
        runningRealizedPnlEur += realizedOpPnlEur;

        existing.quantity -= sellQty;
        existing.costBasisEur -= costSoldEur;

        avgCostAfterOpEur = avgBeforeSell;
        remainingQtyAfterOp = existing.quantity > 1e-9 ? existing.quantity : 0;
        if (existing.quantity <= 1e-9) lots.delete(symKey);
      }
    }

    const listForDate = tradesByDate.get(tx.date) || [];
    listForDate.push(
      `${tx.type} ${Number(tx.quantity.toFixed(6))} ${normalizeCryptoBaseCode(tx.baseCode || tx.symbol)} @ ${round4(priceEur)} EUR`
    );
    tradesByDate.set(tx.date, listForDate);

    ledgerRows.push([
      index + 1,
      tx.date,
      extractCreatedAtIso(tx.createdAt),
      tx.type === 'BUY' ? 'Acquisto (BUY)' : 'Vendita (SELL)',
      tx.symbol,
      tx.baseCode,
      tx.assetName,
      CRYPTO_CATEGORY_LABELS[cat?.category || tx.category] || tx.category,
      Number(tx.quantity.toFixed(8)),
      round4(tx.price),
      tx.currency,
      round6(tx.fxRateToEur),
      round4(priceEur),
      round2(grossEur),
      round2(tx.feeEur),
      round2(netCashFlowEur),
      round4(avgCostAfterOpEur),
      Number(remainingQtyAfterOp.toFixed(8)),
      round2(runningCashEur),
      round2(realizedOpPnlEur),
      round2(runningRealizedPnlEur),
      round2(runningFeesEur),
      tx.source === 'SUGGESTION' ? 'Suggerimento Strategia Cripto' : 'Manuale',
      tx.suggestionId || '',
      tx.note || '',
      tx.id,
    ]);
  });

  if (sortedTx.length === 0) {
    ledgerRows.push(['Nessuna operazione cripto registrata alla data di esportazione.']);
  }

  // Sheet 2: Riepilogo e Posizioni Cripto
  const summaryRows: unknown[][] = [
    ['RIEPILOGO COMPARTIMENTO CRIPTOVALUTE (CONTO 24/7 SEPARATO)'],
    ['Data / Ora Esportazione (UTC)', exportTimestampIso],
    ['Data Inizio Conto Cripto', settings.startDate],
    ['Capitale Iniziale (EUR)', round2(settings.initialCapital)],
    ['Valore Totale Conto Cripto (EUR)', round2(summary.totalPortfolioValueEur)],
    ['Valore Posizioni Cripto Non-Stable (EUR)', round2(summary.investedValueEur)],
    ['Liquidità Totale EUR + Stablecoin (EUR)', round2(summary.totalLiquidityEur)],
    ['Liquidità Totale (%)', round2(summary.liquidityPct)],
    ['Cassa EUR Pura (EUR)', round2(summary.cashEur)],
    ['Stablecoin in Liquidità (EUR)', round2(summary.stablecoinsEur)],
    ['Quota Core BTC + ETH su Investito (%)', round2(summary.btcEthCorePct)],
    ['Quota Altcoin su Investito (%)', round2(summary.altcoinPct)],
    ['P&L Non Realizzato (EUR)', round2(summary.unrealizedPnlEur)],
    ['P&L Realizzato (EUR)', round2(summary.realizedPnlEur)],
    ['P&L Totale Netto Fee (EUR)', round2(summary.totalPnlEur)],
    ['P&L Totale Netto Fee (%)', round2(summary.totalPnlPct)],
    ['Fee Simulate Totali (EUR)', round2(summary.totalFeesEur)],
    ['Numero Operazioni Cripto', sortedTx.length],
    ['Numero Posizioni Aperte', summary.openPositions.length],
    [],
    ['REGOLE DI RISCHIO CRIPTO CONFIGURATE'],
    ['Profilo Rischio', settings.riskProfile],
    ['Fee & Spread Simulati (%)', settings.tradingFeePct],
    ['Max Singolo Asset (%)', settings.maxSingleAssetPct],
    ['Min Quota Core BTC+ETH (%)', settings.minBtcEthCorePct],
    ['Min Liquidità EUR + Stable (%)', settings.minStableCashPct],
    ['Stop-Loss Predefinito (%)', settings.defaultStopLossPct],
    ['Take-Profit Indicativo (%)', settings.defaultTakeProfitPct],
    ['Posizioni Minime Non-Stable', settings.minPositions],
    [],
    ['POSIZIONI CRIPTO APERTE'],
    [
      'Simbolo',
      'Codice',
      'Asset',
      'Categoria',
      'Quantità',
      'Prezzo Medio Carico (EUR)',
      'Costo Carico (EUR)',
      'Prezzo Attuale (EUR)',
      'Valore Mercato (EUR)',
      'Peso Conto (%)',
      'P&L Non Realizzato (EUR)',
      'P&L Non Realizzato (%)',
      'Var. 24h (%)',
      'Fonte Prezzo',
    ],
  ];

  if (summary.openPositions.length === 0) {
    summaryRows.push(['Nessuna posizione cripto aperta al momento dell’esportazione.']);
  } else {
    for (const pos of summary.openPositions) {
      summaryRows.push([
        pos.symbolKey,
        pos.baseCode,
        pos.assetName,
        CRYPTO_CATEGORY_LABELS[pos.category] || pos.category,
        Number(pos.quantity.toFixed(8)),
        round4(pos.avgCostEur),
        round2(pos.costBasisEur),
        round4(pos.currentPriceEur),
        round2(pos.marketValueEur),
        round2(pos.weightPct),
        round2(pos.unrealizedPnlEur),
        round2(pos.unrealizedPnlPct),
        pos.change24hPct !== null && pos.change24hPct !== undefined ? round2(pos.change24hPct) : '',
        pos.provider || 'Cache',
      ]);
    }
  }

  // Sheet 3: Storico 24/7 vs BTC
  const curve = buildCryptoPortfolioCurve({
    settings,
    transactions,
    historySeries,
    quotes,
  });
  const historyRows: unknown[][] = [
    [
      'Data (24/7)',
      'Valore Conto Cripto (EUR)',
      'Indice Conto Cripto (Base 100)',
      'BTC-EUR (Base 100)',
      'Drawdown (%)',
      'Operazioni del Giorno',
    ],
  ];

  let peakEur = 0;
  for (const pt of curve) {
    if (pt.portfolioEur > peakEur) peakEur = pt.portfolioEur;
    const dd = peakEur > 0 ? ((pt.portfolioEur - peakEur) / peakEur) * 100 : 0;
    historyRows.push([
      pt.date,
      round2(pt.portfolioEur),
      round2(pt.portfolioBase100),
      pt.btcBase100 !== null ? round2(pt.btcBase100) : '',
      round2(dd),
      tradesByDate.get(pt.date)?.join(' | ') || '',
    ]);
  }
  if (curve.length === 0) {
    historyRows.push(['Nessuna serie storica cripto disponibile.']);
  }

  // Sheet 4: Strategia e Report Cripto
  const auditRows: unknown[][] = [
    ['STORICO DECISIONI STRATEGIA CRIPTO'],
    [
      'Data Decisione',
      'Stato',
      'Azione',
      'Codice',
      'Asset',
      'Score (/100)',
      'Confidenza',
      'Quantità Suggerita',
      'Prezzo Rif. (EUR)',
      'Importo (EUR)',
      'Nota Decisione',
      'Motivazione Motore',
    ],
  ];

  const sortedDecisions = [...strategyRecords].sort(
    (a, b) => (b.decidedAtMs || b.createdAtMs) - (a.decidedAtMs || a.createdAtMs)
  );
  if (sortedDecisions.length === 0) {
    auditRows.push(['Nessuna decisione strategia cripto registrata.']);
  } else {
    for (const rec of sortedDecisions) {
      auditRows.push([
        rec.decidedAtIso || rec.createdAtIso,
        rec.status === 'APPLIED' ? 'Applicato' : rec.status === 'IGNORED' ? 'Ignorato' : 'In attesa',
        rec.action,
        rec.baseCode,
        rec.assetName,
        rec.compositeScore,
        rec.confidence,
        Number(rec.suggestedQuantity.toFixed(8)),
        round4(rec.suggestedPriceEur),
        round2(rec.suggestedAmountEur),
        rec.decisionNote || '',
        rec.rationale || '',
      ]);
    }
  }

  const cryptoReports = savedReports
    .filter((r) => r.portfolioId === 'crypto')
    .sort((a, b) => b.createdAtMs - a.createdAtMs);
  auditRows.push([]);
  auditRows.push(['REPORT CRIPTO ARCHIVIATI']);
  auditRows.push([
    'Data Generazione',
    'Tipo Report',
    'Titolo',
    'Esito',
    'Periodo Dal',
    'Periodo Al',
    'Valore Finale (EUR)',
    'Rendimento Netto (%)',
    'BTC-EUR (%)',
    'ETH-EUR (%)',
    'Alpha vs BTC (pt%)',
    'Fee (EUR)',
    'Max Drawdown (%)',
  ]);
  if (cryptoReports.length === 0) {
    auditRows.push(['Nessun report cripto archiviato.']);
  } else {
    for (const rpt of cryptoReports) {
      auditRows.push([
        rpt.createdAtIso,
        REPORT_TYPE_LABELS[rpt.reportType as PortfolioReportType] || rpt.reportType,
        rpt.title,
        REPORT_VERDICT_LABELS[rpt.verdictStatus] || rpt.verdictStatus,
        rpt.periodStartDate,
        rpt.periodEndDate,
        round2(rpt.endingValueEur),
        round2(rpt.netReturnPct),
        rpt.eurBenchReturnPct !== null ? round2(rpt.eurBenchReturnPct) : '',
        rpt.sp500ReturnPct !== null ? round2(rpt.sp500ReturnPct) : '',
        rpt.alphaVsSp500Pct !== null ? round2(rpt.alphaVsSp500Pct) : '',
        round2(rpt.totalCommissionsEur),
        round2(rpt.maxDrawdownPct),
      ]);
    }
  }

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, buildSheetFromRows(ledgerRows), 'Log Operazioni Cripto');
  XLSX.utils.book_append_sheet(wb, buildSheetFromRows(summaryRows), 'Riepilogo e Posizioni');
  XLSX.utils.book_append_sheet(wb, buildSheetFromRows(historyRows), 'Storico 24-7 vs BTC');
  XLSX.utils.book_append_sheet(wb, buildSheetFromRows(auditRows), 'Strategia e Report Cripto');

  const fileName = `InvestmentLab_Crypto_Portafoglio_${today}.xlsx`;
  const arrayBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  const blob = new Blob([arrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  return { fileName, rowsExported: sortedTx.length };
}
