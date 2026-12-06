import { reconstructPortfolioHistory } from './historyEngine';
import { formatDateIt, getTodayIsoDate } from './portfolioEngine';
import {
  MarketHistorySeries,
  MarketQuote,
  PortfolioSettings,
  Transaction,
} from '../types/portfolio';
import {
  CRYPTO_CATEGORY_LABELS,
  CRYPTO_DEFAULT_INITIAL_CAPITAL,
  CryptoAsset,
  CryptoBacktestConfig,
  CryptoBacktestPoint,
  CryptoBacktestResult,
  CryptoHistorySeries,
  CryptoMarketPulse,
  CryptoNewsItem,
  CryptoOpenPosition,
  CryptoPortfolioSettings,
  CryptoPortfolioSummary,
  CryptoQuote,
  CryptoRiskLevel,
  CryptoRiskProfile,
  CryptoRiskTier,
  CryptoRiskWarning,
  CryptoStrategyCandidateScore,
  CryptoStrategySuggestion,
  CryptoStrategySuggestionRecord,
  CryptoTechnicalAnalysis,
  CryptoTechnicalChartPoint,
  CryptoTransaction,
} from '../types/crypto';

export function normalizeCryptoSymbol(raw: string): string {
  return raw.trim().toUpperCase();
}

export function normalizeCryptoBaseCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/-(EUR|USD|USDT|USDC)$/i, '');
}

export function formatCryptoQuantity(qty: number): string {
  if (!Number.isFinite(qty)) return '0';
  const abs = Math.abs(qty);
  const decimals = abs >= 1000 ? 4 : abs >= 10 ? 6 : 8;
  return new Intl.NumberFormat('it-IT', {
    minimumFractionDigits: 0,
    maximumFractionDigits: decimals,
  }).format(qty);
}

export function formatCryptoUnitPriceEur(price: number): string {
  if (!Number.isFinite(price)) return '0,00 €';
  const abs = Math.abs(price);
  const decimals = abs >= 100 ? 2 : abs >= 1 ? 3 : 4;
  return `${new Intl.NumberFormat('it-IT', {
    minimumFractionDigits: 2,
    maximumFractionDigits: decimals,
  }).format(price)} €`;
}

export function formatCryptoSupply(val?: number | null): string {
  if (val === null || val === undefined || !Number.isFinite(val) || val <= 0) {
    return 'N/D';
  }
  if (val >= 1e9) return `${(val / 1e9).toFixed(2).replace('.', ',')} Mld`;
  if (val >= 1e6) return `${(val / 1e6).toFixed(2).replace('.', ',')} M`;
  if (val >= 1e3) return `${(val / 1e3).toFixed(1).replace('.', ',')} K`;
  return new Intl.NumberFormat('it-IT', { maximumFractionDigits: 0 }).format(val);
}

export function getCryptoAssetRiskLevel(
  asset: Pick<CryptoAsset, 'riskLevel' | 'riskTier' | 'category'>
): CryptoRiskLevel {
  if (asset.riskLevel) return asset.riskLevel;
  if (asset.category === 'STABLECOIN') return 'BASSO';
  if (asset.riskTier === 'HIGH_BETA') return 'MOLTO_ALTO';
  return 'ALTO';
}

const CRYPTO_LEVERAGE_OR_DERIVATIVE_REGEX =
  /\b(2x|3x|5x|-2x|-3x|3l|3s|bull|bear|leveraged|perp|perpetual|futures?|option|warrant|turbo)\b/i;

export function isCryptoLeveragedOrDerivative(
  asset: Pick<CryptoAsset, 'symbol' | 'baseCode' | 'name'>
): boolean {
  const hay = `${asset.symbol} ${asset.baseCode} ${asset.name}`;
  return CRYPTO_LEVERAGE_OR_DERIVATIVE_REGEX.test(hay);
}

export function getDefaultCryptoSettings(userId: string): CryptoPortfolioSettings {
  return {
    ownerId: userId,
    initialCapital: CRYPTO_DEFAULT_INITIAL_CAPITAL,
    startDate: getTodayIsoDate(),
    tradingFeePct: 0.4,
    maxSingleAssetPct: 35,
    minBtcEthCorePct: 50,
    minStableCashPct: 15,
    defaultStopLossPct: 18,
    defaultTakeProfitPct: 35,
    minPositions: 4,
    riskProfile: 'BILANCIATO',
    preferredProvider: 'AUTO',
  };
}

export function sortCryptoTransactionsChronologically(
  txs: CryptoTransaction[]
): CryptoTransaction[] {
  return [...txs].sort((a, b) => {
    const cmp = a.date.localeCompare(b.date);
    if (cmp !== 0) return cmp;
    if (a.type === b.type) return a.id.localeCompare(b.id);
    return a.type === 'BUY' ? -1 : 1;
  });
}

export function previewCryptoTradeImpact(params: {
  summary: CryptoPortfolioSummary;
  settings: CryptoPortfolioSettings;
  type: 'BUY' | 'SELL';
  symbol: string;
  baseCode: string;
  quantity: number;
  price: number;
  fxRateToEur: number;
  feeEur: number;
}): {
  grossEur: number;
  netCashImpactEur: number;
  projectedCashEur: number;
  projectedCashPct: number;
  projectedAssetWeightPct: number;
  warnings: string[];
  errors: string[];
} {
  const { summary, settings, type, symbol, baseCode, quantity, price, fxRateToEur, feeEur } = params;
  const sym = normalizeCryptoSymbol(symbol);
  const grossEur = quantity * price * fxRateToEur;
  const warnings: string[] = [];
  const errors: string[] = [];

  const existing = summary.openPositions.find(
    (p) => normalizeCryptoSymbol(p.symbolKey) === sym || p.baseCode === baseCode
  );

  if (type === 'BUY') {
    const netCashImpactEur = -(grossEur + feeEur);
    const projectedCashEur = summary.cashEur + netCashImpactEur;
    const totalAfter = Math.max(1, summary.totalPortfolioValueEur);
    const projectedCashPct = (projectedCashEur / totalAfter) * 100;
    const newPosValue = (existing?.marketValueEur || 0) + grossEur;
    const projectedAssetWeightPct = (newPosValue / totalAfter) * 100;

    if (projectedCashEur < 0) {
      errors.push('Liquidità EUR insufficiente sul conto cripto dedicato.');
    }
    if (projectedCashEur >= 0 && projectedCashPct < settings.minStableCashPct) {
      warnings.push(
        `La liquidità EUR scenderebbe al ${projectedCashPct.toFixed(1)}% (sotto la riserva minima del ${settings.minStableCashPct}%).`
      );
    }
    if (projectedAssetWeightPct > settings.maxSingleAssetPct) {
      warnings.push(
        `Il peso di ${baseCode} salirebbe al ${projectedAssetWeightPct.toFixed(1)}% (limite singolo asset: ${settings.maxSingleAssetPct}%).`
      );
    }
    return {
      grossEur,
      netCashImpactEur,
      projectedCashEur,
      projectedCashPct,
      projectedAssetWeightPct,
      warnings,
      errors,
    };
  }

  // SELL
  if (!existing || existing.quantity <= 0) {
    errors.push(`Nessuna quantità detenuta di ${baseCode} da vendere.`);
  } else if (quantity > existing.quantity + 1e-9) {
    errors.push(
      `Quantità superiore al disponibile (${formatCryptoQuantity(existing.quantity)} ${baseCode}).`
    );
  }
  const netCashImpactEur = grossEur - feeEur;
  const projectedCashEur = summary.cashEur + netCashImpactEur;
  const totalAfter = Math.max(1, summary.totalPortfolioValueEur);
  const projectedCashPct = (projectedCashEur / totalAfter) * 100;
  const remainingVal = Math.max(0, (existing?.marketValueEur || 0) - grossEur);
  const projectedAssetWeightPct = (remainingVal / totalAfter) * 100;

  return {
    grossEur,
    netCashImpactEur,
    projectedCashEur,
    projectedCashPct,
    projectedAssetWeightPct,
    warnings,
    errors,
  };
}

