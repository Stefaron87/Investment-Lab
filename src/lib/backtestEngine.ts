import {
  formatDateIt,
  formatNumber,
  getDefaultCommissionForType,
  getTodayIsoDate,
  normalizeSymbolKey,
} from './portfolioEngine';
import { extractCachedFxRates } from '../services/marketRefreshService';
import {
  AssetType,
  BacktestAllocationItem,
  BacktestChartPoint,
  BacktestConfig,
  BacktestResult,
  BacktestSimulatedTrade,
  CatalogProduct,
  CurrencyCode,
  HistoricalBar,
  MarketHistorySeries,
  MarketQuote,
  PortfolioSettings,
} from '../types/portfolio';

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map((v) => parseInt(v, 10));
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function buildMergedHistoryMap(
  marketHistory: MarketHistorySeries[],
  marketQuotes: MarketQuote[]
): Map<string, HistoricalBar[]> {
  const map = new Map<string, Map<string, number>>();

  for (const h of marketHistory) {
    const sym = normalizeSymbolKey(h.symbolKey);
    const barMap = map.get(sym) || new Map<string, number>();
    for (const b of h.bars) {
      if (b.date && b.close > 0) barMap.set(b.date, b.close);
    }
    map.set(sym, barMap);
  }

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

  const out = new Map<string, HistoricalBar[]>();
  for (const [sym, barMap] of map.entries()) {
    out.set(
      sym,
      Array.from(barMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, close]) => ({ date, close }))
    );
  }
  return out;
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

function computeCausalSmaBeforeDate(
  bars: HistoricalBar[] | undefined,
  date: string,
  period: number
): number | null {
  if (!bars || bars.length === 0) return null;
  // Find strictly prior bars (< date) to guarantee zero look-ahead bias
  let endIdx = -1;
  let lo = 0;
  let hi = bars.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (bars[mid].date < date) {
      endIdx = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  if (endIdx < 4) return null;
  const effectivePeriod = Math.min(period, endIdx + 1);
  if (effectivePeriod < 10) return null;
  let sum = 0;
  for (let i = endIdx - effectivePeriod + 1; i <= endIdx; i++) {
    sum += bars[i].close;
  }
  return sum / effectivePeriod;
}

function computeSeriesRiskStats(values: number[]): {
  maxDrawdownPct: number;
  volatilityPct: number;
  sharpeRatio: number | null;
  winDaysPct: number;
  bestDayPct: number;
  worstDayPct: number;
} {
  if (values.length < 2) {
    return {
      maxDrawdownPct: 0,
      volatilityPct: 0,
      sharpeRatio: null,
      winDaysPct: 0,
      bestDayPct: 0,
      worstDayPct: 0,
    };
  }

  let peak = values[0];
  let maxDd = 0;
  const dailyReturns: number[] = [];
  let winDays = 0;
  let bestDay = -Infinity;
  let worstDay = Infinity;

  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v > peak) peak = v;
    const dd = peak > 0 ? ((v - peak) / peak) * 100 : 0;
    if (dd < maxDd) maxDd = dd;
    if (i > 0 && values[i - 1] > 0) {
      const r = (v - values[i - 1]) / values[i - 1];
      dailyReturns.push(r);
      const rPct = r * 100;
      if (rPct > 0) winDays += 1;
      if (rPct > bestDay) bestDay = rPct;
      if (rPct < worstDay) worstDay = rPct;
    }
  }

  let volatilityPct = 0;
  let sharpeRatio: number | null = null;
  if (dailyReturns.length >= 5) {
    const mean = dailyReturns.reduce((s, r) => s + r, 0) / dailyReturns.length;
    const variance =
      dailyReturns.reduce((s, r) => s + (r - mean) * (r - mean), 0) /
      (dailyReturns.length - 1);
    const annVol = Math.sqrt(Math.max(0, variance)) * Math.sqrt(252);
    volatilityPct = annVol * 100;

    const first = values[0];
    const last = values[values.length - 1];
    if (annVol > 1e-8 && first > 0 && last > 0) {
      const annReturn = Math.pow(last / first, 252 / dailyReturns.length) - 1;
      sharpeRatio = (annReturn - 0.025) / annVol;
    }
  }

  return {
    maxDrawdownPct: Number(maxDd.toFixed(2)),
    volatilityPct: Number(volatilityPct.toFixed(2)),
    sharpeRatio: sharpeRatio !== null ? Number(sharpeRatio.toFixed(2)) : null,
    winDaysPct:
      dailyReturns.length > 0
        ? Number(((winDays / dailyReturns.length) * 100).toFixed(1))
        : 0,
    bestDayPct: Number.isFinite(bestDay) ? Number(bestDay.toFixed(2)) : 0,
    worstDayPct: Number.isFinite(worstDay) ? Number(worstDay.toFixed(2)) : 0,
  };
}

