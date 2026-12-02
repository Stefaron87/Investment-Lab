import {
  formatDateIt,
  getTodayIsoDate,
  normalizeSymbolKey,
  sortTransactionsChronologically,
} from './portfolioEngine';
import { extractCachedFxRates } from '../services/marketRefreshService';
import {
  AllocationDimension,
  AllocationSlice,
  ASSET_TYPE_SHORT,
  BenchmarkComparisonRow,
  CatalogProduct,
  CurrencyCode,
  HistoricalBar,
  HistoryPeriod,
  MarketHistorySeries,
  MarketQuote,
  PortfolioHistoryPoint,
  PortfolioSettings,
  PortfolioSummary,
  PositionPnlBar,
  Transaction,
} from '../types/portfolio';

const CHART_PALETTE = [
  '#0F766E',
  '#1D4ED8',
  '#0369A1',
  '#B45309',
  '#4F46E5',
  '#0D9488',
  '#475569',
  '#7C3AED',
  '#BE123C',
  '#047857',
];
const CASH_COLOR = '#CBD5E1';

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map((v) => parseInt(v, 10));
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function buildWeekdayCalendar(
  fromDate: string,
  toDate: string,
  extraDates: string[]
): string[] {
  const dates = new Set<string>();
  const [fy, fm, fd] = fromDate.split('-').map((v) => parseInt(v, 10));
  const [ty, tm, td] = toDate.split('-').map((v) => parseInt(v, 10));
  const cursor = new Date(Date.UTC(fy, fm - 1, fd));
  const end = new Date(Date.UTC(ty, tm - 1, td));

  let safety = 0;
  while (cursor <= end && safety < 900) {
    safety += 1;
    const day = cursor.getUTCDay();
    const yy = cursor.getUTCFullYear();
    const mm = String(cursor.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(cursor.getUTCDate()).padStart(2, '0');
    const iso = `${yy}-${mm}-${dd}`;
    if (day !== 0 && day !== 6) {
      dates.add(iso);
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  for (const extra of extraDates) {
    if (extra >= fromDate && extra <= toDate) {
      dates.add(extra);
    }
  }
  dates.add(toDate);

  return Array.from(dates).sort((a, b) => a.localeCompare(b));
}

function buildMergedSeriesMap(
  marketHistory: MarketHistorySeries[],
  marketQuotes: MarketQuote[]
): Map<string, HistoricalBar[]> {
  const map = new Map<string, Map<string, number>>();

  for (const h of marketHistory) {
    const sym = normalizeSymbolKey(h.symbolKey);
    const barMap = map.get(sym) || new Map<string, number>();
    for (const b of h.bars) {
      barMap.set(b.date, b.close);
    }
    map.set(sym, barMap);
  }

  // Merge latest spot quotes (and FX rates) so the final day matches live spot value
  for (const q of marketQuotes) {
    const sym = normalizeSymbolKey(q.symbolKey);
    if (q.price <= 0 || !q.priceDate) continue;

    if (sym.startsWith('FX_')) {
      const cur = sym.slice(3);
      const fxPair = `EUR${cur}=X`;
      const barMap = map.get(fxPair) || new Map<string, number>();
      barMap.set(q.priceDate, q.price);
      map.set(fxPair, barMap);
    } else {
      const barMap = map.get(sym) || new Map<string, number>();
      barMap.set(q.priceDate, q.price);
      map.set(sym, barMap);
    }
  }

  const sortedMap = new Map<string, HistoricalBar[]>();
  for (const [sym, barMap] of map.entries()) {
    const arr = Array.from(barMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, close]) => ({ date, close }));
    sortedMap.set(sym, arr);
  }
  return sortedMap;
}

function lookupCloseOnOrBefore(
  bars: HistoricalBar[] | undefined,
  date: string
): number | null {
  if (!bars || bars.length === 0) return null;
  let lo = 0;
  let hi = bars.length - 1;
  let best = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (bars[mid].date <= date) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return best >= 0 ? bars[best].close : null;
}

function computeSeriesMetrics(
  values: Array<number | null>,
  id: BenchmarkComparisonRow['id'],
  label: string,
  ticker: string
): BenchmarkComparisonRow {
  const clean = values.filter((v): v is number => typeof v === 'number' && v > 0);
  const n = clean.length;
  if (n < 2) {
    return {
      id,
      label,
      ticker,
      returnPct: null,
      volatilityPct: null,
      maxDrawdownPct: null,
      sharpeRatio: null,
      observations: n,
    };
  }

  const first = clean[0];
  const last = clean[n - 1];
  const returnPct = ((last - first) / first) * 100;

  let peak = first;
  let maxDd = 0;
  const dailyReturns: number[] = [];

  for (let i = 0; i < n; i++) {
    const val = clean[i];
    if (val > peak) peak = val;
    const dd = ((val - peak) / peak) * 100;
    if (dd < maxDd) maxDd = dd;
    if (i > 0) {
      dailyReturns.push((val - clean[i - 1]) / clean[i - 1]);
    }
  }

  let volatilityPct: number | null = null;
  let sharpeRatio: number | null = null;

  if (dailyReturns.length >= 4) {
    const mean = dailyReturns.reduce((s, r) => s + r, 0) / dailyReturns.length;
    const variance =
      dailyReturns.reduce((s, r) => s + (r - mean) * (r - mean), 0) /
      (dailyReturns.length - 1);
    const dailyStd = Math.sqrt(Math.max(0, variance));
    const annVol = dailyStd * Math.sqrt(252);
    volatilityPct = annVol * 100;

    if (annVol > 1e-8) {
      const totalFactor = last / first;
      const annReturn = Math.pow(totalFactor, 252 / dailyReturns.length) - 1;
      const riskFree = 0.025; // 2.5% EUR risk-free proxy
      sharpeRatio = (annReturn - riskFree) / annVol;
    }
  }

  return {
    id,
    label,
    ticker,
    returnPct,
    volatilityPct,
    maxDrawdownPct: maxDd,
    sharpeRatio,
    observations: n,
  };
}

export interface ReconstructedPerformanceResult {
  points: PortfolioHistoryPoint[];
  comparisonRows: BenchmarkComparisonRow[];
  portfolioDaysCount: number;
  portfolioStartDate: string;
  missingHistoryTickers: string[];
  eurBenchmarkTicker: 'CSSPX.MI' | 'SWDA.MI';
}

export function reconstructPortfolioHistory(params: {
  settings: PortfolioSettings;
  transactions: Transaction[];
  marketHistory: MarketHistorySeries[];
  marketQuotes: MarketQuote[];
  period: HistoryPeriod;
  eurBenchmarkTicker: 'CSSPX.MI' | 'SWDA.MI';
}): ReconstructedPerformanceResult {
  const {
    settings,
    transactions,
    marketHistory,
    marketQuotes,
    period,
    eurBenchmarkTicker,
  } = params;

  const today = getTodayIsoDate();
  const sortedTx = sortTransactionsChronologically(transactions);
  const seriesMap = buildMergedSeriesMap(marketHistory, marketQuotes);
  const spotFx = extractCachedFxRates(marketQuotes);

  const firstBuyTx = sortedTx.find((tx) => tx.type === 'BUY' && Boolean(tx.date));
  let portfolioStartDate = firstBuyTx?.date || settings.startDate || today;
  for (const tx of sortedTx) {
    if (tx.date && tx.date < portfolioStartDate) {
      portfolioStartDate = tx.date;
    }
  }
  if (portfolioStartDate > today) {
    portfolioStartDate = today;
  }

  const periodDaysMap: Record<Exclude<HistoryPeriod, 'ALL'>, number> = {
    '1W': 7,
    '1M': 30,
    '3M': 90,
  };

  let windowStart =
    period === 'ALL'
      ? portfolioStartDate
      : shiftIsoDate(today, -periodDaysMap[period]);

  // Avoid cutting before portfolioStartDate if portfolio is older than window,
  // and if portfolio is newer than windowStart we still show benchmark bars on the full window
  const calendarStart =
    windowStart < portfolioStartDate ? windowStart : portfolioStartDate;

  const extraDates = sortedTx.map((tx) => tx.date);
  const calendar = buildWeekdayCalendar(calendarStart, today, extraDates);

  // Reconstruct raw daily portfolio value from portfolioStartDate -> today
  const rawPortfolioByDate = new Map<
    string,
    { valueEur: number; cashEur: number; investedEur: number }
  >();
  const missingHistorySet = new Set<string>();

  let txCursor = 0;
  let cashEur = settings.initialCapital;
  const holdings = new Map<
    string,
    {
      quantity: number;
      currency: CurrencyCode;
      lastPrice: number;
      lastFxRate: number;
    }
  >();

  // First apply any transactions strictly before calendarStart (should not happen since calendarStart <= portfolioStartDate, but safe)
  while (txCursor < sortedTx.length && sortedTx[txCursor].date < calendarStart) {
    const tx = sortedTx[txCursor++];
    const sym = normalizeSymbolKey(tx.ticker);
    if (tx.type === 'BUY') {
      cashEur -= tx.quantity * tx.price * tx.fxRateToEur + tx.commission;
      const cur = holdings.get(sym);
      if (cur) {
        cur.quantity += tx.quantity;
        cur.lastPrice = tx.price;
        cur.lastFxRate = tx.fxRateToEur;
      } else {
        holdings.set(sym, {
          quantity: tx.quantity,
          currency: tx.currency,
          lastPrice: tx.price,
          lastFxRate: tx.fxRateToEur,
        });
      }
    } else {
      const cur = holdings.get(sym);
      if (cur && cur.quantity > 1e-8) {
        const sellQty = Math.min(tx.quantity, cur.quantity);
        cashEur += sellQty * tx.price * tx.fxRateToEur - tx.commission;
        cur.quantity -= sellQty;
        cur.lastPrice = tx.price;
        cur.lastFxRate = tx.fxRateToEur;
        if (cur.quantity <= 1e-8) holdings.delete(sym);
      }
    }
  }

  for (const d of calendar) {
    while (txCursor < sortedTx.length && sortedTx[txCursor].date <= d) {
      const tx = sortedTx[txCursor++];
      const sym = normalizeSymbolKey(tx.ticker);
      if (tx.type === 'BUY') {
        cashEur -= tx.quantity * tx.price * tx.fxRateToEur + tx.commission;
        const cur = holdings.get(sym);
        if (cur) {
          cur.quantity += tx.quantity;
          cur.lastPrice = tx.price;
          cur.lastFxRate = tx.fxRateToEur;
        } else {
          holdings.set(sym, {
            quantity: tx.quantity,
            currency: tx.currency,
            lastPrice: tx.price,
            lastFxRate: tx.fxRateToEur,
          });
        }
      } else {
        const cur = holdings.get(sym);
        if (cur && cur.quantity > 1e-8) {
          const sellQty = Math.min(tx.quantity, cur.quantity);
          cashEur += sellQty * tx.price * tx.fxRateToEur - tx.commission;
          cur.quantity -= sellQty;
          cur.lastPrice = tx.price;
          cur.lastFxRate = tx.fxRateToEur;
          if (cur.quantity <= 1e-8) holdings.delete(sym);
        }
      }
    }

    if (d >= portfolioStartDate) {
      let investedEur = 0;
      for (const [sym, lot] of holdings.entries()) {
        if (lot.quantity <= 1e-8) continue;
        const histClose = lookupCloseOnOrBefore(seriesMap.get(sym), d);
        let px = lot.lastPrice;
        if (histClose !== null && histClose > 0) {
          px = histClose;
        } else {
          missingHistorySet.add(sym);
        }

        let fx = 1;
        if (lot.currency !== 'EUR') {
          const fxBar = lookupCloseOnOrBefore(
            seriesMap.get(`EUR${lot.currency}=X`),
            d
          );
          if (fxBar !== null && fxBar > 0) {
            fx = 1 / fxBar;
          } else {
            fx = spotFx[lot.currency] || lot.lastFxRate || 1;
          }
        }
        investedEur += lot.quantity * px * fx;
      }

      rawPortfolioByDate.set(d, {
        valueEur: Number((cashEur + investedEur).toFixed(2)),
        cashEur: Number(cashEur.toFixed(2)),
        investedEur: Number(investedEur.toFixed(2)),
      });
    }
  }

  // Filter calendar to selected display window
  let displayDates = calendar.filter((d) => d >= windowStart);
  const portfolioDatesInWindow = displayDates.filter((d) =>
    rawPortfolioByDate.has(d)
  );
  const portfolioDaysCount = portfolioDatesInWindow.length;

  // When portfolio has >= 2 days in window, align chart & Base-100 origin to the common start date
  if (portfolioDaysCount >= 2) {
    const firstPortDate = portfolioDatesInWindow[0];
    displayDates = displayDates.filter((d) => d >= firstPortDate);
  }

  const sp500Bars = seriesMap.get('^GSPC');
  const eurBenchBars = seriesMap.get(eurBenchmarkTicker);

  let basePortfolioVal: number | null = null;
  let baseSp500Val: number | null = null;
  let baseEurBenchVal: number | null = null;

  for (const d of displayDates) {
    const p = rawPortfolioByDate.get(d);
    if (basePortfolioVal === null && p && p.valueEur > 0) {
      basePortfolioVal = p.valueEur;
    }
    const sp = lookupCloseOnOrBefore(sp500Bars, d);
    if (baseSp500Val === null && sp !== null && sp > 0) {
      baseSp500Val = sp;
    }
    const eb = lookupCloseOnOrBefore(eurBenchBars, d);
    if (baseEurBenchVal === null && eb !== null && eb > 0) {
      baseEurBenchVal = eb;
    }
  }

  const points: PortfolioHistoryPoint[] = [];

  for (const d of displayDates) {
    const port = rawPortfolioByDate.get(d);
    const spRaw = lookupCloseOnOrBefore(sp500Bars, d);
    const ebRaw = lookupCloseOnOrBefore(eurBenchBars, d);

    const portfolioBase100 =
      port && basePortfolioVal
        ? Number(((port.valueEur / basePortfolioVal) * 100).toFixed(2))
        : null;
    const sp500Base100 =
      spRaw !== null && baseSp500Val
        ? Number(((spRaw / baseSp500Val) * 100).toFixed(2))
        : null;
    const eurBenchBase100 =
      ebRaw !== null && baseEurBenchVal
        ? Number(((ebRaw / baseEurBenchVal) * 100).toFixed(2))
        : null;

    const alphaVsSp500Pct =
      portfolioBase100 !== null && sp500Base100 !== null
        ? Number((portfolioBase100 - sp500Base100).toFixed(2))
        : null;
    const alphaVsEurBenchPct =
      portfolioBase100 !== null && eurBenchBase100 !== null
        ? Number((portfolioBase100 - eurBenchBase100).toFixed(2))
        : null;

    if (!port && sp500Base100 === null && eurBenchBase100 === null) continue;

    points.push({
      date: d,
      dateLabel: formatDateIt(d).slice(0, 5), // DD/MM
      portfolioValueEur: port ? port.valueEur : settings.initialCapital,
      cashEur: port ? port.cashEur : settings.initialCapital,
      investedEur: port ? port.investedEur : 0,
      portfolioBase100,
      sp500Base100,
      eurBenchBase100,
      alphaVsSp500Pct,
      alphaVsEurBenchPct,
    });
  }

  // Metrics calculated cleanly over the points where each series has data
  const portfolioMetricValues = points
    .filter((pt) => rawPortfolioByDate.has(pt.date))
    .map((pt) => pt.portfolioValueEur);
  const sp500MetricValues = points.map((pt) => pt.sp500Base100);
  const eurBenchMetricValues = points.map((pt) => pt.eurBenchBase100);

  const comparisonRows: BenchmarkComparisonRow[] = [
    computeSeriesMetrics(
      portfolioMetricValues,
      'portfolio',
      'Il tuo Portafoglio',
      'EUR'
    ),
    computeSeriesMetrics(sp500MetricValues, 'sp500', 'S&P 500 Index', '^GSPC'),
    computeSeriesMetrics(
      eurBenchMetricValues,
      'eurBench',
      eurBenchmarkTicker === 'CSSPX.MI'
        ? 'S&P 500 UCITS EUR'
        : 'MSCI World UCITS EUR',
      eurBenchmarkTicker
    ),
  ];

  return {
    points,
    comparisonRows,
    portfolioDaysCount,
    portfolioStartDate,
    missingHistoryTickers: Array.from(missingHistorySet),
    eurBenchmarkTicker,
  };
}

export function computeAllocationBreakdown(
  summary: PortfolioSummary,
  catalog: CatalogProduct[],
  dimension: AllocationDimension
): AllocationSlice[] {
  const denom = summary.totalPortfolioValueEur > 0 ? summary.totalPortfolioValueEur : 1;
  const catalogByTicker = new Map<string, CatalogProduct>();
  for (const item of catalog) {
    catalogByTicker.set(normalizeSymbolKey(item.ticker), item);
  }

  if (dimension === 'assetType') {
    return summary.allocationByAssetType;
  }

  const buckets = new Map<string, { label: string; valueEur: number }>();

  for (const pos of summary.openPositions) {
    const cat = catalogByTicker.get(pos.symbolKey);
    let key = pos.symbolKey;
    let label = `${pos.ticker}`;

    if (dimension === 'product') {
      key = pos.symbolKey;
      label = `${pos.ticker} · ${pos.productName.slice(0, 26)}`;
    } else if (dimension === 'geography') {
      const geo = cat?.geography?.trim() || 'Non classificata';
      key = geo;
      label = geo;
    } else if (dimension === 'sector') {
      const sec = cat?.sector?.trim() || ASSET_TYPE_SHORT[pos.assetType];
      key = sec;
      label = sec;
    }

    const existing = buckets.get(key);
    if (existing) {
      existing.valueEur += pos.marketValueEur;
    } else {
      buckets.set(key, { label, valueEur: pos.marketValueEur });
    }
  }

  const slices: AllocationSlice[] = Array.from(buckets.entries())
    .sort(([, a], [, b]) => b.valueEur - a.valueEur)
    .map(([key, item], idx) => ({
      key,
      label: item.label,
      valueEur: item.valueEur,
      weightPct: (item.valueEur / denom) * 100,
      color: CHART_PALETTE[idx % CHART_PALETTE.length],
    }));

  if (summary.cashEur > 0) {
    slices.push({
      key: 'CASH',
      label: 'Liquidità (EUR)',
      valueEur: summary.cashEur,
      weightPct: (summary.cashEur / denom) * 100,
      color: CASH_COLOR,
    });
  }

  return slices;
}

export function computePositionPnlBars(summary: PortfolioSummary): PositionPnlBar[] {
  return [...summary.openPositions]
    .sort((a, b) => b.unrealizedPnlEur - a.unrealizedPnlEur)
    .map((pos) => ({
      ticker: pos.ticker,
      name: pos.productName,
      unrealizedPnlEur: Number(pos.unrealizedPnlEur.toFixed(2)),
      unrealizedPnlPct: Number(pos.unrealizedPnlPct.toFixed(2)),
      marketValueEur: Number(pos.marketValueEur.toFixed(2)),
      weightPct: Number(pos.weightPct.toFixed(2)),
    }));
}