export function computeCryptoPortfolioSummary(
  settings: CryptoPortfolioSettings,
  transactions: CryptoTransaction[],
  quotes: CryptoQuote[],
  catalog: CryptoAsset[]
): CryptoPortfolioSummary {
  const quoteBySym = new Map<string, CryptoQuote>();
  for (const q of quotes) {
    quoteBySym.set(normalizeCryptoSymbol(q.symbolKey), q);
    quoteBySym.set(`${normalizeCryptoBaseCode(q.baseCode)}-EUR`, q);
  }
  const catalogBySym = new Map<string, CryptoAsset>();
  for (const c of catalog) {
    catalogBySym.set(normalizeCryptoSymbol(c.symbol), c);
    catalogBySym.set(`${normalizeCryptoBaseCode(c.baseCode)}-EUR`, c);
  }

  let cashEur = settings.initialCapital;
  let realizedPnlEur = 0;
  let totalFeesEur = 0;

  interface HoldingAcc {
    symbolKey: string;
    baseCode: string;
    assetName: string;
    category: CryptoAsset['category'];
    quantity: number;
    costBasisEur: number;
    lastPriceEur: number;
  }

  const holdings = new Map<string, HoldingAcc>();
  const sorted = sortCryptoTransactionsChronologically(transactions);

  for (const tx of sorted) {
    const sym = normalizeCryptoSymbol(tx.symbol);
    const baseCode = normalizeCryptoBaseCode(tx.baseCode || sym);
    const key = sym || `${baseCode}-EUR`;
    const priceEur = tx.price * tx.fxRateToEur;
    const grossEur = tx.quantity * priceEur;
    totalFeesEur += tx.feeEur;

    const acc = holdings.get(key) || {
      symbolKey: key,
      baseCode,
      assetName: tx.assetName,
      category: tx.category,
      quantity: 0,
      costBasisEur: 0,
      lastPriceEur: priceEur,
    };

    if (tx.type === 'BUY') {
      cashEur -= grossEur + tx.feeEur;
      acc.quantity += tx.quantity;
      acc.costBasisEur += grossEur + tx.feeEur;
      acc.lastPriceEur = priceEur;
      acc.assetName = tx.assetName || acc.assetName;
      acc.category = tx.category || acc.category;
    } else {
      cashEur += grossEur - tx.feeEur;
      if (acc.quantity > 0) {
        const sellQty = Math.min(acc.quantity, tx.quantity);
        const avgCost = acc.costBasisEur / acc.quantity;
        const soldCost = avgCost * sellQty;
        realizedPnlEur += sellQty * priceEur - tx.feeEur - soldCost;
        acc.quantity = Math.max(0, acc.quantity - sellQty);
        acc.costBasisEur = Math.max(0, acc.costBasisEur - soldCost);
      }
      acc.lastPriceEur = priceEur;
    }

    if (acc.quantity > 1e-9) {
      holdings.set(key, acc);
    } else {
      holdings.delete(key);
    }
  }

  let investedValueEur = 0;
  let totalCostBasisEur = 0;
  let dailyPnlSum = 0;
  let dailyCount = 0;

  const tempPositions: Array<Omit<CryptoOpenPosition, 'weightPct'>> = [];

  for (const acc of holdings.values()) {
    const q = quoteBySym.get(acc.symbolKey) || quoteBySym.get(`${acc.baseCode}-EUR`);
    const cat = catalogBySym.get(acc.symbolKey) || catalogBySym.get(`${acc.baseCode}-EUR`);
    const currentPriceEur = q && q.priceEur > 0 ? q.priceEur : acc.lastPriceEur;
    const currentPriceUsd = q && q.priceUsd > 0 ? q.priceUsd : currentPriceEur * 1.08;
    const marketValueEur = acc.quantity * currentPriceEur;
    const avgCostEur = acc.quantity > 0 ? acc.costBasisEur / acc.quantity : 0;
    const unrealizedPnlEur = marketValueEur - acc.costBasisEur;
    const unrealizedPnlPct =
      acc.costBasisEur > 0 ? (unrealizedPnlEur / acc.costBasisEur) * 100 : 0;

    let dailyPnlEur: number | null = null;
    if (q && Number.isFinite(q.change24hPct)) {
      const denom = 1 + q.change24hPct / 100;
      const prevVal = denom > 0.05 ? marketValueEur / denom : marketValueEur;
      dailyPnlEur = marketValueEur - prevVal;
      dailyPnlSum += dailyPnlEur;
      dailyCount += 1;
    }

    const riskTier: CryptoRiskTier =
      cat?.riskTier ||
      (acc.baseCode === 'BTC' || acc.baseCode === 'ETH' ? 'CORE' : 'GROWTH');

    investedValueEur += marketValueEur;
    totalCostBasisEur += acc.costBasisEur;

    tempPositions.push({
      symbolKey: acc.symbolKey,
      baseCode: acc.baseCode,
      assetName: acc.assetName,
      category: acc.category,
      riskTier,
      quantity: acc.quantity,
      avgCostEur,
      costBasisEur: acc.costBasisEur,
      currentPriceEur,
      currentPriceUsd,
      priceSource: q && q.priceEur > 0 ? 'LIVE_API' : 'LAST_EXECUTION',
      fetchedAtIso: q?.fetchedAtIso || '',
      provider: q?.provider || 'Esecuzione',
      change24hPct: q ? q.change24hPct : null,
      change7dPct: q ? q.change7dPct : null,
      change30dPct: q?.change30dPct ?? null,
      change1yPct: q?.change1yPct ?? null,
      dailyPnlEur,
      athEur: q && q.athEur > 0 ? q.athEur : null,
      athChangePct: q ? q.athChangePct : null,
      marketValueEur,
      unrealizedPnlEur,
      unrealizedPnlPct,
    });
  }

  const totalPortfolioValueEur = cashEur + investedValueEur;
  const openPositions: CryptoOpenPosition[] = tempPositions
    .map((p) => ({
      ...p,
      weightPct:
        totalPortfolioValueEur > 0
          ? (p.marketValueEur / totalPortfolioValueEur) * 100
          : 0,
    }))
    .sort((a, b) => b.marketValueEur - a.marketValueEur);

  const cashPct =
    totalPortfolioValueEur > 0 ? (cashEur / totalPortfolioValueEur) * 100 : 100;
  const stablecoinsEur = openPositions
    .filter((p) => p.category === 'STABLECOIN')
    .reduce((s, p) => s + p.marketValueEur, 0);
  const totalLiquidityEur = cashEur + stablecoinsEur;
  const liquidityPct =
    totalPortfolioValueEur > 0 ? (totalLiquidityEur / totalPortfolioValueEur) * 100 : 100;

  const nonStablePositions = openPositions.filter((p) => p.category !== 'STABLECOIN');
  const nonStableInvestedEur = Math.max(0, investedValueEur - stablecoinsEur);
  const btcEthValue = nonStablePositions
    .filter((p) => p.baseCode === 'BTC' || p.baseCode === 'ETH')
    .reduce((s, p) => s + p.marketValueEur, 0);
  const btcEthCorePct =
    nonStableInvestedEur > 0 ? (btcEthValue / nonStableInvestedEur) * 100 : 0;
  const altcoinPct = nonStableInvestedEur > 0 ? Math.max(0, 100 - btcEthCorePct) : 0;

  const unrealizedPnlEur = investedValueEur - totalCostBasisEur;
  const unrealizedPnlPct =
    totalCostBasisEur > 0 ? (unrealizedPnlEur / totalCostBasisEur) * 100 : 0;
  const totalPnlEur = totalPortfolioValueEur - settings.initialCapital;
  const totalPnlPct =
    settings.initialCapital > 0
      ? (totalPnlEur / settings.initialCapital) * 100
      : 0;

  const warnings: CryptoRiskWarning[] = [];
  if (liquidityPct < settings.minStableCashPct) {
    warnings.push({
      id: 'crypto-low-cash',
      severity: 'warning',
      title: `Riserva liquidità (EUR + Stablecoin) sotto soglia (${liquidityPct.toFixed(1)}%)`,
      detail: `Liquidità complessiva inferiore al minimo configurato (${settings.minStableCashPct}%). Riduce la capacità di accumulo sui ribassi.`,
    });
  }
  for (const pos of nonStablePositions) {
    if (pos.weightPct > settings.maxSingleAssetPct + 1) {
      warnings.push({
        id: `crypto-conc-${pos.baseCode}`,
        severity: 'warning',
        title: `Concentrazione elevata su ${pos.baseCode} (${pos.weightPct.toFixed(1)}%)`,
        detail: `Supera il limite configurato del ${settings.maxSingleAssetPct}% sul portafoglio cripto.`,
      });
    }
    if (pos.unrealizedPnlPct <= -settings.defaultStopLossPct) {
      warnings.push({
        id: `crypto-sl-${pos.baseCode}`,
        severity: 'warning',
        title: `Stop-Loss violato su ${pos.baseCode} (${pos.unrealizedPnlPct.toFixed(1)}%)`,
        detail: `Perdita oltre la soglia di -${settings.defaultStopLossPct}% configurata nel conto cripto.`,
      });
    } else if (pos.unrealizedPnlPct >= settings.defaultTakeProfitPct) {
      warnings.push({
        id: `crypto-tp-${pos.baseCode}`,
        severity: 'info',
        title: `Target Take-Profit raggiunto su ${pos.baseCode} (+${pos.unrealizedPnlPct.toFixed(1)}%)`,
        detail: `Rendimento oltre +${settings.defaultTakeProfitPct}%: valutare presa di profitto parziale per proteggere i guadagni.`,
      });
    }
  }
  if (nonStablePositions.length > 0 && btcEthCorePct < settings.minBtcEthCorePct) {
    warnings.push({
      id: 'crypto-core-ratio',
      severity: 'info',
      title: `Quota Core BTC+ETH sotto target (${btcEthCorePct.toFixed(1)}% dell'investito)`,
      detail: `Le posizioni Core rappresentano meno del ${settings.minBtcEthCorePct}% dell'esposizione cripto non-stablecoin; alto peso su altcoin più volatili.`,
    });
  }
  if (nonStablePositions.length > 0 && nonStablePositions.length < settings.minPositions) {
    warnings.push({
      id: 'crypto-min-pos',
      severity: 'info',
      title: `Diversificazione cripto parziale (${nonStablePositions.length}/${settings.minPositions} asset)`,
      detail: `Meno delle ${settings.minPositions} posizioni non-stablecoin target configurate.`,
    });
  }

  return {
    initialCapital: settings.initialCapital,
    cashEur,
    cashPct,
    stablecoinsEur,
    totalLiquidityEur,
    liquidityPct,
    investedValueEur,
    totalCostBasisEur,
    totalPortfolioValueEur,
    dailyPnlEur: dailyCount > 0 ? dailyPnlSum : null,
    unrealizedPnlEur,
    unrealizedPnlPct,
    realizedPnlEur,
    totalPnlEur,
    totalPnlPct,
    totalFeesEur,
    btcEthCorePct,
    altcoinPct,
    openPositions,
    warnings,
  };
}

function smaAt(values: number[], idx: number, period: number): number | null {
  if (idx + 1 < period) return null;
  let sum = 0;
  for (let i = idx - period + 1; i <= idx; i++) sum += values[i];
  return sum / period;
}

