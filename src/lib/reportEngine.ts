import {
  buildCryptoPortfolioCurve,
  sortCryptoTransactionsChronologically,
} from './cryptoEngine';
import { reconstructPortfolioHistory } from './historyEngine';
import {
  formatDateIt,
  formatEur,
  formatNumber,
  formatPct,
  getSixMonthTrialStatus,
  getTodayIsoDate,
  SIX_MONTH_TRIAL_DAYS,
  sortTransactionsChronologically,
} from './portfolioEngine';
import {
  CRYPTO_CYCLE_LABELS,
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
  CatalogProduct,
  MACRO_REGIME_LABELS,
  MacroContext,
  MarketHistorySeries,
  MarketOperatorSnapshot,
  MarketQuote,
  PortfolioAlertRecord,
  PortfolioExposureSummary,
  PortfolioReportDraft,
  PortfolioReportType,
  PortfolioReportVerdict,
  PortfolioSettings,
  PortfolioSummary,
  REPORT_TYPE_LABELS,
  REPORT_VERDICT_LABELS,
  ReportPositionAttribution,
  ReportRiskCheckRow,
  StrategySuggestionRecord,
  Transaction,
} from '../types/portfolio';

const TARGET_TEST_DAYS = SIX_MONTH_TRIAL_DAYS;

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map((v) => parseInt(v, 10));
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function generatePortfolioReportDraft(params: {
  reportType: PortfolioReportType;
  eurBenchmarkTicker: 'CSSPX.MI' | 'SWDA.MI';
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
  operators: MarketOperatorSnapshot[];
}): PortfolioReportDraft {
  const {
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
    operators,
  } = params;

  const today = getTodayIsoDate();
  const trialStatus = getSixMonthTrialStatus(transactions, settings, today);
  const testStartDate = trialStatus.startDate || today;
  const elapsedTestDays = trialStatus.elapsedDays;
  const testProgressPct = trialStatus.progressPct;
  const isSixMonthComplete = trialStatus.isComplete;

  const historyPeriod =
    reportType === 'WEEKLY' ? '1W' : reportType === 'MONTHLY' ? '1M' : 'ALL';

  const recon = reconstructPortfolioHistory({
    settings,
    transactions,
    marketHistory,
    marketQuotes,
    period: historyPeriod,
    eurBenchmarkTicker,
  });

  const periodStartDate =
    reportType === 'WEEKLY'
      ? shiftIsoDate(today, -7) > testStartDate
        ? shiftIsoDate(today, -7)
        : testStartDate
      : reportType === 'MONTHLY'
        ? shiftIsoDate(today, -30) > testStartDate
          ? shiftIsoDate(today, -30)
          : testStartDate
        : recon.portfolioStartDate || testStartDate;

  const periodEndDate = today;

  const portfolioPoints = recon.points.filter(
    (p) => p.portfolioValueEur !== null && p.date >= periodStartDate
  );

  const startingValueEur =
    reportType === 'SIX_MONTH_FINAL'
      ? settings.initialCapital
      : portfolioPoints[0]?.portfolioValueEur ?? summary.totalPortfolioValueEur;

  const endingValueEur = summary.totalPortfolioValueEur;

  const portfolioComp = recon.comparisonRows.find((r) => r.id === 'portfolio');
  const sp500Comp = recon.comparisonRows.find((r) => r.id === 'sp500');
  const eurBenchComp = recon.comparisonRows.find((r) => r.id === 'eurBench');

  const computedNetReturnPct =
    reportType === 'SIX_MONTH_FINAL' && settings.initialCapital > 0
      ? ((endingValueEur - settings.initialCapital) / settings.initialCapital) * 100
      : portfolioComp?.returnPct ??
        (startingValueEur > 0
          ? ((endingValueEur - startingValueEur) / startingValueEur) * 100
          : 0);

  const periodTx = sortTransactionsChronologically(transactions).filter(
    (tx) => tx.date >= periodStartDate && tx.date <= periodEndDate
  );

  const periodCommissionsEur =
    reportType === 'SIX_MONTH_FINAL'
      ? summary.totalCommissionsEur
      : periodTx.reduce((s, tx) => s + tx.commission, 0);

  const netPnlEur =
    reportType === 'SIX_MONTH_FINAL'
      ? summary.totalPnlEur
      : endingValueEur - startingValueEur;

  const commissionImpactPct =
    startingValueEur > 0 ? (periodCommissionsEur / startingValueEur) * 100 : 0;
  const grossReturnPct = computedNetReturnPct + commissionImpactPct;

  const sp500ReturnPct =
    sp500Comp?.returnPct !== null && sp500Comp?.returnPct !== undefined
      ? Number(sp500Comp.returnPct.toFixed(2))
      : null;

  const eurBenchReturnPct =
    eurBenchComp?.returnPct !== null && eurBenchComp?.returnPct !== undefined
      ? Number(eurBenchComp.returnPct.toFixed(2))
      : null;

  const alphaVsSp500Pct =
    sp500ReturnPct !== null
      ? Number((computedNetReturnPct - sp500ReturnPct).toFixed(2))
      : null;
  const alphaVsEurBenchPct =
    eurBenchReturnPct !== null
      ? Number((computedNetReturnPct - eurBenchReturnPct).toFixed(2))
      : null;

  const maxDrawdownPct = Math.min(
    0,
    Number((portfolioComp?.maxDrawdownPct ?? 0).toFixed(2))
  );
  const sp500MaxDrawdownPct =
    sp500Comp?.maxDrawdownPct !== null && sp500Comp?.maxDrawdownPct !== undefined
      ? Number(sp500Comp.maxDrawdownPct.toFixed(2))
      : null;

  const volatilityPct =
    portfolioComp?.volatilityPct !== null && portfolioComp?.volatilityPct !== undefined
      ? Number(portfolioComp.volatilityPct.toFixed(2))
      : null;

  const sharpeRatio =
    portfolioComp?.sharpeRatio !== null && portfolioComp?.sharpeRatio !== undefined
      ? Number(portfolioComp.sharpeRatio.toFixed(2))
      : null;

  // Risk checks against PortfolioSettings rules
  const maxSingleStockWeight = summary.openPositions
    .filter((p) => p.assetType === 'AZIONE')
    .reduce((m, p) => Math.max(m, p.weightPct), 0);
  const maxBroadEtfWeight = summary.openPositions
    .filter((p) => {
      const cat = catalog.find(
        (c) => c.ticker.toUpperCase() === p.ticker.toUpperCase()
      );
      return Boolean(cat?.broadDiversified);
    })
    .reduce((m, p) => Math.max(m, p.weightPct), 0);
  const maxSectorWeight = exposures.sectorExposures.reduce(
    (m, s) => Math.max(m, s.weightPct),
    0
  );

  const riskChecks: ReportRiskCheckRow[] = [
    {
      label: 'Liquidità minima disponibile',
      passed: summary.cashPct >= settings.minCashPct - 0.01,
      actualText: `${formatNumber(summary.cashPct, 1)}% (${formatEur(summary.cashEur)})`,
      targetText: `>= ${settings.minCashPct}%`,
    },
    {
      label: 'Numero minimo posizioni aperte',
      passed:
        summary.openPositions.length === 0 ||
        summary.openPositions.length >= settings.minPositions,
      actualText: `${summary.openPositions.length} posizioni`,
      targetText: `>= ${settings.minPositions} (a regime)`,
    },
    {
      label: 'Concentrazione max singola azione',
      passed: maxSingleStockWeight <= settings.maxSingleStockPct + 0.01,
      actualText: `${formatNumber(maxSingleStockWeight, 1)}%`,
      targetText: `<= ${settings.maxSingleStockPct}%`,
    },
    {
      label: 'Peso max ETF ampio diversificato',
      passed: maxBroadEtfWeight <= settings.maxBroadEtfPct + 0.01,
      actualText: `${formatNumber(maxBroadEtfWeight, 1)}%`,
      targetText: `<= ${settings.maxBroadEtfPct}%`,
    },
    {
      label: 'Concentrazione max singolo settore',
      passed: maxSectorWeight <= settings.maxSectorPct + 0.01,
      actualText: `${formatNumber(maxSectorWeight, 1)}%`,
      targetText: `<= ${settings.maxSectorPct}%`,
    },
  ];

  const riskChecksPassed = riskChecks.filter((r) => r.passed).length;
  const riskChecksTotal = riskChecks.length;

  const sortedByPnl = [...summary.openPositions].sort(
    (a, b) => b.unrealizedPnlEur - a.unrealizedPnlEur
  );
  const topContributors: ReportPositionAttribution[] = sortedByPnl
    .filter((p) => p.unrealizedPnlEur >= 0)
    .slice(0, 4)
    .map((p) => ({
      symbolKey: p.symbolKey,
      ticker: p.ticker,
      productName: p.productName,
      weightPct: p.weightPct,
      marketValueEur: p.marketValueEur,
      unrealizedPnlEur: p.unrealizedPnlEur,
      unrealizedPnlPct: p.unrealizedPnlPct,
    }));

  const laggingPositions: ReportPositionAttribution[] = [...sortedByPnl]
    .reverse()
    .filter((p) => p.unrealizedPnlEur < 0)
    .slice(0, 4)
    .map((p) => ({
      symbolKey: p.symbolKey,
      ticker: p.ticker,
      productName: p.productName,
      weightPct: p.weightPct,
      marketValueEur: p.marketValueEur,
      unrealizedPnlEur: p.unrealizedPnlEur,
      unrealizedPnlPct: p.unrealizedPnlPct,
    }));

  const appliedSuggestionsCount = strategyRecords.filter(
    (r) => r.status === 'APPLIED'
  ).length;
  const ignoredSuggestionsCount = strategyRecords.filter(
    (r) => r.status === 'IGNORED'
  ).length;
  const pendingSuggestionsCount = strategyRecords.filter(
    (r) => r.status === 'PENDING'
  ).length;
  const activeAlertsCount = alerts.filter((a) => a.active).length;

  const buyTradesCount = periodTx.filter((t) => t.type === 'BUY').length;
  const sellTradesCount = periodTx.filter((t) => t.type === 'SELL').length;

  let verdictStatus: PortfolioReportVerdict = 'NEUTRALE';
  if (reportType === 'SIX_MONTH_FINAL' && !isSixMonthComplete) {
    verdictStatus = 'IN_CORSO';
  } else if (
    computedNetReturnPct > 0 &&
    riskChecksPassed >= 4 &&
    (alphaVsEurBenchPct === null || alphaVsEurBenchPct >= -1)
  ) {
    verdictStatus = 'POSITIVO';
  } else if (
    computedNetReturnPct < -3 ||
    riskChecksPassed <= 2 ||
    (alphaVsEurBenchPct !== null && alphaVsEurBenchPct < -4)
  ) {
    verdictStatus = 'DA_OTTIMIZZARE';
  } else {
    verdictStatus = 'NEUTRALE';
  }

  const periodLabel = REPORT_TYPE_LABELS[reportType];
  const title =
    reportType === 'SIX_MONTH_FINAL'
      ? `Valutazione Test 6 Mesi (${formatDateIt(periodStartDate)} – ${formatDateIt(periodEndDate)})`
      : `${periodLabel} (${formatDateIt(periodStartDate)} – ${formatDateIt(periodEndDate)})`;

  const operatorHighlights = operators
    .filter((o) => o.coverageStatus === 'OK' || o.coverageStatus === 'LIMITED')
    .slice(0, 3)
    .map((o) => {
      const instTxt =
        o.institutionsPercentHeld !== null
          ? `${formatNumber(o.institutionsPercentHeld, 1)}% istituzionale`
          : 'istituzionali n.d.';
      const insTxt =
        o.netInsiderBuysCount !== null && o.netInsiderSellsCount !== null
          ? `insider ${o.netInsiderBuysCount} acq. / ${o.netInsiderSellsCount} vend.`
          : 'insider n.d.';
      return `Operatori ${o.symbolKey}: ${instTxt}, ${insTxt}.`;
    });

  const highlights: string[] = [
    `Valore finale ${formatEur(endingValueEur)} (${formatPct(computedNetReturnPct)} netto su capitale di riferimento ${formatEur(startingValueEur)}).`,
    sp500ReturnPct !== null
      ? `Confronto S&P 500 (^GSPC): benchmark ${formatPct(sp500ReturnPct)} | Differenziale ${formatPct(alphaVsSp500Pct || 0)} pt.`
      : 'Storico S&P 500 (^GSPC) non ancora completo per il periodo selezionato.',
    eurBenchReturnPct !== null
      ? `Benchmark EUR (${eurBenchmarkTicker}): ${formatPct(eurBenchReturnPct)} | Differenziale ${formatPct(alphaVsEurBenchPct || 0)} pt.`
      : `Storico ${eurBenchmarkTicker} non ancora sincronizzato per il periodo.`,
    `Commissioni registrate nel periodo: ${formatEur(periodCommissionsEur)} (${formatNumber(commissionImpactPct, 2)}% del capitale iniziale) su ${periodTx.length} operazioni.`,
    `Max drawdown nel periodo: ${formatPct(maxDrawdownPct)}${sp500MaxDrawdownPct !== null ? ` (vs S&P 500 ${formatPct(sp500MaxDrawdownPct)})` : ''}.`,
    `Disciplina regole di rischio: ${riskChecksPassed}/${riskChecksTotal} verifiche rispettate; liquidità residua ${formatNumber(summary.cashPct, 1)}%.`,
    ...operatorHighlights,
  ]
    .slice(0, 10)
    .map((h) => h.slice(0, 260));

  const actionItems: string[] = [];
  if (reportType === 'SIX_MONTH_FINAL' && !trialStatus.hasStarted) {
    actionItems.push(
      'Test a 6 mesi non ancora avviato (0 / 180 giorni): il conteggio inizierà automaticamente dalla data del primo acquisto.'
    );
  } else if (reportType === 'SIX_MONTH_FINAL' && !isSixMonthComplete) {
    actionItems.push(
      `Test a 6 mesi al giorno ${elapsedTestDays} di ${TARGET_TEST_DAYS} (${testProgressPct}%): mancano ${Math.max(0, TARGET_TEST_DAYS - elapsedTestDays)} giorni al bilancio conclusivo completo.`
    );
  }
  for (const rc of riskChecks) {
    if (!rc.passed) {
      actionItems.push(`Allineare "${rc.label}": attuale ${rc.actualText}, soglia ${rc.targetText}.`);
    }
  }
  if (activeAlertsCount > 0) {
    actionItems.push(
      `Verificare i ${activeAlertsCount} allarmi attivi nella sezione Macro & Allarmi (stop loss, concentrazione o eventi imminenti).`
    );
  }
  if (summary.openPositions.length === 0) {
    actionItems.push(
      'Portafoglio interamente liquido: valutare l’avvio progressivo delle prime posizioni secondo il piano della Strategia o un nuovo Backtest.'
    );
  } else if (periodCommissionsEur > 0 && commissionImpactPct > 0.5) {
    actionItems.push(
      `L'incidenza commissionale (${formatNumber(commissionImpactPct, 2)}%) supera lo 0,5%: privilegiare ordini di importo adeguato ed evitare rotazione frequente.`
    );
  }
  if (pendingSuggestionsCount > 0) {
    actionItems.push(
      `Esaminare i ${pendingSuggestionsCount} suggerimenti pendenti in Strategia (storico decisioni: ${appliedSuggestionsCount} applicati, ${ignoredSuggestionsCount} ignorati).`
    );
  }
  if (actionItems.length === 0) {
    actionItems.push(
      'Assetto disciplinato e coerente con i parametri di rischio configurati: mantenere il monitoraggio periodico.'
    );
  }

  const macroPhrase = macroContext
    ? ` Regime macro rilevato: ${MACRO_REGIME_LABELS[macroContext.regimeLabel]} (rischio geo ${macroContext.geopoliticalRisk.toLowerCase()}).`
    : '';

  const executiveSummary = (
    reportType === 'SIX_MONTH_FINAL'
      ? `${
          !trialStatus.hasStarted
            ? 'Test semestrale in attesa del primo acquisto (0/180 giorni)'
            : isSixMonthComplete
              ? 'Bilancio conclusivo a 6 mesi completato'
              : `Avanzamento test semestrale (${elapsedTestDays}/180 giorni)`
        }: valore portafoglio ${formatEur(endingValueEur)} rispetto a ${formatEur(settings.initialCapital)} iniziali (${formatPct(computedNetReturnPct)} netto dopo ${formatEur(periodCommissionsEur)} di commissioni). ` +
        `${alphaVsEurBenchPct !== null ? `Scarto vs ${eurBenchmarkTicker}: ${formatPct(alphaVsEurBenchPct)}. ` : ''}` +
        `Disciplina rischio: ${riskChecksPassed}/${riskChecksTotal} regole rispettate.${macroPhrase}`
      : `Sintesi ${periodLabel.toLowerCase()} (${formatDateIt(periodStartDate)} – ${formatDateIt(periodEndDate)}): portafoglio a ${formatEur(endingValueEur)} (${formatPct(computedNetReturnPct)} netto su ${periodTx.length} operazioni e ${formatEur(periodCommissionsEur)} di commissioni). ` +
        `Verifiche di rischio rispettate ${riskChecksPassed}/${riskChecksTotal}, liquidità al ${formatNumber(summary.cashPct, 1)}%.${macroPhrase}`
  ).slice(0, 1500);

  const mdLines: string[] = [
    `# ${title}`,
    `- Generato il: ${formatDateIt(today)}`,
    `- Esito sintetico: **${REPORT_VERDICT_LABELS[verdictStatus]}**`,
    trialStatus.hasStarted
      ? `- Avanzamento test 6 mesi (avvio ${formatDateIt(testStartDate)}): giorno ${elapsedTestDays} / ${TARGET_TEST_DAYS} (${testProgressPct}%)`
      : `- Avanzamento test 6 mesi: in attesa del primo acquisto (0 / ${TARGET_TEST_DAYS} giorni · 0%)`,
    '',
    '## Sintesi Esecutiva',
    executiveSummary,
    '',
    '## Metriche Principali vs Benchmark',
    `- Valore iniziale periodo: ${formatEur(startingValueEur)} | Valore attuale: ${formatEur(endingValueEur)}`,
    `- Rendimento netto (dopo commissioni): ${formatPct(computedNetReturnPct)} | Rendimento lordo stimato: ${formatPct(grossReturnPct)}`,
    `- Commissioni periodo: ${formatEur(periodCommissionsEur)} (${formatNumber(commissionImpactPct, 2)}%)`,
    `- S&P 500 (^GSPC): ${sp500ReturnPct !== null ? formatPct(sp500ReturnPct) : 'n.d.'} | Alpha: ${alphaVsSp500Pct !== null ? formatPct(alphaVsSp500Pct) : 'n.d.'}`,
    `- Benchmark EUR (${eurBenchmarkTicker}): ${eurBenchReturnPct !== null ? formatPct(eurBenchReturnPct) : 'n.d.'} | Alpha EUR: ${alphaVsEurBenchPct !== null ? formatPct(alphaVsEurBenchPct) : 'n.d.'}`,
    `- Max Drawdown: ${formatPct(maxDrawdownPct)}${volatilityPct !== null ? ` | Volatilità ann.: ${formatNumber(volatilityPct, 1)}%` : ''}${sharpeRatio !== null ? ` | Sharpe: ${formatNumber(sharpeRatio, 2)}` : ''}`,
    '',
    '## Disciplina e Regole di Rischio',
    ...riskChecks.map(
      (rc) => `- [${rc.passed ? 'OK' : 'ATTENZIONE'}] ${rc.label}: ${rc.actualText} (target ${rc.targetText})`
    ),
    '',
    '## Principali Punti Rilevati',
    ...highlights.map((h) => `- ${h}`),
    '',
    '## Azioni Consigliate & Conclusioni',
    ...actionItems.slice(0, 8).map((a) => `- ${a}`),
    '',
    '---',
    '*Strumento educativo e di simulazione virtuale, non costituisce consulenza finanziaria.*',
  ];

  return {
    portfolioId: 'titoli',
    title,
    reportType,
    verdictStatus,
    periodStartDate,
    periodEndDate,
    elapsedTestDays,
    targetTestDays: TARGET_TEST_DAYS,
    testProgressPct,
    isSixMonthComplete,
    startingValueEur: Number(startingValueEur.toFixed(2)),
    endingValueEur: Number(endingValueEur.toFixed(2)),
    netPnlEur: Number(netPnlEur.toFixed(2)),
    netReturnPct: Number(computedNetReturnPct.toFixed(2)),
    grossReturnPct: Number(grossReturnPct.toFixed(2)),
    sp500ReturnPct,
    eurBenchReturnPct,
    eurBenchmarkTicker,
    alphaVsSp500Pct,
    alphaVsEurBenchPct,
    totalCommissionsEur: Number(periodCommissionsEur.toFixed(2)),
    commissionImpactPct: Number(commissionImpactPct.toFixed(2)),
    maxDrawdownPct,
    sp500MaxDrawdownPct,
    volatilityPct,
    sharpeRatio,
    tradesCount: periodTx.length,
    buyTradesCount,
    sellTradesCount,
    openPositionsCount: summary.openPositions.length,
    cashEur: Number(summary.cashEur.toFixed(2)),
    cashPct: Number(summary.cashPct.toFixed(2)),
    appliedSuggestionsCount,
    ignoredSuggestionsCount,
    pendingSuggestionsCount,
    activeAlertsCount,
    riskChecks,
    riskChecksPassed,
    riskChecksTotal,
    topContributors,
    laggingPositions,
    executiveSummary,
    highlights,
    actionItems: actionItems.slice(0, 8),
    markdownBody: mdLines.join('\n').slice(0, 16000),
  };
}

