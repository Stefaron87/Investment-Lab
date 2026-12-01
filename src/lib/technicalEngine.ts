import { formatDateIt, normalizeSymbolKey } from './portfolioEngine';
import {
  HistoricalBar,
  MarketHistorySeries,
  MarketQuote,
  TechnicalAnalysisSummary,
  TechnicalChartPoint,
  TechnicalScoreFactor,
} from '../types/portfolio';

function computeSmaAt(values: number[], idx: number, period: number): number | null {
  if (idx + 1 < period) return null;
  let sum = 0;
  for (let j = idx - period + 1; j <= idx; j++) {
    sum += values[j];
  }
  return sum / period;
}

function computeEmaSeries(values: number[], period: number): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (values.length < period) return out;
  let sum = 0;
  for (let i = 0; i < period; i++) {
    sum += values[i];
  }
  let prev = sum / period;
  out[period - 1] = prev;
  const k = 2 / (period + 1);
  for (let i = period; i < values.length; i++) {
    prev = values[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

function computeWilderRsiSeries(values: number[], period = 14): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (values.length <= period) return out;

  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 1; i <= period; i++) {
    const diff = values[i] - values[i - 1];
    if (diff >= 0) avgGain += diff;
    else avgLoss += -diff;
  }
  avgGain /= period;
  avgLoss /= period;

  const calcRsi = (g: number, l: number) => {
    if (l === 0) return g === 0 ? 50 : 100;
    const rs = g / l;
    return 100 - 100 / (1 + rs);
  };

  out[period] = calcRsi(avgGain, avgLoss);

  for (let i = period + 1; i < values.length; i++) {
    const diff = values[i] - values[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    out[i] = calcRsi(avgGain, avgLoss);
  }
  return out;
}

function pctReturnLookback(closes: number[], barsBack: number): number | null {
  if (closes.length <= barsBack) return null;
  const prev = closes[closes.length - 1 - barsBack];
  const last = closes[closes.length - 1];
  if (prev <= 0) return null;
  return Number((((last - prev) / prev) * 100).toFixed(2));
}

function round2(v: number | null): number | null {
  if (v === null || !Number.isFinite(v)) return null;
  return Number(v.toFixed(2));
}

function round4(v: number | null): number | null {
  if (v === null || !Number.isFinite(v)) return null;
  return Number(v.toFixed(4));
}

export function computeTechnicalAnalysis(
  symbolKey: string,
  historySeries?: MarketHistorySeries,
  spotQuote?: MarketQuote
): TechnicalAnalysisSummary {
  const sym = normalizeSymbolKey(symbolKey);
  const byDate = new Map<string, number>();

  for (const bar of historySeries?.bars || []) {
    if (bar.date && bar.close > 0) {
      byDate.set(bar.date, bar.close);
    }
  }
  if (spotQuote && spotQuote.price > 0 && spotQuote.priceDate) {
    byDate.set(spotQuote.priceDate, spotQuote.price);
  }

  const bars: HistoricalBar[] = Array.from(byDate.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, close]) => ({ date, close }));

  if (bars.length === 0) {
    return {
      symbolKey: sym,
      barsCount: 0,
      latestDate: '',
      latestClose: 0,
      return1W: null,
      return1M: null,
      return3M: null,
      return6M: null,
      return52W: null,
      sma20: null,
      sma50: null,
      sma200: null,
      distSma20Pct: null,
      distSma50Pct: null,
      distSma200Pct: null,
      rsi14: null,
      rsiState: 'ND',
      macdLine: null,
      macdSignal: null,
      macdHist: null,
      macdState: 'ND',
      bbUpper: null,
      bbMiddle: null,
      bbLower: null,
      bbPercentB: null,
      volatilityAnnPct: null,
      high52W: null,
      low52W: null,
      drawdownFrom52WHighPct: null,
      support20d: null,
      resistance20d: null,
      trendRegime: 'DATI_INSUFFICIENTI',
      technicalScore: null,
      scoreFactors: [],
      series: [],
    };
  }

  const closes = bars.map((b) => b.close);
  const ema12 = computeEmaSeries(closes, 12);
  const ema26 = computeEmaSeries(closes, 26);

  const macdRaw: Array<number | null> = closes.map((_, i) => {
    const e12 = ema12[i];
    const e26 = ema26[i];
    return e12 !== null && e26 !== null ? e12 - e26 : null;
  });

  // EMA 9 of valid MACD values
  const macdSignalSeries: Array<number | null> = new Array(closes.length).fill(null);
  const validMacdIndices: number[] = [];
  const validMacdVals: number[] = [];
  macdRaw.forEach((v, idx) => {
    if (v !== null) {
      validMacdIndices.push(idx);
      validMacdVals.push(v);
    }
  });
  const ema9Macd = computeEmaSeries(validMacdVals, 9);
  ema9Macd.forEach((sigVal, j) => {
    if (sigVal !== null) {
      macdSignalSeries[validMacdIndices[j]] = sigVal;
    }
  });

  const rsiSeries = computeWilderRsiSeries(closes, 14);

  const series: TechnicalChartPoint[] = bars.map((bar, i) => {
    const sma20 = computeSmaAt(closes, i, 20);
    const sma50 = computeSmaAt(closes, i, 50);
    const sma200 = computeSmaAt(closes, i, 200);

    let bbUpper: number | null = null;
    let bbLower: number | null = null;
    if (sma20 !== null) {
      let variance = 0;
      for (let j = i - 19; j <= i; j++) {
        const diff = closes[j] - sma20;
        variance += diff * diff;
      }
      const std = Math.sqrt(variance / 20);
      bbUpper = sma20 + 2 * std;
      bbLower = sma20 - 2 * std;
    }

    const m = macdRaw[i];
    const ms = macdSignalSeries[i];
    const mh = m !== null && ms !== null ? m - ms : null;

    return {
      date: bar.date,
      dateLabel: formatDateIt(bar.date).slice(0, 5),
      close: bar.close,
      sma20: round4(sma20),
      sma50: round4(sma50),
      sma200: round4(sma200),
      bbUpper: round4(bbUpper),
      bbMiddle: round4(sma20),
      bbLower: round4(bbLower),
      rsi14: round2(rsiSeries[i]),
      macd: round4(m),
      macdSignal: round4(ms),
      macdHist: round4(mh),
    };
  });

  const lastPt = series[series.length - 1];
  const latestClose = lastPt.close;

  const distPct = (ref: number | null) =>
    ref && ref > 0 ? round2(((latestClose - ref) / ref) * 100) : null;

  const distSma20Pct = distPct(lastPt.sma20);
  const distSma50Pct = distPct(lastPt.sma50);
  const distSma200Pct = distPct(lastPt.sma200);

  const rsi14 = lastPt.rsi14;
  const rsiState: TechnicalAnalysisSummary['rsiState'] =
    rsi14 === null
      ? 'ND'
      : rsi14 < 30
        ? 'IPERVENDUTO'
        : rsi14 > 70
          ? 'IPERCOMPRATO'
          : 'NEUTRALE';

  const macdLine = lastPt.macd;
  const macdSignal = lastPt.macdSignal;
  const macdHist = lastPt.macdHist;
  const macdState: TechnicalAnalysisSummary['macdState'] =
    macdLine === null || macdSignal === null
      ? 'ND'
      : macdLine > macdSignal
        ? 'RIALZISTA'
        : macdLine < macdSignal
          ? 'RIBASSISTA'
          : 'NEUTRALE';

  const bbPercentB =
    lastPt.bbUpper !== null &&
    lastPt.bbLower !== null &&
    lastPt.bbUpper > lastPt.bbLower
      ? round2(
          ((latestClose - lastPt.bbLower) / (lastPt.bbUpper - lastPt.bbLower)) * 100
        )
      : null;

  // Annualized volatility over up to last 60 trading days
  const volSlice = closes.slice(-61);
  let volatilityAnnPct: number | null = null;
  if (volSlice.length >= 10) {
    const rets: number[] = [];
    for (let i = 1; i < volSlice.length; i++) {
      rets.push((volSlice[i] - volSlice[i - 1]) / volSlice[i - 1]);
    }
    const mean = rets.reduce((s, r) => s + r, 0) / rets.length;
    const varSum = rets.reduce((s, r) => s + (r - mean) * (r - mean), 0);
    const std = Math.sqrt(varSum / (rets.length - 1));
    volatilityAnnPct = round2(std * Math.sqrt(252) * 100);
  }

  // 52W High/Low & 20d Support/Resistance
  const slice52W = closes.slice(-252);
  const high52W = slice52W.length > 0 ? Math.max(...slice52W) : null;
  const low52W = slice52W.length > 0 ? Math.min(...slice52W) : null;
  const drawdownFrom52WHighPct =
    high52W && high52W > 0 ? round2(((latestClose - high52W) / high52W) * 100) : null;

  const slice20d = closes.slice(-20);
  const support20d = slice20d.length > 0 ? round4(Math.min(...slice20d)) : null;
  const resistance20d = slice20d.length > 0 ? round4(Math.max(...slice20d)) : null;

  // Trend Regime & Transparent Technical Score (baseline 50)
  let trendRegime: TechnicalAnalysisSummary['trendRegime'] = 'DATI_INSUFFICIENTI';
  let technicalScore: number | null = null;
  const scoreFactors: TechnicalScoreFactor[] = [];

  if (bars.length >= 20) {
    let score = 50;

    if (lastPt.sma20 !== null) {
      if (latestClose > lastPt.sma20) {
        score += 10;
        scoreFactors.push({
          id: 'sma20',
          label: 'Prezzo sopra SMA 20',
          impact: 10,
          detail: `Chiusura sopra la media mobile a 20 giorni (${distSma20Pct}%).`,
        });
      } else {
        score -= 10;
        scoreFactors.push({
          id: 'sma20',
          label: 'Prezzo sotto SMA 20',
          impact: -10,
          detail: `Chiusura sotto la media mobile a 20 giorni (${distSma20Pct}%).`,
        });
      }
    }

    if (lastPt.sma50 !== null) {
      if (latestClose > lastPt.sma50) {
        score += 12;
        scoreFactors.push({
          id: 'sma50',
          label: 'Prezzo sopra SMA 50',
          impact: 12,
          detail: `Trend intermedio positivo sopra SMA 50 (${distSma50Pct}%).`,
        });
      } else {
        score -= 12;
        scoreFactors.push({
          id: 'sma50',
          label: 'Prezzo sotto SMA 50',
          impact: -12,
          detail: `Trend intermedio debole sotto SMA 50 (${distSma50Pct}%).`,
        });
      }
    }

    if (lastPt.sma200 !== null) {
      if (latestClose > lastPt.sma200) {
        score += 13;
        scoreFactors.push({
          id: 'sma200',
          label: 'Prezzo sopra SMA 200',
          impact: 13,
          detail: `Struttura di lungo periodo rialzista sopra SMA 200 (${distSma200Pct}%).`,
        });
      } else {
        score -= 13;
        scoreFactors.push({
          id: 'sma200',
          label: 'Prezzo sotto SMA 200',
          impact: -13,
          detail: `Sotto la media a 200 giorni (${distSma200Pct}%).`,
        });
      }
    }

    if (macdState === 'RIALZISTA') {
      score += 8;
      scoreFactors.push({
        id: 'macd',
        label: 'MACD sopra linea segnale',
        impact: 8,
        detail: 'Momentum di breve periodo favorevole (MACD > Signal).',
      });
    } else if (macdState === 'RIBASSISTA') {
      score -= 8;
      scoreFactors.push({
        id: 'macd',
        label: 'MACD sotto linea segnale',
        impact: -8,
        detail: 'Momentum di breve periodo in indebolimento (MACD < Signal).',
      });
    }

    if (rsi14 !== null) {
      if (rsi14 >= 45 && rsi14 <= 68) {
        score += 7;
        scoreFactors.push({
          id: 'rsi',
          label: 'RSI(14) in zona costruttiva',
          impact: 7,
          detail: `RSI a ${rsi14}: forza relativa sana senza eccessi.`,
        });
      } else if (rsi14 < 30) {
        score += 3;
        scoreFactors.push({
          id: 'rsi',
          label: 'RSI(14) in ipervenduto',
          impact: 3,
          detail: `RSI a ${rsi14} (<30): potenziale eccesso ribassista di breve.`,
        });
      } else if (rsi14 > 75) {
        score -= 5;
        scoreFactors.push({
          id: 'rsi',
          label: 'RSI(14) in ipercomprato',
          impact: -5,
          detail: `RSI a ${rsi14} (>75): titolo tirato nel breve periodo.`,
        });
      }
    }

    technicalScore = Math.max(0, Math.min(100, Math.round(score)));

    if (technicalScore >= 62) trendRegime = 'RIALZISTA';
    else if (technicalScore <= 38) trendRegime = 'RIBASSISTA';
    else trendRegime = 'LATERALE';
  }

  return {
    symbolKey: sym,
    barsCount: bars.length,
    latestDate: lastPt.date,
    latestClose,
    return1W: pctReturnLookback(closes, 5),
    return1M: pctReturnLookback(closes, 21),
    return3M: pctReturnLookback(closes, 63),
    return6M: pctReturnLookback(closes, 126),
    return52W: pctReturnLookback(closes, 250),
    sma20: lastPt.sma20,
    sma50: lastPt.sma50,
    sma200: lastPt.sma200,
    distSma20Pct,
    distSma50Pct,
    distSma200Pct,
    rsi14,
    rsiState,
    macdLine: round4(macdLine),
    macdSignal: round4(macdSignal),
    macdHist: round4(macdHist),
    macdState,
    bbUpper: lastPt.bbUpper,
    bbMiddle: lastPt.bbMiddle,
    bbLower: lastPt.bbLower,
    bbPercentB,
    volatilityAnnPct,
    high52W: round4(high52W),
    low52W: round4(low52W),
    drawdownFrom52WHighPct,
    support20d,
    resistance20d,
    trendRegime,
    technicalScore,
    scoreFactors,
    series,
  };
}