function emaSeries(values: number[], period: number): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (values.length < period) return out;
  let sum = 0;
  for (let i = 0; i < period; i++) sum += values[i];
  let prev = sum / period;
  out[period - 1] = prev;
  const k = 2 / (period + 1);
  for (let i = period; i < values.length; i++) {
    prev = values[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

function wilderRsi(values: number[], period = 14): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (values.length <= period) return out;
  let avgG = 0;
  let avgL = 0;
  for (let i = 1; i <= period; i++) {
    const d = values[i] - values[i - 1];
    if (d >= 0) avgG += d;
    else avgL += -d;
  }
  avgG /= period;
  avgL /= period;
  const toRsi = (g: number, l: number) =>
    l === 0 ? (g === 0 ? 50 : 100) : 100 - 100 / (1 + g / l);
  out[period] = toRsi(avgG, avgL);
  for (let i = period + 1; i < values.length; i++) {
    const d = values[i] - values[i - 1];
    avgG = (avgG * (period - 1) + (d > 0 ? d : 0)) / period;
    avgL = (avgL * (period - 1) + (d < 0 ? -d : 0)) / period;
    out[i] = toRsi(avgG, avgL);
  }
  return out;
}

export function computeCryptoTechnicalAnalysis(
  symbolKey: string,
  historySeries?: CryptoHistorySeries,
  quote?: CryptoQuote
): CryptoTechnicalAnalysis {
  const sym = normalizeCryptoSymbol(symbolKey);
  const byDate = new Map<string, number>();
  for (const b of historySeries?.bars || []) {
    if (b.date && b.close > 0) byDate.set(b.date, b.close);
  }
  if (quote && quote.priceEur > 0) {
    const d = (quote.fetchedAtIso || getTodayIsoDate()).slice(0, 10);
    byDate.set(d, quote.priceEur);
  }

  const bars = Array.from(byDate.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, close]) => ({ date, close }));

  if (bars.length === 0) {
    return {
      symbolKey: sym,
      barsCount: 0,
      latestDate: '',
      latestPriceEur: quote?.priceEur || 0,
      return7D: quote ? quote.change7dPct : null,
      return30D: null,
      return90D: null,
      return365D: null,
      sma20: null,
      sma50: null,
      sma200: null,
      distSma20Pct: null,
      distSma50Pct: null,
      distSma200Pct: null,
      rsi14: null,
      rsiState: 'ND',
      macdState: 'ND',
      volatilityAnn365Pct: null,
      high365d: null,
      low365d: null,
      drawdownFromHighPct: null,
      trendRegime: 'DATI_INSUFFICIENTI',
      technicalScore: null,
      factors: [],
      series: [],
    };
  }

  const closes = bars.map((b) => b.close);
  const ema12 = emaSeries(closes, 12);
  const ema26 = emaSeries(closes, 26);
  const macdRaw = closes.map((_, i) =>
    ema12[i] !== null && ema26[i] !== null ? ema12[i]! - ema26[i]! : null
  );
  const macdValidValues = macdRaw.filter((v): v is number => v !== null);
  const macdSigValid = emaSeries(macdValidValues, 9);
  const macdSignal: Array<number | null> = new Array(closes.length).fill(null);
  let ptr = 0;
  for (let i = 0; i < closes.length; i++) {
    if (macdRaw[i] !== null) {
      macdSignal[i] = macdSigValid[ptr] ?? null;
      ptr += 1;
    }
  }
  const rsi14Arr = wilderRsi(closes, 14);

  const series: CryptoTechnicalChartPoint[] = bars.map((b, i) => {
    const s20 = smaAt(closes, i, 20);
    const s50 = smaAt(closes, i, 50);
    const s200 = smaAt(closes, i, 200);
    let bbU: number | null = null;
    let bbL: number | null = null;
    if (s20 !== null && i + 1 >= 20) {
      let variance = 0;
      for (let j = i - 19; j <= i; j++) {
        variance += (closes[j] - s20) ** 2;
      }
      const sd = Math.sqrt(variance / 20);
      bbU = s20 + 2 * sd;
      bbL = s20 - 2 * sd;
    }
    const m = macdRaw[i];
    const ms = macdSignal[i];
    return {
      date: b.date,
      dateLabel: formatDateIt(b.date),
      close: b.close,
      sma20: s20,
      sma50: s50,
      sma200: s200,
      bbUpper: bbU,
      bbLower: bbL,
      rsi14: rsi14Arr[i],
      macd: m,
      macdSignal: ms,
      macdHist: m !== null && ms !== null ? m - ms : null,
    };
  });

  const last = series[series.length - 1];
  const pctLook = (dBack: number) => {
    if (closes.length <= dBack) return null;
    const prev = closes[closes.length - 1 - dBack];
    return prev > 0 ? Number((((last.close - prev) / prev) * 100).toFixed(2)) : null;
  };
  const distPct = (sma: number | null) =>
    sma && sma > 0 ? Number((((last.close - sma) / sma) * 100).toFixed(2)) : null;

  let volAnn: number | null = null;
  if (closes.length >= 21) {
    const window = closes.slice(-Math.min(91, closes.length));
    const rets: number[] = [];
    for (let i = 1; i < window.length; i++) {
      if (window[i - 1] > 0) rets.push((window[i] - window[i - 1]) / window[i - 1]);
    }
    if (rets.length >= 10) {
      const mean = rets.reduce((s, r) => s + r, 0) / rets.length;
      const varSum = rets.reduce((s, r) => s + (r - mean) ** 2, 0);
      const sd = Math.sqrt(varSum / (rets.length - 1));
      volAnn = Number((sd * Math.sqrt(365) * 100).toFixed(2));
    }
  }

  const high365d = Math.max(...closes.slice(-365));
  const low365d = Math.min(...closes.slice(-365));
  const drawdownFromHighPct =
    high365d > 0 ? Number((((last.close - high365d) / high365d) * 100).toFixed(2)) : null;

  const rsiState: CryptoTechnicalAnalysis['rsiState'] =
    last.rsi14 === null
      ? 'ND'
      : last.rsi14 < 30
        ? 'IPERVENDUTO'
        : last.rsi14 > 74
          ? 'IPERCOMPRATO'
          : 'NEUTRALE';

  const macdState: CryptoTechnicalAnalysis['macdState'] =
    last.macd === null || last.macdSignal === null
      ? 'ND'
      : last.macd > last.macdSignal
        ? 'RIALZISTA'
        : last.macd < last.macdSignal
          ? 'RIBASSISTA'
          : 'NEUTRALE';

  let score: number | null = null;
  const factors: Array<{ label: string; impact: number; detail: string }> = [];

  if (bars.length >= 20) {
    let s = 50;
    if (last.sma20 !== null) {
      const imp = last.close >= last.sma20 ? 10 : -10;
      s += imp;
      factors.push({
        label: 'Prezzo vs SMA 20',
        impact: imp,
        detail: `${last.close >= last.sma20 ? 'Sopra' : 'Sotto'} media 20gg (${distPct(last.sma20)}%)`,
      });
    }
    if (last.sma50 !== null) {
      const imp = last.close >= last.sma50 ? 13 : -13;
      s += imp;
      factors.push({
        label: 'Prezzo vs SMA 50',
        impact: imp,
        detail: `${last.close >= last.sma50 ? 'Sopra' : 'Sotto'} media 50gg (${distPct(last.sma50)}%)`,
      });
    }
    if (last.sma200 !== null) {
      const imp = last.close >= last.sma200 ? 14 : -14;
      s += imp;
      factors.push({
        label: 'Trend primario SMA 200',
        impact: imp,
        detail: `${last.close >= last.sma200 ? 'Sopra' : 'Sotto'} media 200gg (${distPct(last.sma200)}%)`,
      });
    }
    if (last.sma20 !== null && last.sma50 !== null) {
      const golden = last.sma20 >= last.sma50;
      factors.push({
        label: 'Incrocio SMA 20 / SMA 50',
        impact: golden ? 4 : -4,
        detail: golden ? 'SMA 20 sopra SMA 50 (struttura positiva)' : 'SMA 20 sotto SMA 50',
      });
      s += golden ? 4 : -4;
    }
    if (last.bbUpper !== null && last.bbLower !== null && last.bbUpper > last.bbLower) {
      const bbPct = Math.round(((last.close - last.bbLower) / (last.bbUpper - last.bbLower)) * 100);
      const bbDetail =
        bbPct >= 92
          ? `Vicino banda superiore (${bbPct}%)`
          : bbPct <= 10
            ? `Vicino banda inferiore (${bbPct}%)`
            : `Posizione nelle bande ${bbPct}%`;
      factors.push({
        label: 'Bande di Bollinger (20, 2σ)',
        impact: 0,
        detail: bbDetail,
      });
    }
    if (macdState === 'RIALZISTA' || macdState === 'RIBASSISTA') {
      const imp = macdState === 'RIALZISTA' ? 8 : -8;
      s += imp;
      factors.push({
        label: 'Momentum MACD',
        impact: imp,
        detail: `Linea MACD ${macdState === 'RIALZISTA' ? 'sopra' : 'sotto'} il segnale`,
      });
    }
    if (last.rsi14 !== null) {
      let imp = 0;
      if (last.rsi14 >= 46 && last.rsi14 <= 69) imp = 6;
      else if (last.rsi14 < 30) imp = 4; // Contrarian crypto bounce zone
      else if (last.rsi14 > 78) imp = -6;
      s += imp;
      factors.push({
        label: `RSI (14) = ${last.rsi14.toFixed(1)}`,
        impact: imp,
        detail: rsiState,
      });
    }
    score = Math.max(0, Math.min(100, Math.round(s)));
  }

  const trendRegime: CryptoTechnicalAnalysis['trendRegime'] =
    score === null
      ? 'DATI_INSUFFICIENTI'
      : score >= 62
        ? 'RIALZISTA'
        : score <= 38
          ? 'RIBASSISTA'
          : 'LATERALE';

  return {
    symbolKey: sym,
    barsCount: bars.length,
    latestDate: last.date,
    latestPriceEur: last.close,
    return7D: pctLook(7) ?? (quote ? quote.change7dPct : null),
    return30D: pctLook(30),
    return90D: pctLook(90),
    return365D: pctLook(364),
    sma20: last.sma20,
    sma50: last.sma50,
    sma200: last.sma200,
    distSma20Pct: distPct(last.sma20),
    distSma50Pct: distPct(last.sma50),
    distSma200Pct: distPct(last.sma200),
    rsi14: last.rsi14 ? Number(last.rsi14.toFixed(1)) : null,
    rsiState,
    macdState,
    volatilityAnn365Pct: volAnn,
    high365d,
    low365d,
    drawdownFromHighPct,
    trendRegime,
    technicalScore: score,
    factors,
    series,
  };
}