function diffIsoDays(fromIso: string, toIso: string): number {
  const fromMs = Date.parse(`${fromIso}T00:00:00Z`);
  const toMs = Date.parse(`${toIso}T00:00:00Z`);
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs) || toMs < fromMs) return 0;
  return Math.floor((toMs - fromMs) / 86_400_000);
}

function computeBenchmarkReturnOnPeriod(
  historySeries: CryptoHistorySeries[],
  quotes: CryptoQuote[],
  symbol: string,
  fromDate: string
): number | null {
  const series = historySeries.find(
    (h) => h.symbolKey.toUpperCase() === symbol.toUpperCase()
  );
  const bars = [...(series?.bars || [])].sort((a, b) => a.date.localeCompare(b.date));
  if (bars.length === 0) return null;
  const startBar = bars.find((b) => b.date >= fromDate) || bars[0];
  const quote = quotes.find((q) => q.symbolKey.toUpperCase() === symbol.toUpperCase());
  const endPrice = quote && quote.priceEur > 0 ? quote.priceEur : bars[bars.length - 1]?.close;
  if (!startBar || startBar.close <= 0 || !endPrice || endPrice <= 0) return null;
  return Number((((endPrice - startBar.close) / startBar.close) * 100).toFixed(2));
}

export function generateCryptoReportDraft(params: {
  reportType: PortfolioReportType;
  settings: CryptoPortfolioSettings;
  summary: CryptoPortfolioSummary;
  transactions: CryptoTransaction[];
  catalog: CryptoAsset[];
  historySeries: CryptoHistorySeries[];
  quotes: CryptoQuote[];
  pulse: CryptoMarketPulse | null;
  strategyRecords: CryptoStrategySuggestionRecord[];
  news: CryptoNewsItem[];
}): PortfolioReportDraft {
  const {
    reportType,
    settings,
    summary,
    transactions,
    historySeries,
    quotes,
    pulse,
    strategyRecords,
    news,
  } = params;

  const today = getTodayIsoDate();
  const sortedTx = sortCryptoTransactionsChronologically(transactions);
  const firstBuyTx = sortedTx.find((t) => t.type === 'BUY' && Boolean(t.date));
  const hasStarted = Boolean(firstBuyTx);
  const testStartDate = firstBuyTx?.date || settings.startDate || today;
  const elapsedTestDays = hasStarted ? diffIsoDays(testStartDate, today) : 0;
  const testProgressPct = Math.min(100, Math.round((elapsedTestDays / TARGET_TEST_DAYS) * 100));
  const isSixMonthComplete = elapsedTestDays >= TARGET_TEST_DAYS;

  const periodStartDate =
    reportType === 'WEEKLY'
      ? shiftIsoDate(today, -7) > testStartDate
        ? shiftIsoDate(today, -7)
        : testStartDate
      : reportType === 'MONTHLY'
        ? shiftIsoDate(today, -30) > testStartDate
          ? shiftIsoDate(today, -30)
          : testStartDate
        : testStartDate;
  const periodEndDate = today;

  const curve = buildCryptoPortfolioCurve({
    settings,
    transactions,
    historySeries,
    quotes,
  });
  const periodPoints = curve.filter((pt) => pt.date >= periodStartDate);
  const startingValueEur =
    reportType === 'SIX_MONTH_FINAL'
      ? settings.initialCapital
      : periodPoints[0]?.portfolioEur ?? summary.totalPortfolioValueEur;
  const endingValueEur = summary.totalPortfolioValueEur;

  const periodTx = sortedTx.filter(
    (tx) => tx.date >= periodStartDate && tx.date <= periodEndDate
  );
  const periodFeesEur =
    reportType === 'SIX_MONTH_FINAL'
      ? summary.totalFeesEur
      : periodTx.reduce((s, tx) => s + tx.feeEur, 0);

  const netPnlEur =
    reportType === 'SIX_MONTH_FINAL'
      ? summary.totalPnlEur
      : endingValueEur - startingValueEur;
  const computedNetReturnPct =
    startingValueEur > 0 ? ((endingValueEur - startingValueEur) / startingValueEur) * 100 : 0;
  const commissionImpactPct =
    startingValueEur > 0 ? (periodFeesEur / startingValueEur) * 100 : 0;
  const grossReturnPct = computedNetReturnPct + commissionImpactPct;

  const btcReturnPct = computeBenchmarkReturnOnPeriod(
    historySeries,
    quotes,
    'BTC-EUR',
    periodStartDate
  );
  const ethReturnPct = computeBenchmarkReturnOnPeriod(
    historySeries,
    quotes,
    'ETH-EUR',
    periodStartDate
  );
  const alphaVsBtcPct =
    btcReturnPct !== null ? Number((computedNetReturnPct - btcReturnPct).toFixed(2)) : null;

  // Compute max drawdown, volatility (sqrt 365) and Sharpe on periodPoints
  let peak = periodPoints[0]?.portfolioEur || endingValueEur;
  let maxDd = 0;
  const dailyRets: number[] = [];
  for (let i = 0; i < periodPoints.length; i++) {
    const val = periodPoints[i].portfolioEur;
    if (val > peak) peak = val;
    if (peak > 0) {
      const dd = ((val - peak) / peak) * 100;
      if (dd < maxDd) maxDd = dd;
    }
    if (i > 0 && periodPoints[i - 1].portfolioEur > 0) {
      dailyRets.push((val - periodPoints[i - 1].portfolioEur) / periodPoints[i - 1].portfolioEur);
    }
  }

  let volatilityPct: number | null = null;
  let sharpeRatio: number | null = null;
  if (dailyRets.length >= 7) {
    const mean = dailyRets.reduce((s, r) => s + r, 0) / dailyRets.length;
    const varSum = dailyRets.reduce((s, r) => s + (r - mean) ** 2, 0);
    const sd = Math.sqrt(Math.max(0, varSum / (dailyRets.length - 1)));
    const annVol = sd * Math.sqrt(365);
    volatilityPct = Number((annVol * 100).toFixed(2));
    if (annVol > 1e-8) {
      sharpeRatio = Number(((mean * 365 - 0.025) / annVol).toFixed(2));
    }
  }

  const nonStablePositions = summary.openPositions.filter((p) => p.category !== 'STABLECOIN');
  const maxSingleWeight = nonStablePositions.reduce((m, p) => Math.max(m, p.weightPct), 0);
  const stopLossBreached = nonStablePositions.some(
    (p) => p.unrealizedPnlPct <= -settings.defaultStopLossPct
  );

  const riskChecks: ReportRiskCheckRow[] = [
    {
      label: 'Liquidità minima (EUR + Stablecoin)',
      passed: summary.liquidityPct >= settings.minStableCashPct - 0.01,
      actualText: `${formatNumber(summary.liquidityPct, 1)}% (${formatEur(summary.totalLiquidityEur)})`,
      targetText: `>= ${settings.minStableCashPct}%`,
    },
    {
      label: 'Quota Core BTC + ETH su investito',
      passed: nonStablePositions.length === 0 || summary.btcEthCorePct >= settings.minBtcEthCorePct - 0.01,
      actualText: `${formatNumber(summary.btcEthCorePct, 1)}%`,
      targetText: `>= ${settings.minBtcEthCorePct}%`,
    },
    {
      label: 'Concentrazione max singolo asset',
      passed: maxSingleWeight <= settings.maxSingleAssetPct + 0.01,
      actualText: `${formatNumber(maxSingleWeight, 1)}%`,
      targetText: `<= ${settings.maxSingleAssetPct}%`,
    },
    {
      label: 'Numero minimo asset non-stablecoin',
      passed: nonStablePositions.length === 0 || nonStablePositions.length >= settings.minPositions,
      actualText: `${nonStablePositions.length} asset`,
      targetText: `>= ${settings.minPositions}`,
    },
    {
      label: 'Rispetto soglia Stop-Loss configurata',
      passed: !stopLossBreached,
      actualText: stopLossBreached ? 'Violato' : 'Nessuna violazione',
      targetText: `> -${settings.defaultStopLossPct}%`,
    },
  ];

  const riskChecksPassed = riskChecks.filter((r) => r.passed).length;
  const riskChecksTotal = riskChecks.length;

  const sortedByPnl = [...summary.openPositions].sort(
    (a, b) => b.unrealizedPnlEur - a.unrealizedPnlEur
  );
  const topContributors: ReportPositionAttribution[] = sortedByPnl
    .filter((p) => p.unrealizedPnlEur >= 0)
    .slice(0, 4)
    .map((p) => ({
      symbolKey: p.symbolKey,
      ticker: p.baseCode,
      productName: p.assetName,
      weightPct: p.weightPct,
      marketValueEur: p.marketValueEur,
      unrealizedPnlEur: p.unrealizedPnlEur,
      unrealizedPnlPct: p.unrealizedPnlPct,
    }));
  const laggingPositions: ReportPositionAttribution[] = [...sortedByPnl]
    .reverse()
    .filter((p) => p.unrealizedPnlEur < 0)
    .slice(0, 4)
    .map((p) => ({
      symbolKey: p.symbolKey,
      ticker: p.baseCode,
      productName: p.assetName,
      weightPct: p.weightPct,
      marketValueEur: p.marketValueEur,
      unrealizedPnlEur: p.unrealizedPnlEur,
      unrealizedPnlPct: p.unrealizedPnlPct,
    }));

  const appliedSuggestionsCount = strategyRecords.filter((r) => r.status === 'APPLIED').length;
  const ignoredSuggestionsCount = strategyRecords.filter((r) => r.status === 'IGNORED').length;
  const pendingSuggestionsCount = strategyRecords.filter((r) => r.status === 'PENDING').length;
  const activeAlertsCount = news.filter((n) => n.impactLevel === 'ALTO').length;

  const buyTradesCount = periodTx.filter((t) => t.type === 'BUY').length;
  const sellTradesCount = periodTx.filter((t) => t.type === 'SELL').length;

  let verdictStatus: PortfolioReportVerdict = 'NEUTRALE';
  if (reportType === 'SIX_MONTH_FINAL' && !isSixMonthComplete) {
    verdictStatus = 'IN_CORSO';
  } else if (
    computedNetReturnPct > 0 &&
    riskChecksPassed >= 4 &&
    (alphaVsBtcPct === null || alphaVsBtcPct >= -3)
  ) {
    verdictStatus = 'POSITIVO';
  } else if (
    computedNetReturnPct < -8 ||
    riskChecksPassed <= 2 ||
    (alphaVsBtcPct !== null && alphaVsBtcPct < -10)
  ) {
    verdictStatus = 'DA_OTTIMIZZARE';
  }

  const periodLabel = REPORT_TYPE_LABELS[reportType];
  const title =
    reportType === 'SIX_MONTH_FINAL'
      ? `[Crypto] Valutazione Test 6 Mesi (${formatDateIt(periodStartDate)} – ${formatDateIt(periodEndDate)})`
      : `[Crypto] ${periodLabel} (${formatDateIt(periodStartDate)} – ${formatDateIt(periodEndDate)})`;

  const maxDrawdownPct = Math.min(0, Number(maxDd.toFixed(2)));
  const highlights: string[] = [
    `Valore conto cripto ${formatEur(endingValueEur)} (${formatPct(computedNetReturnPct)} netto su base ${formatEur(startingValueEur)}).`,
    btcReturnPct !== null
      ? `Confronto Bitcoin (BTC-EUR): ${formatPct(btcReturnPct)} | Differenziale: ${formatPct(alphaVsBtcPct || 0)} pt.`
      : 'Storico BTC-EUR non ancora completo per il confronto di periodo.',
    ethReturnPct !== null
      ? `Confronto Ethereum (ETH-EUR): ${formatPct(ethReturnPct)}.`
      : 'Storico ETH-EUR non ancora sincronizzato per il periodo.',
    `Fee simulate (${settings.tradingFeePct}%): ${formatEur(periodFeesEur)} (${formatNumber(commissionImpactPct, 2)}%) su ${periodTx.length} operazioni.`,
    `Core BTC+ETH: ${formatNumber(summary.btcEthCorePct, 1)}% dell'investito | Liquidità EUR+Stable: ${formatNumber(summary.liquidityPct, 1)}%.`,
    pulse
      ? `Contesto ciclo 24/7: Fear & Greed ${pulse.fearGreedValue}/100 (${CRYPTO_CYCLE_LABELS[pulse.cycleRegime]}), BTC Dominance ${formatNumber(pulse.btcDominancePct, 1)}%.`
      : 'Contesto Fear & Greed non ancora aggiornato.',
  ]
    .slice(0, 10)
    .map((h) => h.slice(0, 260));

  const actionItems: string[] = [];
  if (reportType === 'SIX_MONTH_FINAL' && !hasStarted) {
    actionItems.push(
      'Test cripto a 6 mesi in attesa del primo acquisto: il conteggio 24/7 partirà dalla prima operazione.'
    );
  } else if (reportType === 'SIX_MONTH_FINAL' && !isSixMonthComplete) {
    actionItems.push(
      `Test cripto al giorno ${elapsedTestDays} di ${TARGET_TEST_DAYS} (${testProgressPct}%): monitorare volatilità e tenuta della quota Core.`
    );
  }
  for (const rc of riskChecks) {
    if (!rc.passed) {
      actionItems.push(`Ripristinare "${rc.label}": attuale ${rc.actualText}, target ${rc.targetText}.`);
    }
  }
  if (nonStablePositions.length === 0) {
    actionItems.push(
      'Conto cripto interamente in liquidità: valutare ingressi scaglionati su asset Core secondo i segnali di Strategia Cripto.'
    );
  }
  if (activeAlertsCount > 0) {
    actionItems.push(
      `Verificare le ${activeAlertsCount} notizie cripto ad alto impatto (MiCA, flussi ETF o sicurezza reti).`
    );
  }
  if (actionItems.length === 0) {
    actionItems.push(
      'Assetto cripto disciplinato e conforme alle soglie Core, liquidità e stop-loss configurate.'
    );
  }

  const executiveSummary = (
    `Comparto Cripto separato (${formatDateIt(periodStartDate)} – ${formatDateIt(periodEndDate)}): valore ${formatEur(endingValueEur)} (${formatPct(computedNetReturnPct)} netto su ${periodTx.length} operazioni, fee ${formatEur(periodFeesEur)}). ` +
    `${btcReturnPct !== null ? `BTC-EUR nello stesso periodo ${formatPct(btcReturnPct)} (alpha ${formatPct(alphaVsBtcPct || 0)} pt). ` : ''}` +
    `Regole rispettate ${riskChecksPassed}/${riskChecksTotal}, Core BTC+ETH ${formatNumber(summary.btcEthCorePct, 1)}%, liquidità ${formatNumber(summary.liquidityPct, 1)}%.`
  ).slice(0, 1500);

  const mdLines: string[] = [
    `# ${title}`,
    `- Comparto: Portafoglio Criptovalute 24/7 (isolato)`,
    `- Generato il: ${formatDateIt(today)}`,
    `- Esito sintetico: **${REPORT_VERDICT_LABELS[verdictStatus]}**`,
    hasStarted
      ? `- Avanzamento test 6 mesi (avvio ${formatDateIt(testStartDate)}): giorno ${elapsedTestDays} / ${TARGET_TEST_DAYS} (${testProgressPct}%)`
      : `- Avanzamento test 6 mesi: in attesa del primo acquisto (0 / ${TARGET_TEST_DAYS} giorni · 0%)`,
    '',
    '## Sintesi Esecutiva Cripto',
    executiveSummary,
    '',
    '## Metriche Cripto vs BTC-EUR & ETH-EUR',
    `- Valore iniziale periodo: ${formatEur(startingValueEur)} | Valore attuale: ${formatEur(endingValueEur)}`,
    `- Rendimento netto (dopo fee ${settings.tradingFeePct}%): ${formatPct(computedNetReturnPct)} | Lordo stimato: ${formatPct(grossReturnPct)}`,
    `- Fee simulate periodo: ${formatEur(periodFeesEur)} (${formatNumber(commissionImpactPct, 2)}%)`,
    `- BTC-EUR: ${btcReturnPct !== null ? formatPct(btcReturnPct) : 'n.d.'} | Alpha vs BTC: ${alphaVsBtcPct !== null ? formatPct(alphaVsBtcPct) : 'n.d.'}`,
    `- ETH-EUR: ${ethReturnPct !== null ? formatPct(ethReturnPct) : 'n.d.'}`,
    `- Max Drawdown: ${formatPct(maxDrawdownPct)}${volatilityPct !== null ? ` | Volatilità 24/7 (√365): ${formatNumber(volatilityPct, 1)}%` : ''}${sharpeRatio !== null ? ` | Sharpe: ${formatNumber(sharpeRatio, 2)}` : ''}`,
    '',
    '## Disciplina Regole Cripto',
    ...riskChecks.map(
      (rc) => `- [${rc.passed ? 'OK' : 'ATTENZIONE'}] ${rc.label}: ${rc.actualText} (target ${rc.targetText})`
    ),
    '',
    '## Punti Salienti & Azioni',
    ...highlights.map((h) => `- ${h}`),
    ...actionItems.slice(0, 8).map((a) => `- Azione: ${a}`),
    '',
    '---',
    "*Strumento a scopo educativo e di simulazione, non è consulenza finanziaria. Nessun rendimento è garantito. Le criptovalute sono molto volatili e si può perdere l'intero capitale.*",
  ];

  return {
    portfolioId: 'crypto',
    title,
    reportType,
    verdictStatus,
    periodStartDate,
    periodEndDate,
    elapsedTestDays,
    targetTestDays: TARGET_TEST_DAYS,
    testProgressPct,
    isSixMonthComplete,
    startingValueEur: Number(startingValueEur.toFixed(2)),
    endingValueEur: Number(endingValueEur.toFixed(2)),
    netPnlEur: Number(netPnlEur.toFixed(2)),
    netReturnPct: Number(computedNetReturnPct.toFixed(2)),
    grossReturnPct: Number(grossReturnPct.toFixed(2)),
    sp500ReturnPct: ethReturnPct,
    eurBenchReturnPct: btcReturnPct,
    eurBenchmarkTicker: 'BTC-EUR',
    alphaVsSp500Pct: alphaVsBtcPct,
    alphaVsEurBenchPct: alphaVsBtcPct,
    totalCommissionsEur: Number(periodFeesEur.toFixed(2)),
    commissionImpactPct: Number(commissionImpactPct.toFixed(2)),
    maxDrawdownPct,
    sp500MaxDrawdownPct: null,
    volatilityPct,
    sharpeRatio,
    tradesCount: periodTx.length,
    buyTradesCount,
    sellTradesCount,
    openPositionsCount: summary.openPositions.length,
    cashEur: Number(summary.totalLiquidityEur.toFixed(2)),
    cashPct: Number(summary.liquidityPct.toFixed(2)),
    appliedSuggestionsCount,
    ignoredSuggestionsCount,
    pendingSuggestionsCount,
    activeAlertsCount,
    riskChecks,
    riskChecksPassed,
    riskChecksTotal,
    topContributors,
    laggingPositions,
    executiveSummary,
    highlights,
    actionItems: actionItems.slice(0, 8),
    markdownBody: mdLines.join('\n').slice(0, 16000),
  };
}