function emptyErrorResult(
  msg: string,
  missingHistoryTickers: string[] = []
): BacktestResult {
  return {
    canRun: false,
    errorMessage: msg,
    warnings: [],
    missingHistoryTickers,
    startDate: '',
    endDate: '',
    tradingDays: 0,
    finalValueEur: 0,
    grossFinalValueEur: 0,
    totalReturnPct: 0,
    grossReturnPct: 0,
    commissionDragEur: 0,
    commissionDragPct: 0,
    totalCommissionsEur: 0,
    tradesCount: 0,
    sp500ReturnPct: null,
    eurBenchReturnPct: null,
    alphaVsSp500Pct: null,
    alphaVsEurBenchPct: null,
    maxDrawdownPct: 0,
    sp500MaxDrawdownPct: null,
    volatilityPct: 0,
    sp500VolatilityPct: null,
    sharpeRatio: null,
    sp500SharpeRatio: null,
    winDaysPct: 0,
    bestDayPct: 0,
    worstDayPct: 0,
    allocationsSummary: '-',
    points: [],
    trades: [],
  };
}

interface SimAccount {
  cashEur: number;
  lots: Map<
    string,
    {
      qty: number;
      avgCostEur: number;
    }
  >;
  totalCommissionsEur: number;
  blockedUntilNextCycle: Set<string>;
}

export function buildPresetCoreAllocations(
  catalog: CatalogProduct[]
): BacktestAllocationItem[] {
  const activeTickers = new Set(
    catalog.filter((c) => c.active && c.assetType !== 'INDICE').map((c) => normalizeSymbolKey(c.ticker))
  );
  const candidates: Array<{ ticker: string; weightPct: number }> = [
    { ticker: 'VWCE.DE', weightPct: 40 },
    { ticker: 'CSPX.L', weightPct: 0 },
    { ticker: 'CSSPX.MI', weightPct: 15 },
    { ticker: 'IWQU.L', weightPct: 15 },
    { ticker: 'IEAG.MI', weightPct: 15 },
    { ticker: 'SGLD.MI', weightPct: 10 },
  ].filter((c) => c.weightPct > 0 && activeTickers.has(c.ticker));

  if (candidates.length >= 2) {
    const sum = candidates.reduce((s, c) => s + c.weightPct, 0);
    return candidates.map((c) => ({
      ticker: c.ticker,
      weightPct: Number(((c.weightPct / sum) * 90).toFixed(1)),
    }));
  }

  const fallback = catalog
    .filter((c) => c.active && c.assetType !== 'INDICE')
    .slice(0, 4);
  if (fallback.length === 0) return [];
  const equalWeight = Number((90 / fallback.length).toFixed(1));
  return fallback.map((c) => ({ ticker: normalizeSymbolKey(c.ticker), weightPct: equalWeight }));
}