export function generateCryptoStrategySuggestions(params: {
  settings: CryptoPortfolioSettings;
  summary: CryptoPortfolioSummary;
  catalog: CryptoAsset[];
  quotes: CryptoQuote[];
  technicalBySymbol: Record<string, CryptoTechnicalAnalysis>;
  pulse: CryptoMarketPulse | null;
  news: CryptoNewsItem[];
  riskProfile: CryptoRiskProfile;
  existingRecords?: CryptoStrategySuggestionRecord[];
}): {
  candidates: CryptoStrategyCandidateScore[];
  suggestions: CryptoStrategySuggestion[];
} {
  const {
    settings,
    summary,
    catalog,
    quotes,
    technicalBySymbol,
    pulse,
    news,
    riskProfile,
    existingRecords = [],
  } = params;

  const quoteBySym = new Map<string, CryptoQuote>();
  for (const q of quotes) {
    quoteBySym.set(normalizeCryptoSymbol(q.symbolKey), q);
  }
  const posBySym = new Map(
    summary.openPositions.map((p) => [normalizeCryptoSymbol(p.symbolKey), p])
  );

  const weights =
    riskProfile === 'PRUDENTE'
      ? { tech: 0.25, cycle: 0.30, structure: 0.30, news: 0.15 }
      : riskProfile === 'DINAMICO'
        ? { tech: 0.40, cycle: 0.25, structure: 0.15, news: 0.20 }
        : { tech: 0.33, cycle: 0.27, structure: 0.23, news: 0.17 };

  const fng = pulse?.fearGreedValue ?? 50;
  const btcDom = pulse?.btcDominancePct ?? 54;
  const activeAssets = catalog.filter(
    (a) => a.active && a.category !== 'STABLECOIN' && !isCryptoLeveragedOrDerivative(a)
  );

  const candidates: CryptoStrategyCandidateScore[] = [];
  const blockedSecurityCodes = new Set<string>();
  const prudentRestrictedCodes = new Set<string>();

  for (const asset of activeAssets) {
    const sym = normalizeCryptoSymbol(asset.symbol);
    const quote = quoteBySym.get(sym);
    const pos = posBySym.get(sym);
    const tech = technicalBySymbol[sym];
    const currentPriceEur = quote?.priceEur || pos?.currentPriceEur || 0;
    const riskLevel = getCryptoAssetRiskLevel(asset);

    // 1. Technical pillar
    const techScore = tech?.technicalScore ?? 50;

    // 2. Cycle, Dominance & Macro Correlation pillar
    let cycleScore = 52;
    if (fng <= 28) {
      cycleScore += asset.riskTier === 'CORE' ? 22 : asset.riskTier === 'GROWTH' ? 6 : -14;
    } else if (fng <= 45) {
      cycleScore += asset.riskTier === 'CORE' ? 12 : 4;
    } else if (fng >= 78) {
      cycleScore -= asset.riskTier === 'HIGH_BETA' ? 20 : 10;
    } else if (fng >= 56) {
      cycleScore += asset.riskTier === 'GROWTH' ? 8 : 6;
    }
    if (btcDom >= 57) {
      cycleScore += asset.baseCode === 'BTC' ? 10 : asset.riskTier === 'HIGH_BETA' ? -10 : -3;
    } else if (btcDom > 0 && btcDom <= 48) {
      cycleScore += asset.riskTier === 'CORE' ? 0 : 8;
    }
    if (pulse && pulse.marketCapChange24hPct <= -5) {
      cycleScore -= asset.riskTier === 'CORE' ? 2 : 5;
    } else if (pulse && pulse.marketCapChange24hPct >= 3 && fng < 70) {
      cycleScore += 4;
    }
    if (pulse?.corrNasdaq30d !== null && pulse?.corrNasdaq30d !== undefined && pulse.corrNasdaq30d >= 0.7) {
      if (asset.riskTier === 'HIGH_BETA') cycleScore -= 4;
    }
    cycleScore = Math.max(0, Math.min(100, Math.round(cycleScore)));

    // 3. Risk Structure & Liquidity pillar
    let structureScore = 50;
    if (asset.riskTier === 'CORE') structureScore += riskProfile === 'PRUDENTE' ? 24 : 15;
    if (asset.riskTier === 'GROWTH') structureScore += 8;
    if (asset.riskTier === 'HIGH_BETA' || riskLevel === 'MOLTO_ALTO') {
      structureScore += riskProfile === 'DINAMICO' ? 4 : -14;
    }
    if (asset.inWatchlist) structureScore += 4;
    if (quote?.marketCapEur && quote.marketCapEur >= 10_000_000_000) {
      structureScore += 6;
    } else if (quote?.volume24hEur && quote.volume24hEur > 0 && quote.volume24hEur < 5_000_000) {
      structureScore -= 10;
    }
    if (
      quote?.athChangePct !== undefined &&
      quote.athChangePct > -6 &&
      (tech?.rsi14 ?? 50) > 72
    ) {
      structureScore -= 8;
    } else if (
      quote?.athChangePct !== undefined &&
      quote.athChangePct <= -45 &&
      tech?.trendRegime === 'RIALZISTA'
    ) {
      structureScore += 5;
    }
    if (tech?.volatilityAnn365Pct && tech.volatilityAnn365Pct > 95 && riskProfile === 'PRUDENTE') {
      structureScore -= 12;
    }
    structureScore = Math.max(0, Math.min(100, Math.round(structureScore)));

    // 4. News pillar (unconfirmed rumors weigh very little; official regulatory releases carry higher weight)
    let newsDelta = 0;
    let hasCriticalSecurityIncident = false;
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
    const nowMs = Date.now();
    for (const item of news.slice(0, 24)) {
      const normalizedRel = (item.relatedAssets || []).map(normalizeCryptoBaseCode);
      const direct = normalizedRel.includes(normalizeCryptoBaseCode(asset.baseCode));
      const macroWide =
        item.category === 'MACRO_LIQUIDITA' ||
        item.category === 'BITCOIN_ETF' ||
        item.category === 'REGOLAMENTAZIONE' ||
        item.topicTag === 'FED_BCE_LIQUIDITA' ||
        item.topicTag === 'ETF_FLUSSI' ||
        item.topicTag === 'REGOLAMENTAZIONE_MICA' ||
        item.topicTag === 'GEOPOLITICA';
      if (!direct && !macroWide) continue;
      const scopeMult = direct ? 1 : 0.35;
      const isRumour = Boolean(
        item.isUnconfirmed ||
          item.newsType === 'INDISCREZIONE' ||
          item.sourceReliability === 'BASSA'
      );
      let reliabilityMult = 1;
      if (isRumour) {
        reliabilityMult = 0.2;
      } else if (item.newsType === 'OPINIONE') {
        reliabilityMult = 0.55;
      } else if (item.newsType === 'COMUNICATO_UFFICIALE') {
        reliabilityMult = 1.15;
      }
      const mult = scopeMult * reliabilityMult;
      const mag = item.impactLevel === 'ALTO' ? 11 : item.impactLevel === 'MEDIO' ? 6 : 3;
      if (item.sentiment === 'POSITIVO') newsDelta += mag * mult;
      if (item.sentiment === 'NEGATIVO') newsDelta -= mag * 1.15 * mult;

      const itemTs = item.publishedAtMs || item.fetchedAtMs || 0;
      if (
        direct &&
        !isRumour &&
        item.sentiment === 'NEGATIVO' &&
        item.impactLevel === 'ALTO' &&
        (item.topicTag === 'HACK_EXPLOIT' || item.topicTag === 'EXCHANGE_RISCHI') &&
        (itemTs === 0 || nowMs - itemTs <= sevenDaysMs)
      ) {
        hasCriticalSecurityIncident = true;
      }
    }
    const newsScore = Math.max(0, Math.min(100, Math.round(50 + newsDelta)));

    const compositeScore = Math.max(
      0,
      Math.min(
        100,
        Math.round(
          techScore * weights.tech +
            cycleScore * weights.cycle +
            structureScore * weights.structure +
            newsScore * weights.news
        )
      )
    );

    const hasLivePrice = currentPriceEur > 0;
    const hasBars = (tech?.barsCount || 0) >= 30;
    const confidence: CryptoStrategyCandidateScore['confidence'] =
      hasLivePrice && hasBars ? 'ALTA' : hasLivePrice ? 'MEDIA' : 'BASSA';

    const reasons: string[] = [];
    if (tech?.trendRegime && tech.trendRegime !== 'DATI_INSUFFICIENTI') {
      reasons.push(`Trend ${tech.trendRegime.toLowerCase()} (tecnico ${techScore}/100)`);
    }
    if (pulse) {
      reasons.push(`Ciclo ${pulse.fearGreedLabel} (F&G ${pulse.fearGreedValue})`);
      if (
        pulse.corrNasdaq30d !== null &&
        pulse.corrNasdaq30d !== undefined &&
        pulse.corrNasdaq30d >= 0.65
      ) {
        reasons.push(`Correlazione Nasdaq 30g ${pulse.corrNasdaq30d.toFixed(2)}`);
      }
    }
    if (asset.riskTier === 'CORE') {
      reasons.push('Asset Core BTC/ETH prioritario per stabilità cripto');
    } else if (asset.riskTier === 'HIGH_BETA' || riskLevel === 'MOLTO_ALTO') {
      reasons.push('Rischio elevato / alta beta: size limitata');
    }
    if (quote?.marketCapEur && quote.marketCapEur >= 10_000_000_000) {
      reasons.push('Liquidità profonda (>10 Mld €)');
    }

    let strategyNote = '';
    if (hasCriticalSecurityIncident) {
      blockedSecurityCodes.add(normalizeCryptoBaseCode(asset.baseCode));
      strategyNote = 'Acquisti sospesi per allarme sicurezza/hack confermato negli ultimi 7 giorni.';
      reasons.unshift(strategyNote);
    } else if (
      riskProfile === 'PRUDENTE' &&
      (asset.riskTier === 'HIGH_BETA' || riskLevel === 'MOLTO_ALTO')
    ) {
      prudentRestrictedCodes.add(normalizeCryptoBaseCode(asset.baseCode));
      strategyNote = 'Escluso da nuovi acquisti nel profilo Prudente.';
    }

    candidates.push({
      symbolKey: sym,
      baseCode: asset.baseCode,
      name: asset.name,
      category: asset.category,
      riskTier: asset.riskTier,
      riskLevel,
      inPortfolio: Boolean(pos),
      currentPriceEur,
      portfolioWeightPct: pos?.weightPct || 0,
      portfolioPnlPct: pos?.unrealizedPnlPct || 0,
      compositeScore,
      confidence,
      pillars: {
        technical: techScore,
        cycleSentiment: cycleScore,
        riskStructure: structureScore,
        newsCatalyst: newsScore,
      },
      keyReasons: reasons,
      strategyNote: strategyNote || undefined,
    });
  }

  candidates.sort((a, b) => b.compositeScore - a.compositeScore);

  const decidedKeys = new Set(
    existingRecords
      .filter((r) => r.status === 'APPLIED' || r.status === 'IGNORED')
      .map((r) => r.suggestionKey)
  );
  const ymSuffix = getTodayIsoDate().slice(0, 7).replace('-', '');

  const suggestions: CryptoStrategySuggestion[] = [];
  let priorityOrder = 1;
  const minCashEur = (summary.totalPortfolioValueEur * settings.minStableCashPct) / 100;
  let investableCash = Math.min(
    summary.cashEur,
    Math.max(0, summary.totalLiquidityEur - minCashEur)
  );
  const feeMult = Math.max(0, settings.tradingFeePct) / 100;

  const nonStableCount = summary.openPositions.filter((p) => p.category !== 'STABLECOIN').length;
  const coreUnderweight =
    nonStableCount > 0 && summary.btcEthCorePct < settings.minBtcEthCorePct;
  const needMorePositions = nonStableCount < settings.minPositions;

  // Priority 1: Stop-Loss, Security De-risk, Overweight trim, Core Rebalance, Take-Profit
  for (const pos of summary.openPositions) {
    if (pos.category === 'STABLECOIN') continue;
    const cand = candidates.find((c) => c.symbolKey === pos.symbolKey);
    const comp = cand?.compositeScore ?? 50;
    const pillars = cand?.pillars ?? {
      technical: 50,
      cycleSentiment: 50,
      riskStructure: 50,
      newsCatalyst: 50,
    };

    if (pos.unrealizedPnlPct <= -settings.defaultStopLossPct) {
      const fullExit = comp < 45;
      const qty = fullExit ? pos.quantity : pos.quantity * 0.5;
      const amtEur = qty * pos.currentPriceEur;
      const suggestionKey = `CRYPTO_SL_${pos.baseCode}_${ymSuffix}`;
      if (!decidedKeys.has(suggestionKey)) {
        suggestions.push({
          suggestionKey,
          action: fullExit ? 'SELL' : 'REDUCE',
          symbol: pos.symbolKey,
          baseCode: pos.baseCode,
          assetName: pos.assetName,
          category: pos.category,
          suggestedPriceEur: pos.currentPriceEur,
          suggestedQuantity: Number(qty.toFixed(8)),
          suggestedAmountEur: Number(amtEur.toFixed(2)),
          estimatedFeeEur: Number((amtEur * feeMult).toFixed(2)),
          compositeScore: comp,
          confidence: cand?.confidence || 'MEDIA',
          pillars,
          rationale: `Stop-loss violato (${pos.unrealizedPnlPct.toFixed(1)}% vs soglia -${settings.defaultStopLossPct}%). Protezione capitale cripto.`,
          riskNote: fullExit
            ? 'Chiusura completa per debolezza tecnica.'
            : 'Dimezzamento esposizione in attesa di stabilizzazione.',
          priorityOrder: priorityOrder++,
        });
      }
      continue;
    }

    if (blockedSecurityCodes.has(normalizeCryptoBaseCode(pos.baseCode))) {
      const qty = pos.quantity * 0.5;
      const amtEur = qty * pos.currentPriceEur;
      const suggestionKey = `CRYPTO_SEC_${pos.baseCode}_${ymSuffix}`;
      if (!decidedKeys.has(suggestionKey)) {
        suggestions.push({
          suggestionKey,
          action: 'REDUCE',
          symbol: pos.symbolKey,
          baseCode: pos.baseCode,
          assetName: pos.assetName,
          category: pos.category,
          suggestedPriceEur: pos.currentPriceEur,
          suggestedQuantity: Number(qty.toFixed(8)),
          suggestedAmountEur: Number(amtEur.toFixed(2)),
          estimatedFeeEur: Number((amtEur * feeMult).toFixed(2)),
          compositeScore: comp,
          confidence: cand?.confidence || 'MEDIA',
          pillars,
          rationale: `Allarme sicurezza/hack recente confermato su ${pos.baseCode}: riduzione prudenziale del 50%.`,
          riskNote: 'Protezione operativa da eventi tecnici o di controparte.',
          priorityOrder: priorityOrder++,
        });
      }
      continue;
    }

    if (pos.weightPct > settings.maxSingleAssetPct + 1.5) {
      const targetEur = (summary.totalPortfolioValueEur * settings.maxSingleAssetPct) / 100;
      const excessEur = Math.max(250, pos.marketValueEur - targetEur);
      const qty = Math.min(pos.quantity, excessEur / Math.max(0.0001, pos.currentPriceEur));
      const suggestionKey = `CRYPTO_REBAL_${pos.baseCode}_${ymSuffix}`;
      if (!decidedKeys.has(suggestionKey)) {
        suggestions.push({
          suggestionKey,
          action: 'REDUCE',
          symbol: pos.symbolKey,
          baseCode: pos.baseCode,
          assetName: pos.assetName,
          category: pos.category,
          suggestedPriceEur: pos.currentPriceEur,
          suggestedQuantity: Number(qty.toFixed(8)),
          suggestedAmountEur: Number((qty * pos.currentPriceEur).toFixed(2)),
          estimatedFeeEur: Number((qty * pos.currentPriceEur * feeMult).toFixed(2)),
          compositeScore: comp,
          confidence: cand?.confidence || 'MEDIA',
          pillars,
          rationale: `Peso di ${pos.baseCode} al ${pos.weightPct.toFixed(1)}% oltre il tetto del ${settings.maxSingleAssetPct}%. Ribilanciamento della concentrazione.`,
          riskNote: 'Riduce il rischio specifico singolo token.',
          priorityOrder: priorityOrder++,
        });
      }
      continue;
    }

    if (coreUnderweight && pos.riskTier !== 'CORE' && comp < 46 && pos.weightPct > 8) {
      const qty = pos.quantity * 0.3;
      const amtEur = qty * pos.currentPriceEur;
      const suggestionKey = `CRYPTO_CORE_REBAL_${pos.baseCode}_${ymSuffix}`;
      if (!decidedKeys.has(suggestionKey) && amtEur >= 250) {
        suggestions.push({
          suggestionKey,
          action: 'REDUCE',
          symbol: pos.symbolKey,
          baseCode: pos.baseCode,
          assetName: pos.assetName,
          category: pos.category,
          suggestedPriceEur: pos.currentPriceEur,
          suggestedQuantity: Number(qty.toFixed(8)),
          suggestedAmountEur: Number(amtEur.toFixed(2)),
          estimatedFeeEur: Number((amtEur * feeMult).toFixed(2)),
          compositeScore: comp,
          confidence: cand?.confidence || 'MEDIA',
          pillars,
          rationale: `Quota Core BTC+ETH sotto target (${summary.btcEthCorePct.toFixed(1)}% vs ${settings.minBtcEthCorePct}%) e punteggio debole su ${pos.baseCode} (${comp}/100): alleggerimento del 30%.`,
          riskNote: 'Libera liquidità per riallineare la base BTC/ETH.',
          priorityOrder: priorityOrder++,
        });
      }
      continue;
    }

    if (comp <= 34 && pos.weightPct >= 3) {
      const posTech = technicalBySymbol[pos.symbolKey];
      const fullExit = comp <= 24 && posTech?.trendRegime === 'RIBASSISTA';
      const qty = fullExit ? pos.quantity : pos.quantity * 0.5;
      const amtEur = qty * pos.currentPriceEur;
      const suggestionKey = fullExit
        ? `CRYPTO_EXIT_${pos.baseCode}_${ymSuffix}`
        : `CRYPTO_DETER_${pos.baseCode}_${ymSuffix}`;
      if (!decidedKeys.has(suggestionKey) && (fullExit || amtEur >= 250)) {
        suggestions.push({
          suggestionKey,
          action: fullExit ? 'SELL' : 'REDUCE',
          symbol: pos.symbolKey,
          baseCode: pos.baseCode,
          assetName: pos.assetName,
          category: pos.category,
          suggestedPriceEur: pos.currentPriceEur,
          suggestedQuantity: Number(qty.toFixed(8)),
          suggestedAmountEur: Number(amtEur.toFixed(2)),
          estimatedFeeEur: Number((amtEur * feeMult).toFixed(2)),
          compositeScore: comp,
          confidence: cand?.confidence || 'MEDIA',
          pillars,
          rationale: fullExit
            ? `Deterioramento critico multi-fattore su ${pos.baseCode} (${comp}/100, trend ribassista): uscita integrale preventiva.`
            : `Quadro tecnico/notizie indebolito su ${pos.baseCode} (${comp}/100): alleggerimento difensivo del 50%.`,
          riskNote: fullExit
            ? 'Protegge il capitale prima di un eventuale stop-loss.'
            : 'Riduce la volatilità attesa mantenendo metà posizione.',
          priorityOrder: priorityOrder++,
        });
      }
      continue;
    }

    if (
      summary.liquidityPct < settings.minStableCashPct - 2 &&
      pos.weightPct >= 6 &&
      comp < 54
    ) {
      const targetLiquidityEur = (summary.totalPortfolioValueEur * settings.minStableCashPct) / 100;
      const neededCashEur = Math.max(250, targetLiquidityEur - summary.totalLiquidityEur);
      const trimAmtEur = Math.min(pos.marketValueEur * 0.45, neededCashEur);
      const qty = Math.min(pos.quantity, trimAmtEur / Math.max(0.0001, pos.currentPriceEur));
      const amtEur = qty * pos.currentPriceEur;
      const suggestionKey = `CRYPTO_CASH_${pos.baseCode}_${ymSuffix}`;
      if (!decidedKeys.has(suggestionKey) && amtEur >= 250) {
        suggestions.push({
          suggestionKey,
          action: 'REDUCE',
          symbol: pos.symbolKey,
          baseCode: pos.baseCode,
          assetName: pos.assetName,
          category: pos.category,
          suggestedPriceEur: pos.currentPriceEur,
          suggestedQuantity: Number(qty.toFixed(8)),
          suggestedAmountEur: Number(amtEur.toFixed(2)),
          estimatedFeeEur: Number((amtEur * feeMult).toFixed(2)),
          compositeScore: comp,
          confidence: cand?.confidence || 'MEDIA',
          pillars,
          rationale: `Liquidità EUR + stablecoin sotto la soglia minima (${summary.liquidityPct.toFixed(1)}% vs ${settings.minStableCashPct}%): riduzione parziale di ${pos.baseCode}.`,
          riskNote: 'Ripristina la riserva difensiva del portafoglio crypto.',
          priorityOrder: priorityOrder++,
        });
      }
      continue;
    }

    if (pos.unrealizedPnlPct >= settings.defaultTakeProfitPct && (fng >= 72 || pos.weightPct > 22)) {
      const qty = pos.quantity * 0.25;
      const amtEur = qty * pos.currentPriceEur;
      const suggestionKey = `CRYPTO_TP_${pos.baseCode}_${ymSuffix}`;
      if (!decidedKeys.has(suggestionKey)) {
        suggestions.push({
          suggestionKey,
          action: 'REDUCE',
          symbol: pos.symbolKey,
          baseCode: pos.baseCode,
          assetName: pos.assetName,
          category: pos.category,
          suggestedPriceEur: pos.currentPriceEur,
          suggestedQuantity: Number(qty.toFixed(8)),
          suggestedAmountEur: Number(amtEur.toFixed(2)),
          estimatedFeeEur: Number((amtEur * feeMult).toFixed(2)),
          compositeScore: comp,
          confidence: cand?.confidence || 'MEDIA',
          pillars,
          rationale: `Target Take-Profit raggiunto (+${pos.unrealizedPnlPct.toFixed(1)}%) con sentiment caldo (F&G ${fng}): consolidamento parziale del 25%.`,
          riskNote: 'Blocca parte del profitto mantenendo il 75% della posizione.',
          priorityOrder: priorityOrder++,
        });
      }
    }
  }

  // Priority 2: Accumulate Core / Best ranked candidates if investable cash >= 500€
  const buyOrder = [...candidates]
    .filter((c) => {
      if (c.currentPriceEur <= 0) return false;
      if (c.portfolioWeightPct >= settings.maxSingleAssetPct - 2) return false;
      const code = normalizeCryptoBaseCode(c.baseCode);
      if (blockedSecurityCodes.has(code)) return false;
      if (prudentRestrictedCodes.has(code)) return false;
      return true;
    })
    .sort((a, b) => {
      const aBoost =
        (coreUnderweight && a.riskTier === 'CORE' ? 12 : 0) +
        (needMorePositions && !a.inPortfolio ? 7 : 0);
      const bBoost =
        (coreUnderweight && b.riskTier === 'CORE' ? 12 : 0) +
        (needMorePositions && !b.inPortfolio ? 7 : 0);
      return b.compositeScore + bBoost - (a.compositeScore + aBoost);
    });

  const minScoreBuy = fng >= 78 ? 64 : needMorePositions ? 50 : 56;
  const sizingDivisor = fng >= 75 ? 5.5 : riskProfile === 'PRUDENTE' ? 4.5 : 3.5;

  for (const cand of buyOrder) {
    if (suggestions.length >= 6 || investableCash < 500) break;
    if (cand.compositeScore < minScoreBuy) continue;

    const action = cand.inPortfolio ? 'INCREASE' : 'BUY';
    const suggestionKey = `CRYPTO_${action}_${cand.baseCode}_${ymSuffix}`;
    if (decidedKeys.has(suggestionKey)) continue;

    const maxAllowedValueEur =
      (summary.totalPortfolioValueEur * settings.maxSingleAssetPct) / 100;
    const currentPosVal =
      (cand.portfolioWeightPct / 100) * summary.totalPortfolioValueEur;
    const roomEur = Math.max(0, maxAllowedValueEur - currentPosVal);
    if (roomEur < 500) continue;

    const trancheTarget = Math.min(
      investableCash * 0.45,
      summary.totalPortfolioValueEur / sizingDivisor,
      cand.riskTier === 'HIGH_BETA' ? 7500 : 18000,
      roomEur
    );
    if (trancheTarget < 500) continue;

    const qty = trancheTarget / cand.currentPriceEur;
    suggestions.push({
      suggestionKey,
      action,
      symbol: cand.symbolKey,
      baseCode: cand.baseCode,
      assetName: cand.name,
      category: cand.category,
      suggestedPriceEur: cand.currentPriceEur,
      suggestedQuantity: Number(qty.toFixed(8)),
      suggestedAmountEur: Number(trancheTarget.toFixed(2)),
      estimatedFeeEur: Number((trancheTarget * feeMult).toFixed(2)),
      compositeScore: cand.compositeScore,
      confidence: cand.confidence,
      pillars: cand.pillars,
      rationale: `${cand.keyReasons.slice(0, 2).join(' · ')}. Accumulo graduale a tranche (${CRYPTO_CATEGORY_LABELS[cand.category]}).`,
      riskNote:
        fng >= 76
          ? 'Sentiment euforico: dimensione tranche ridotta.'
          : 'Operazione spot senza leva, conforme al tetto singolo asset.',
      priorityOrder: priorityOrder++,
    });

    investableCash -= trancheTarget * (1 + feeMult);
  }

  return { candidates, suggestions };
}