export function runHistoricalBacktest(params: {
  config: BacktestConfig;
  settings: PortfolioSettings;
  catalog: CatalogProduct[];
  marketHistory: MarketHistorySeries[];
  marketQuotes: MarketQuote[];
}): BacktestResult {
  const { config, settings, catalog, marketHistory, marketQuotes } = params;

  const cleanAllocations = config.allocations
    .map((a) => ({
      ticker: normalizeSymbolKey(a.ticker),
      weightPct: Math.max(0, Number(a.weightPct) || 0),
    }))
    .filter((a) => a.ticker && a.weightPct > 0);

  if (cleanAllocations.length === 0) {
    return emptyErrorResult('Seleziona almeno un prodotto con peso maggiore di 0%.');
  }

  const totalWeightPct = cleanAllocations.reduce((s, a) => s + a.weightPct, 0);
  const maxInvestablePct = Math.max(0, 100 - Math.max(0, Math.min(100, config.minCashPct)));

  // Normalize weights if sum exceeds investable share (100 - minCashPct)
  const scaleFactor =
    totalWeightPct > maxInvestablePct && totalWeightPct > 0
      ? maxInvestablePct / totalWeightPct
      : 1;
  const targetWeights = cleanAllocations.map((a) => ({
    ticker: a.ticker,
    weightPct: Number((a.weightPct * scaleFactor).toFixed(2)),
  }));

  const catalogByTicker = new Map<string, CatalogProduct>();
  for (const c of catalog) {
    catalogByTicker.set(normalizeSymbolKey(c.ticker), c);
  }

  const seriesMap = buildMergedHistoryMap(marketHistory, marketQuotes);
  const spotFx = extractCachedFxRates(marketQuotes);
  const warnings: string[] = [];
  const missingHistoryTickers: string[] = [];

  if (scaleFactor < 0.999) {
    warnings.push(
      `La somma dei pesi (${formatNumber(totalWeightPct, 1)}%) superava il massimo investibile (${formatNumber(maxInvestablePct, 1)}% con riserva cassa ${config.minCashPct}%): i pesi sono stati scalati proporzionalmente.`
    );
  }

  for (const a of targetWeights) {
    const bars = seriesMap.get(a.ticker);
    if (!bars || bars.length < 5) {
      missingHistoryTickers.push(a.ticker);
    }
  }

  if (missingHistoryTickers.length > 0) {
    return emptyErrorResult(
      `Dati storici insufficienti per: ${missingHistoryTickers.join(', ')}. Premi "Carica storici mancanti" per scaricare le serie giornaliere reali.`,
      missingHistoryTickers
    );
  }

  // Common available date window across all selected basket assets
  let commonStart = '';
  let commonEnd = '';
  for (const a of targetWeights) {
    const bars = seriesMap.get(a.ticker)!;
    const first = bars[0].date;
    const last = bars[bars.length - 1].date;
    if (!commonStart || first > commonStart) commonStart = first;
    if (!commonEnd || last < commonEnd) commonEnd = last;
  }

  const today = getTodayIsoDate();
  if (!commonEnd || commonEnd > today) commonEnd = today;

  const horizonDays: Record<BacktestConfig['horizon'], number> = {
    '3M': 92,
    '6M': 183,
    '1Y': 366,
    MAX: 900,
  };

  let simStartDate =
    config.horizon === 'MAX'
      ? commonStart
      : shiftIsoDate(commonEnd, -horizonDays[config.horizon]);
  if (simStartDate < commonStart) {
    warnings.push(
      `Lo storico disponibile in cache parte dal ${formatDateIt(commonStart)}: orizzonte adattato ai dati reali disponibili.`
    );
    simStartDate = commonStart;
  }

  // Collect sorted trading dates present in the basket within [simStartDate, commonEnd]
  const dateSet = new Set<string>();
  for (const a of targetWeights) {
    for (const b of seriesMap.get(a.ticker)!) {
      if (b.date >= simStartDate && b.date <= commonEnd) {
        dateSet.add(b.date);
      }
    }
  }
  const tradingDates = Array.from(dateSet).sort((a, b) => a.localeCompare(b));
  if (tradingDates.length < 5) {
    return emptyErrorResult(
      'Troppo poche sedute storiche sovrapposte tra i titoli selezionati per eseguire un backtest affidabile.'
    );
  }

  const resolvePriceAndFxEur = (ticker: string, date: string) => {
    const cat = catalogByTicker.get(ticker);
    const cur: CurrencyCode = cat?.currency || 'EUR';
    const px = lookupCloseOnOrBefore(seriesMap.get(ticker), date) || 0;
    let fx = 1;
    if (cur !== 'EUR') {
      const fxBar = lookupCloseOnOrBefore(seriesMap.get(`EUR${cur}=X`), date);
      if (fxBar && fxBar > 0) {
        fx = 1 / fxBar;
      } else {
        fx = spotFx[cur] || 1;
      }
    }
    return {
      price: px,
      currency: cur,
      fxRateToEur: fx,
      priceEur: px * fx,
      assetType: (cat?.assetType === 'INDICE' ? 'ETF' : cat?.assetType || 'ETF') as AssetType,
      name: cat?.name || ticker,
    };
  };

  const sp500Bars = seriesMap.get('^GSPC');
  const eurBenchBars = seriesMap.get(config.eurBenchmarkTicker);
  const sp500Base = lookupCloseOnOrBefore(sp500Bars, tradingDates[0]);
  const eurBenchBase = lookupCloseOnOrBefore(eurBenchBars, tradingDates[0]);

  const netAcc: SimAccount = {
    cashEur: config.initialCapital,
    lots: new Map(),
    totalCommissionsEur: 0,
    blockedUntilNextCycle: new Set(),
  };
  const grossAcc: SimAccount = {
    cashEur: config.initialCapital,
    lots: new Map(),
    totalCommissionsEur: 0,
    blockedUntilNextCycle: new Set(),
  };

  const trades: BacktestSimulatedTrade[] = [];
  let tradeSeq = 0;

  const markPortfolioEur = (acc: SimAccount, date: string) => {
    let invested = 0;
    for (const [ticker, lot] of acc.lots.entries()) {
      if (lot.qty <= 1e-8) continue;
      const { priceEur } = resolvePriceAndFxEur(ticker, date);
      invested += lot.qty * priceEur;
    }
    return {
      cashEur: acc.cashEur,
      investedEur: invested,
      totalEur: acc.cashEur + invested,
    };
  };

  const executeTrade = (
    acc: SimAccount,
    recordTrades: boolean,
    date: string,
    type: 'BUY' | 'SELL',
    ticker: string,
    qty: number,
    commissionEur: number,
    reason: string
  ) => {
    if (qty <= 1e-6) return;
    const info = resolvePriceAndFxEur(ticker, date);
    if (info.priceEur <= 0) return;

    if (type === 'SELL') {
      const lot = acc.lots.get(ticker);
      if (!lot || lot.qty <= 1e-6) return;
      const sellQty = Math.min(lot.qty, qty);
      const grossEur = sellQty * info.priceEur;
      acc.cashEur += grossEur - commissionEur;
      acc.totalCommissionsEur += commissionEur;
      lot.qty -= sellQty;
      if (lot.qty <= 1e-6) acc.lots.delete(ticker);

      if (recordTrades) {
        tradeSeq += 1;
        trades.push({
          id: `BT_${tradeSeq}`,
          date,
          type: 'SELL',
          ticker,
          productName: info.name,
          assetType: info.assetType,
          currency: info.currency,
          quantity: Number(sellQty.toFixed(4)),
          price: Number(info.price.toFixed(4)),
          fxRateToEur: Number(info.fxRateToEur.toFixed(6)),
          grossAmountEur: Number(grossEur.toFixed(2)),
          commissionEur: Number(commissionEur.toFixed(2)),
          reason,
        });
      }
    } else {
      const grossEur = qty * info.priceEur;
      if (grossEur + commissionEur > acc.cashEur + 0.01) {
        // Fit quantity within available cash
        const maxSpend = Math.max(0, acc.cashEur - commissionEur);
        const adjQty =
          info.priceEur >= 1200
            ? Math.floor((maxSpend / info.priceEur) * 100) / 100
            : Math.floor(maxSpend / info.priceEur);
        if (adjQty <= 0) return;
        qty = adjQty;
      }
      const finalGrossEur = qty * info.priceEur;
      if (finalGrossEur <= 0) return;
      acc.cashEur -= finalGrossEur + commissionEur;
      acc.totalCommissionsEur += commissionEur;

      const curLot = acc.lots.get(ticker);
      if (curLot) {
        const newQty = curLot.qty + qty;
        curLot.avgCostEur =
          (curLot.qty * curLot.avgCostEur + finalGrossEur + commissionEur) / newQty;
        curLot.qty = newQty;
      } else {
        acc.lots.set(ticker, {
          qty,
          avgCostEur: (finalGrossEur + commissionEur) / qty,
        });
      }

      if (recordTrades) {
        tradeSeq += 1;
        trades.push({
          id: `BT_${tradeSeq}`,
          date,
          type: 'BUY',
          ticker,
          productName: info.name,
          assetType: info.assetType,
          currency: info.currency,
          quantity: Number(qty.toFixed(4)),
          price: Number(info.price.toFixed(4)),
          fxRateToEur: Number(info.fxRateToEur.toFixed(6)),
          grossAmountEur: Number(finalGrossEur.toFixed(2)),
          commissionEur: Number(commissionEur.toFixed(2)),
          reason,
        });
      }
    }
  };

  const applyAllocationPass = (
    acc: SimAccount,
    recordTrades: boolean,
    withCommissions: boolean,
    date: string,
    reasonLabel: string
  ) => {
    const val = markPortfolioEur(acc, date);
    const totalEur = val.totalEur;
    if (totalEur <= 0) return;

    const desiredByTicker = new Map<string, number>();

    for (const a of targetWeights) {
      const info = resolvePriceAndFxEur(a.ticker, date);
      if (info.priceEur <= 0) continue;

      if (config.strategyMode === 'MOMENTUM_SMA') {
        const bars = seriesMap.get(a.ticker);
        const sma50 = computeCausalSmaBeforeDate(bars, date, 50);
        const prevClose = computeCausalSmaBeforeDate(bars, date, 10);
        const ydayBar = bars?.filter((b) => b.date < date).slice(-1)[0]?.close ?? null;
        const isSafeDefensive =
          info.assetType === 'OBBLIGAZIONE' || info.assetType === 'ETC';

        if (!isSafeDefensive && sma50 !== null && ydayBar !== null && ydayBar < sma50) {
          // Out of trend -> hold cash instead of entering/keeping asset
          desiredByTicker.set(a.ticker, 0);
          continue;
        }
        if (
          !isSafeDefensive &&
          prevClose !== null &&
          sma50 === null &&
          ydayBar !== null &&
          ydayBar < prevClose * 0.98
        ) {
          desiredByTicker.set(a.ticker, 0);
          continue;
        }
      }

      if (acc.blockedUntilNextCycle.has(a.ticker)) {
        desiredByTicker.set(a.ticker, 0);
        continue;
      }

      desiredByTicker.set(a.ticker, (a.weightPct / 100) * totalEur);
    }

    const minTradeThreshold = Math.max(120, totalEur * 0.015);

    // Phase 1: Execute sells / trims first
    for (const [ticker, lot] of Array.from(acc.lots.entries())) {
      const info = resolvePriceAndFxEur(ticker, date);
      if (info.priceEur <= 0) continue;
      const curEur = lot.qty * info.priceEur;
      const targetEur = desiredByTicker.get(ticker) ?? 0;
      const diffEur = targetEur - curEur;

      if (targetEur === 0 && lot.qty > 0) {
        const comm = withCommissions
          ? getDefaultCommissionForType(settings, info.assetType)
          : 0;
        executeTrade(
          acc,
          recordTrades,
          date,
          'SELL',
          ticker,
          lot.qty,
          comm,
          config.strategyMode === 'MOMENTUM_SMA'
            ? 'Uscita filtro trend (prezzo < SMA)'
            : reasonLabel
        );
      } else if (diffEur < -minTradeThreshold) {
        const sellQty =
          info.priceEur >= 1200
            ? Math.floor(((-diffEur) / info.priceEur) * 100) / 100
            : Math.floor((-diffEur) / info.priceEur);
        if (sellQty > 0) {
          const comm = withCommissions
            ? getDefaultCommissionForType(settings, info.assetType)
            : 0;
          executeTrade(acc, recordTrades, date, 'SELL', ticker, sellQty, comm, reasonLabel);
        }
      }
    }

    // Phase 2: Execute buys / additions
    for (const a of targetWeights) {
      const info = resolvePriceAndFxEur(a.ticker, date);
      if (info.priceEur <= 0) continue;
      const targetEur = desiredByTicker.get(a.ticker) ?? 0;
      const curQty = acc.lots.get(a.ticker)?.qty || 0;
      const curEur = curQty * info.priceEur;
      const diffEur = targetEur - curEur;

      if (diffEur > minTradeThreshold) {
        const comm = withCommissions
          ? getDefaultCommissionForType(settings, info.assetType)
          : 0;
        const budget = Math.min(diffEur, Math.max(0, acc.cashEur - comm));
        const buyQty =
          info.priceEur >= 1200
            ? Math.floor((budget / info.priceEur) * 100) / 100
            : Math.floor(budget / info.priceEur);
        if (buyQty > 0) {
          executeTrade(acc, recordTrades, date, 'BUY', a.ticker, buyQty, comm, reasonLabel);
        }
      }
    }
  };

  const points: BacktestChartPoint[] = [];
  let peakNet = config.initialCapital;
  let peakSp500 = sp500Base || 0;
  let lastMonth = tradingDates[0].slice(0, 7);
  let lastQuarter = Math.floor((parseInt(tradingDates[0].slice(5, 7), 10) - 1) / 3);

  for (let i = 0; i < tradingDates.length; i++) {
    const d = tradingDates[i];
    const ym = d.slice(0, 7);
    const quarter = Math.floor((parseInt(d.slice(5, 7), 10) - 1) / 3);

    if (i === 0) {
      applyAllocationPass(netAcc, true, true, d, 'Ingresso iniziale simulato');
      applyAllocationPass(grossAcc, false, false, d, 'Ingresso iniziale simulato');
    } else {
      // Stop-loss check on existing lots
      if (config.stopLossPct > 0) {
        for (const [ticker, lot] of Array.from(netAcc.lots.entries())) {
          const info = resolvePriceAndFxEur(ticker, d);
          if (info.priceEur > 0 && lot.avgCostEur > 0) {
            const retPct = ((info.priceEur - lot.avgCostEur) / lot.avgCostEur) * 100;
            if (retPct <= -config.stopLossPct) {
              const comm = getDefaultCommissionForType(settings, info.assetType);
              executeTrade(
                netAcc,
                true,
                d,
                'SELL',
                ticker,
                lot.qty,
                comm,
                `Stop loss (-${config.stopLossPct}%) scattato (${formatNumber(retPct, 1)}%)`
              );
              netAcc.blockedUntilNextCycle.add(ticker);
            }
          }
        }
        for (const [ticker, lot] of Array.from(grossAcc.lots.entries())) {
          const info = resolvePriceAndFxEur(ticker, d);
          if (info.priceEur > 0 && lot.avgCostEur > 0) {
            const retPct = ((info.priceEur - lot.avgCostEur) / lot.avgCostEur) * 100;
            if (retPct <= -config.stopLossPct) {
              executeTrade(grossAcc, false, d, 'SELL', ticker, lot.qty, 0, 'Stop loss');
              grossAcc.blockedUntilNextCycle.add(ticker);
            }
          }
        }
      }

      const isNewMonth = ym !== lastMonth;
      const isNewQuarter = quarter !== lastQuarter || d.slice(0, 4) !== tradingDates[i - 1].slice(0, 4);

      const shouldRebalance =
        (config.rebalanceFrequency === 'MONTHLY' && isNewMonth) ||
        (config.rebalanceFrequency === 'QUARTERLY' && isNewQuarter) ||
        (config.strategyMode === 'MOMENTUM_SMA' &&
          config.rebalanceFrequency === 'NONE' &&
          i % 10 === 0);

      if (shouldRebalance) {
        // Allow previously stopped-out positions to re-enter on a new cycle if trend recovers
        netAcc.blockedUntilNextCycle.clear();
        grossAcc.blockedUntilNextCycle.clear();
        const reason =
          config.rebalanceFrequency === 'QUARTERLY'
            ? 'Ribilanciamento trimestrale'
            : 'Ribilanciamento mensile';
        applyAllocationPass(netAcc, true, true, d, reason);
        applyAllocationPass(grossAcc, false, false, d, reason);
      }
    }

    lastMonth = ym;
    lastQuarter = quarter;

    const netVal = markPortfolioEur(netAcc, d);
    const grossVal = markPortfolioEur(grossAcc, d);

    if (netVal.totalEur > peakNet) peakNet = netVal.totalEur;
    const drawdownPct =
      peakNet > 0 ? Number((((netVal.totalEur - peakNet) / peakNet) * 100).toFixed(2)) : 0;

    const spRaw = lookupCloseOnOrBefore(sp500Bars, d);
    const ebRaw = lookupCloseOnOrBefore(eurBenchBars, d);
    const sp500Base100 =
      spRaw !== null && sp500Base ? Number(((spRaw / sp500Base) * 100).toFixed(2)) : null;
    const eurBenchBase100 =
      ebRaw !== null && eurBenchBase ? Number(((ebRaw / eurBenchBase) * 100).toFixed(2)) : null;

    let sp500DrawdownPct: number | null = null;
    if (spRaw !== null && spRaw > 0) {
      if (spRaw > peakSp500) peakSp500 = spRaw;
      sp500DrawdownPct =
        peakSp500 > 0 ? Number((((spRaw - peakSp500) / peakSp500) * 100).toFixed(2)) : null;
    }

    points.push({
      date: d,
      dateLabel: formatDateIt(d).slice(0, 5),
      netValueEur: Number(netVal.totalEur.toFixed(2)),
      grossValueEur: Number(grossVal.totalEur.toFixed(2)),
      cashEur: Number(netVal.cashEur.toFixed(2)),
      netBase100: Number(((netVal.totalEur / config.initialCapital) * 100).toFixed(2)),
      grossBase100: Number(((grossVal.totalEur / config.initialCapital) * 100).toFixed(2)),
      sp500Base100,
      eurBenchBase100,
      drawdownPct,
      sp500DrawdownPct,
    });
  }

  const lastPt = points[points.length - 1];
  const finalValueEur = lastPt.netValueEur;
  const grossFinalValueEur = lastPt.grossValueEur;
  const totalReturnPct = Number(
    (((finalValueEur - config.initialCapital) / config.initialCapital) * 100).toFixed(2)
  );
  const grossReturnPct = Number(
    (((grossFinalValueEur - config.initialCapital) / config.initialCapital) * 100).toFixed(2)
  );
  const commissionDragEur = Number(Math.max(0, grossFinalValueEur - finalValueEur).toFixed(2));
  const commissionDragPct = Number(Math.max(0, grossReturnPct - totalReturnPct).toFixed(2));

  const sp500ReturnPct =
    lastPt.sp500Base100 !== null ? Number((lastPt.sp500Base100 - 100).toFixed(2)) : null;
  const eurBenchReturnPct =
    lastPt.eurBenchBase100 !== null ? Number((lastPt.eurBenchBase100 - 100).toFixed(2)) : null;

  const netStats = computeSeriesRiskStats(points.map((p) => p.netValueEur));
  const spSeries = points
    .map((p) => p.sp500Base100)
    .filter((v): v is number => v !== null);
  const spStats = spSeries.length >= 2 ? computeSeriesRiskStats(spSeries) : null;

  const allocationsSummary = targetWeights
    .map((a) => `${a.ticker} ${formatNumber(a.weightPct, 0)}%`)
    .join(', ')
    .slice(0, 400);

  return {
    canRun: true,
    errorMessage: '',
    warnings,
    missingHistoryTickers: [],
    startDate: tradingDates[0],
    endDate: tradingDates[tradingDates.length - 1],
    tradingDays: tradingDates.length,
    finalValueEur,
    grossFinalValueEur,
    totalReturnPct,
    grossReturnPct,
    commissionDragEur,
    commissionDragPct,
    totalCommissionsEur: Number(netAcc.totalCommissionsEur.toFixed(2)),
    tradesCount: trades.length,
    sp500ReturnPct,
    eurBenchReturnPct,
    alphaVsSp500Pct:
      sp500ReturnPct !== null ? Number((totalReturnPct - sp500ReturnPct).toFixed(2)) : null,
    alphaVsEurBenchPct:
      eurBenchReturnPct !== null
        ? Number((totalReturnPct - eurBenchReturnPct).toFixed(2))
        : null,
    maxDrawdownPct: netStats.maxDrawdownPct,
    sp500MaxDrawdownPct: spStats ? spStats.maxDrawdownPct : null,
    volatilityPct: netStats.volatilityPct,
    sp500VolatilityPct: spStats ? spStats.volatilityPct : null,
    sharpeRatio: netStats.sharpeRatio,
    sp500SharpeRatio: spStats ? spStats.sharpeRatio : null,
    winDaysPct: netStats.winDaysPct,
    bestDayPct: netStats.bestDayPct,
    worstDayPct: netStats.worstDayPct,
    allocationsSummary,
    points,
    trades,
  };
}