function buildContinuousDateRange(startIso: string, endIso: string): string[] {
  const start = new Date(`${startIso}T00:00:00Z`);
  const end = new Date(`${endIso}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) {
    return [endIso];
  }
  const diffDays = Math.round((end.getTime() - start.getTime()) / 86400000);
  const clampedStart =
    diffDays > 1095 ? new Date(end.getTime() - 1095 * 86400000) : start;
  const out: string[] = [];
  for (let cur = new Date(clampedStart); cur <= end; cur.setUTCDate(cur.getUTCDate() + 1)) {
    out.push(cur.toISOString().slice(0, 10));
  }
  return out;
}

export function buildCryptoPortfolioCurve(params: {
  settings: CryptoPortfolioSettings;
  transactions: CryptoTransaction[];
  historySeries: CryptoHistorySeries[];
  quotes: CryptoQuote[];
}): Array<{
  date: string;
  dateLabel: string;
  portfolioEur: number;
  btcBase100: number | null;
  portfolioBase100: number;
}> {
  const { settings, transactions, historySeries, quotes } = params;
  const sortedTx = sortCryptoTransactionsChronologically(transactions);
  const today = getTodayIsoDate();
  const startDate =
    sortedTx[0]?.date && sortedTx[0].date <= today
      ? sortedTx[0].date
      : settings.startDate && settings.startDate <= today
        ? settings.startDate
        : today;

  const histBySym = new Map<string, Map<string, number>>();
  for (const h of historySeries) {
    const sym = normalizeCryptoSymbol(h.symbolKey);
    const m = new Map<string, number>();
    for (const b of h.bars) {
      if (b.date && b.close > 0) m.set(b.date, b.close);
    }
    histBySym.set(sym, m);
  }
  for (const q of quotes) {
    const sym = normalizeCryptoSymbol(q.symbolKey);
    const m = histBySym.get(sym) || new Map<string, number>();
    if (q.priceEur > 0) m.set(today, q.priceEur);
    histBySym.set(sym, m);
  }

  // Continuous calendar dates from startDate to today (24/7 market with zero gaps)
  const dates = buildContinuousDateRange(startDate, today);
  if (dates.length === 0) return [];

  const btcMap = histBySym.get('BTC-EUR');
  let firstBtc: number | null = null;
  let lastBtc: number | null = null;
  const lastPriceBySym = new Map<string, number>();

  let cash = settings.initialCapital;
  const qtyMap = new Map<string, number>();
  let txIdx = 0;

  return dates.map((d) => {
    while (txIdx < sortedTx.length && sortedTx[txIdx].date <= d) {
      const tx = sortedTx[txIdx];
      const sym = normalizeCryptoSymbol(tx.symbol);
      const pxEur = tx.price * tx.fxRateToEur;
      lastPriceBySym.set(sym, pxEur);
      if (tx.type === 'BUY') {
        cash -= tx.quantity * pxEur + tx.feeEur;
        qtyMap.set(sym, (qtyMap.get(sym) || 0) + tx.quantity);
      } else {
        cash += tx.quantity * pxEur - tx.feeEur;
        qtyMap.set(sym, Math.max(0, (qtyMap.get(sym) || 0) - tx.quantity));
      }
      txIdx += 1;
    }

    let invested = 0;
    for (const [sym, qVal] of qtyMap.entries()) {
      if (qVal <= 1e-9) continue;
      const histPx = histBySym.get(sym)?.get(d);
      const px = histPx || lastPriceBySym.get(sym) || 0;
      if (histPx) lastPriceBySym.set(sym, histPx);
      invested += qVal * px;
    }

    const totalEur = Math.max(0, cash + invested);
    const btcPx = btcMap?.get(d) ?? lastBtc;
    if (btcPx) {
      lastBtc = btcPx;
      if (firstBtc === null) firstBtc = btcPx;
    }

    return {
      date: d,
      dateLabel: formatDateIt(d),
      portfolioEur: Number(totalEur.toFixed(2)),
      portfolioBase100: Number(
        ((totalEur / Math.max(1, settings.initialCapital)) * 100).toFixed(2)
      ),
      btcBase100:
        btcPx && firstBtc
          ? Number(((btcPx / firstBtc) * 100).toFixed(2))
          : null,
    };
  });
}

export function runCryptoBacktest(params: {
  config: CryptoBacktestConfig;
  historySeries: CryptoHistorySeries[];
}): CryptoBacktestResult {
  const { config, historySeries } = params;
  const horizonDays = config.horizon === '3M' ? 90 : config.horizon === '6M' ? 180 : 365;

  const targetAllocs =
    config.mode === 'BTC_ETH_CORE'
      ? [
          { symbol: 'BTC-EUR', weightPct: 60 },
          { symbol: 'ETH-EUR', weightPct: 40 },
        ]
      : config.allocations.filter((a) => a.weightPct > 0);

  if (targetAllocs.length === 0) {
    return {
      canRun: false,
      errorMessage: 'Configura almeno un asset con peso > 0%.',
      startDate: '',
      endDate: '',
      daysCount: 0,
      finalValueEur: config.initialCapital,
      totalReturnPct: 0,
      btcReturnPct: null,
      ethReturnPct: null,
      alphaVsBtcPct: null,
      totalFeesEur: 0,
      tradesCount: 0,
      maxDrawdownPct: 0,
      volatilityAnnPct: 0,
      sharpeRatio: null,
      winDaysPct: 0,
      points: [],
    };
  }

  const histBySym = new Map<string, Map<string, number>>();
  for (const h of historySeries) {
    const m = new Map<string, number>();
    for (const b of h.bars) {
      if (b.date && b.close > 0) m.set(b.date, b.close);
    }
    histBySym.set(normalizeCryptoSymbol(h.symbolKey), m);
  }

  const primarySym = normalizeCryptoSymbol(targetAllocs[0].symbol);
  const btcDates = Array.from((histBySym.get('BTC-EUR') || histBySym.get(primarySym) || new Map()).keys()).sort();

  if (btcDates.length < 20) {
    return {
      canRun: false,
      errorMessage: 'Dati storici insufficienti: premi "Aggiorna Cripto" per scaricare lo storico 365gg.',
      startDate: '',
      endDate: '',
      daysCount: 0,
      finalValueEur: config.initialCapital,
      totalReturnPct: 0,
      btcReturnPct: null,
      ethReturnPct: null,
      alphaVsBtcPct: null,
      totalFeesEur: 0,
      tradesCount: 0,
      maxDrawdownPct: 0,
      volatilityAnnPct: 0,
      sharpeRatio: null,
      winDaysPct: 0,
      points: [],
    };
  }

  const simDates = btcDates.slice(-Math.min(horizonDays, btcDates.length));
  const feeRate = Math.max(0, config.feePct) / 100;
  const totalAllocPct = targetAllocs.reduce((s, a) => s + a.weightPct, 0);
  const investableRatio = Math.max(0, Math.min(1, (100 - config.minCashPct) / 100));

  let cash = config.initialCapital;
  const qty = new Map<string, number>();
  const entryPx = new Map<string, number>();
  const lastKnownPx = new Map<string, number>();
  let totalFees = 0;
  let tradesCount = 0;
  let peakVal = config.initialCapital;
  let maxDd = 0;

  const btcMap = histBySym.get('BTC-EUR');
  const ethMap = histBySym.get('ETH-EUR');
  let firstBtc: number | null = null;
  let firstEth: number | null = null;

  const points: CryptoBacktestPoint[] = [];
  const dailyRets: number[] = [];
  let prevTotal = config.initialCapital;

  simDates.forEach((date, idx) => {
    for (const a of targetAllocs) {
      const sym = normalizeCryptoSymbol(a.symbol);
      const px = histBySym.get(sym)?.get(date);
      if (px && px > 0) lastKnownPx.set(sym, px);
    }

    const totalBefore =
      cash +
      targetAllocs.reduce((sum, a) => {
        const sym = normalizeCryptoSymbol(a.symbol);
        return sum + (qty.get(sym) || 0) * (lastKnownPx.get(sym) || 0);
      }, 0);

    // Stop loss check on active positions
    if (config.stopLossPct > 0) {
      for (const a of targetAllocs) {
        const sym = normalizeCryptoSymbol(a.symbol);
        const q = qty.get(sym) || 0;
        const px = lastKnownPx.get(sym) || 0;
        const ep = entryPx.get(sym) || 0;
        if (q > 0 && px > 0 && ep > 0 && ((px - ep) / ep) * 100 <= -config.stopLossPct) {
          const proceeds = q * px;
          const fee = proceeds * feeRate;
          cash += proceeds - fee;
          totalFees += fee;
          tradesCount += 1;
          qty.set(sym, 0);
          entryPx.delete(sym);
        }
      }
    }

    const isRebalanceDay =
      idx === 0 ||
      (config.rebalance === 'WEEKLY' && idx % 7 === 0) ||
      (config.rebalance === 'MONTHLY' && idx % 30 === 0);

    if (isRebalanceDay || config.mode === 'MOMENTUM_SMA50') {
      const fullBars = btcDates.indexOf(date);
      const canAct = idx === 0 || config.rebalance !== 'NONE' || config.mode === 'MOMENTUM_SMA50';
      if (canAct && (isRebalanceDay || idx % 7 === 0)) {
        for (const a of targetAllocs) {
          const sym = normalizeCryptoSymbol(a.symbol);
          const px = lastKnownPx.get(sym) || 0;
          if (px <= 0) continue;

          let targetWeight = (a.weightPct / Math.max(1, totalAllocPct)) * investableRatio;
          if (config.mode === 'MOMENTUM_SMA50') {
            // Causal 50-day SMA (uses strictly prior bars)
            const m = histBySym.get(sym);
            if (m && fullBars >= 50) {
              let sum50 = 0;
              let cnt = 0;
              for (let k = fullBars - 50; k < fullBars; k++) {
                const p = m.get(btcDates[k]);
                if (p && p > 0) {
                  sum50 += p;
                  cnt += 1;
                }
              }
              if (cnt >= 35 && px < sum50 / cnt) {
                targetWeight = 0;
              }
            }
          }

          const targetEur = totalBefore * targetWeight;
          const currentEur = (qty.get(sym) || 0) * px;
          const diffEur = targetEur - currentEur;

          if (Math.abs(diffEur) > Math.max(50, totalBefore * 0.015)) {
            if (diffEur > 0 && cash > 50) {
              const buyBudget = Math.min(diffEur, cash / (1 + feeRate));
              if (buyBudget > 50) {
                const fee = buyBudget * feeRate;
                cash -= buyBudget + fee;
                qty.set(sym, (qty.get(sym) || 0) + buyBudget / px);
                entryPx.set(sym, px);
                totalFees += fee;
                tradesCount += 1;
              }
            } else if (diffEur < 0 && currentEur > 50) {
              const sellEur = Math.min(-diffEur, currentEur);
              const sellQ = Math.min(qty.get(sym) || 0, sellEur / px);
              if (sellQ * px > 50) {
                const gross = sellQ * px;
                const fee = gross * feeRate;
                cash += gross - fee;
                qty.set(sym, Math.max(0, (qty.get(sym) || 0) - sellQ));
                totalFees += fee;
                tradesCount += 1;
              }
            }
          }
        }
      }
    }

    const totalAfter =
      cash +
      targetAllocs.reduce((sum, a) => {
        const sym = normalizeCryptoSymbol(a.symbol);
        return sum + (qty.get(sym) || 0) * (lastKnownPx.get(sym) || 0);
      }, 0);

    if (totalAfter > peakVal) peakVal = totalAfter;
    const dd = peakVal > 0 ? ((totalAfter - peakVal) / peakVal) * 100 : 0;
    if (dd < maxDd) maxDd = dd;

    if (idx > 0 && prevTotal > 0) {
      dailyRets.push((totalAfter - prevTotal) / prevTotal);
    }
    prevTotal = totalAfter;

    const bPx = btcMap?.get(date) || null;
    if (bPx && firstBtc === null) firstBtc = bPx;
    const ePx = ethMap?.get(date) || null;
    if (ePx && firstEth === null) firstEth = ePx;

    points.push({
      date,
      dateLabel: formatDateIt(date),
      portfolioValueEur: Number(totalAfter.toFixed(2)),
      portfolioBase100: Number(((totalAfter / config.initialCapital) * 100).toFixed(2)),
      btcBase100: bPx && firstBtc ? Number(((bPx / firstBtc) * 100).toFixed(2)) : null,
      ethBase100: ePx && firstEth ? Number(((ePx / firstEth) * 100).toFixed(2)) : null,
      drawdownPct: Number(dd.toFixed(2)),
    });
  });

  const finalVal = points[points.length - 1]?.portfolioValueEur ?? config.initialCapital;
  const totalReturnPct = ((finalVal - config.initialCapital) / config.initialCapital) * 100;
  const lastPt = points[points.length - 1];
  const btcRet = lastPt?.btcBase100 !== null ? Number((lastPt.btcBase100 - 100).toFixed(2)) : null;
  const ethRet = lastPt?.ethBase100 !== null ? Number((lastPt.ethBase100 - 100).toFixed(2)) : null;

  let volAnn = 0;
  let sharpe: number | null = null;
  if (dailyRets.length >= 10) {
    const mean = dailyRets.reduce((s, r) => s + r, 0) / dailyRets.length;
    const varSum = dailyRets.reduce((s, r) => s + (r - mean) ** 2, 0);
    const sd = Math.sqrt(varSum / (dailyRets.length - 1));
    volAnn = Number((sd * Math.sqrt(365) * 100).toFixed(2));
    sharpe = sd > 0 ? Number(((mean * 365) / (sd * Math.sqrt(365))).toFixed(2)) : null;
  }
  const winDays = dailyRets.filter((r) => r > 0).length;

  return {
    canRun: true,
    errorMessage: '',
    startDate: simDates[0],
    endDate: simDates[simDates.length - 1],
    daysCount: simDates.length,
    finalValueEur: Number(finalVal.toFixed(2)),
    totalReturnPct: Number(totalReturnPct.toFixed(2)),
    btcReturnPct: btcRet,
    ethReturnPct: ethRet,
    alphaVsBtcPct: btcRet !== null ? Number((totalReturnPct - btcRet).toFixed(2)) : null,
    totalFeesEur: Number(totalFees.toFixed(2)),
    tradesCount,
    maxDrawdownPct: Number(maxDd.toFixed(2)),
    volatilityAnnPct: volAnn,
    sharpeRatio: sharpe,
    winDaysPct:
      dailyRets.length > 0 ? Number(((winDays / dailyRets.length) * 100).toFixed(1)) : 0,
    points,
  };
}

export interface CryptoHighImpactAlert {
  id: string;
  title: string;
  sourceName: string;
  sourceUrl: string;
  publishedDate: string;
  sentiment: CryptoNewsItem['sentiment'];
  topicLabel: string;
  exposedPositions: string[];
  exposedCatalog: string[];
  impactSummary: string;
  isUnconfirmed: boolean;
}

export function evaluateCryptoHighImpactAlerts(
  news: CryptoNewsItem[],
  catalog: CryptoAsset[],
  openPositions: CryptoOpenPosition[]
): CryptoHighImpactAlert[] {
  const heldSet = new Set(openPositions.map((p) => normalizeCryptoBaseCode(p.baseCode)));
  const catalogSet = new Set(
    catalog.filter((c) => c.active).map((c) => normalizeCryptoBaseCode(c.baseCode))
  );
  const cutoffMs = Date.now() - 5 * 24 * 60 * 60 * 1000;

  return news
    .filter((item) => {
      const ts = item.publishedAtMs || Date.parse(`${item.publishedDate}T12:00:00Z`) || item.fetchedAtMs;
      if (ts > 0 && ts < cutoffMs) return false;
      if (item.impactLevel === 'ALTO') return true;
      return (
        item.topicTag === 'HACK_EXPLOIT' ||
        item.topicTag === 'STABLECOIN_PEG' ||
        item.topicTag === 'EXCHANGE_RISCHI'
      );
    })
    .slice(0, 6)
    .map((item) => {
      const assets = (item.relatedAssets || []).map(normalizeCryptoBaseCode);
      const exposedPositions = assets.filter((a) => heldSet.has(a));
      const exposedCatalog = assets.filter((a) => catalogSet.has(a));
      return {
        id: item.id,
        title: item.title,
        sourceName: item.sourceName,
        sourceUrl: item.sourceUrl,
        publishedDate: item.publishedDate,
        sentiment: item.sentiment,
        topicLabel: item.topicTag || item.category,
        exposedPositions,
        exposedCatalog,
        impactSummary:
          item.portfolioImpactNote || item.interpretation || item.summary.slice(0, 220),
        isUnconfirmed: Boolean(item.isUnconfirmed || item.newsType === 'INDISCREZIONE'),
      };
    });
}

export interface GlobalCombinedCurvePoint {
  date: string;
  dateLabel: string;
  globalEur: number;
  titoliEur: number;
  cryptoEur: number;
  globalBase100: number;
  titoliBase100: number;
  cryptoBase100: number;
}

export function buildGlobalCombinedCurve(params: {
  titoliSettings: PortfolioSettings;
  titoliTransactions: Transaction[];
  marketHistory: MarketHistorySeries[];
  marketQuotes: MarketQuote[];
  cryptoSettings: CryptoPortfolioSettings;
  cryptoTransactions: CryptoTransaction[];
  cryptoHistory: CryptoHistorySeries[];
  cryptoQuotes: CryptoQuote[];
  period: '1M' | '3M' | 'ALL';
}): GlobalCombinedCurvePoint[] {
  const {
    titoliSettings,
    titoliTransactions,
    marketHistory,
    marketQuotes,
    cryptoSettings,
    cryptoTransactions,
    cryptoHistory,
    cryptoQuotes,
    period,
  } = params;

  const today = getTodayIsoDate();
  const titoliRecon = reconstructPortfolioHistory({
    settings: titoliSettings,
    transactions: titoliTransactions,
    marketHistory,
    marketQuotes,
    period: 'ALL',
    eurBenchmarkTicker: 'CSSPX.MI',
  });
  const cryptoCurve = buildCryptoPortfolioCurve({
    settings: cryptoSettings,
    transactions: cryptoTransactions,
    historySeries: cryptoHistory,
    quotes: cryptoQuotes,
  });

  const titoliMap = new Map<string, number>();
  for (const pt of titoliRecon.points) {
    titoliMap.set(pt.date, pt.portfolioValueEur);
  }
  const cryptoMap = new Map<string, number>();
  for (const pt of cryptoCurve) {
    cryptoMap.set(pt.date, pt.portfolioEur);
  }

  const titoliFirst = titoliRecon.points[0]?.date || titoliSettings.startDate || today;
  const cryptoFirst = cryptoCurve[0]?.date || cryptoSettings.startDate || today;
  let minStart = titoliFirst < cryptoFirst ? titoliFirst : cryptoFirst;
  if (minStart > today) minStart = today;

  let windowStart = minStart;
  if (period === '1M') {
    const dt = new Date(`${today}T00:00:00Z`);
    dt.setUTCDate(dt.getUTCDate() - 30);
    const d30 = dt.toISOString().slice(0, 10);
    if (d30 > minStart) windowStart = d30;
  } else if (period === '3M') {
    const dt = new Date(`${today}T00:00:00Z`);
    dt.setUTCDate(dt.getUTCDate() - 90);
    const d90 = dt.toISOString().slice(0, 10);
    if (d90 > minStart) windowStart = d90;
  }

  const allDates = buildContinuousDateRange(minStart, today);
  let lastTitoli = titoliSettings.initialCapital;
  let lastCrypto = cryptoSettings.initialCapital;

  const rawPoints: Array<{
    date: string;
    titoliEur: number;
    cryptoEur: number;
    globalEur: number;
  }> = [];

  for (const d of allDates) {
    if (titoliMap.has(d)) lastTitoli = titoliMap.get(d)!;
    if (cryptoMap.has(d)) lastCrypto = cryptoMap.get(d)!;
    if (d < windowStart) continue;
    rawPoints.push({
      date: d,
      titoliEur: Number(lastTitoli.toFixed(2)),
      cryptoEur: Number(lastCrypto.toFixed(2)),
      globalEur: Number((lastTitoli + lastCrypto).toFixed(2)),
    });
  }

  if (rawPoints.length === 0) return [];
  const baseGlobal = Math.max(1, rawPoints[0].globalEur);
  const baseTitoli = Math.max(1, rawPoints[0].titoliEur);
  const baseCrypto = Math.max(1, rawPoints[0].cryptoEur);

  return rawPoints.map((pt) => ({
    date: pt.date,
    dateLabel: formatDateIt(pt.date).slice(0, 5),
    globalEur: pt.globalEur,
    titoliEur: pt.titoliEur,
    cryptoEur: pt.cryptoEur,
    globalBase100: Number(((pt.globalEur / baseGlobal) * 100).toFixed(2)),
    titoliBase100: Number(((pt.titoliEur / baseTitoli) * 100).toFixed(2)),
    cryptoBase100: Number(((pt.cryptoEur / baseCrypto) * 100).toFixed(2)),
  }));
}
