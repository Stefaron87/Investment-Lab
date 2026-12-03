import {
  ASSET_TYPE_SHORT,
  AssetType,
  AllocationSlice,
  CurrencyCode,
  MarketQuote,
  OpenPosition,
  PortfolioSettings,
  PortfolioSummary,
  PositionReference,
  RiskWarning,
  Transaction,
  TransactionInput,
} from '../types/portfolio';

const ASSET_COLORS: Record<AssetType | 'CASH', string> = {
  ETF: '#0F766E',
  AZIONE: '#1D4ED8',
  OBBLIGAZIONE: '#475569',
  FONDO: '#0369A1',
  ETC: '#B45309',
  CASH: '#CBD5E1',
};

interface InternalLot {
  symbolKey: string;
  productName: string;
  ticker: string;
  isin: string;
  assetType: AssetType;
  currency: CurrencyCode;
  quantity: number;
  costBasisEur: number;
  lastExecutionPrice: number;
  lastExecutionDate: string;
  lastExecutionFxRate: number;
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDefaultPortfolioSettings(ownerId: string): PortfolioSettings {
  return {
    ownerId,
    initialCapital: 100000,
    startDate: getTodayIsoDate(),
    commissionStock: 2.95,
    commissionEtf: 2.95,
    commissionBond: 5.0,
    commissionFund: 0,
    maxSingleStockPct: 10,
    maxSectorPct: 30,
    minCashPct: 10,
    defaultStopLossPct: 10,
    minPositions: 8,
    maxBroadEtfPct: 40,
  };
}

export function getDefaultCommissionForType(
  settings: PortfolioSettings,
  assetType: AssetType
): number {
  switch (assetType) {
    case 'AZIONE':
      return settings.commissionStock;
    case 'ETF':
    case 'ETC':
      return settings.commissionEtf;
    case 'OBBLIGAZIONE':
      return settings.commissionBond;
    case 'FONDO':
      return settings.commissionFund;
  }
}

export function normalizeSymbolKey(ticker: string): string {
  return ticker.trim().toUpperCase();
}

function getTimestampSeconds(ts: unknown): number {
  if (!ts || typeof ts !== 'object') return 0;
  if ('seconds' in ts && typeof (ts as { seconds: unknown }).seconds === 'number') {
    return (ts as { seconds: number }).seconds;
  }
  return 0;
}

export function sortTransactionsChronologically(transactions: Transaction[]): Transaction[] {
  return [...transactions].sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    const tsA = getTimestampSeconds(a.createdAt);
    const tsB = getTimestampSeconds(b.createdAt);
    if (tsA !== tsB) return tsA - tsB;
    return a.id.localeCompare(b.id);
  });
}

export function computePortfolioSummary(
  settings: PortfolioSettings,
  transactions: Transaction[],
  positionRefs: PositionReference[],
  marketQuotes: MarketQuote[] = []
): PortfolioSummary {
  const sorted = sortTransactionsChronologically(transactions);
  const lots = new Map<string, InternalLot>();
  const refBySymbol = new Map<string, PositionReference>();
  const quoteBySymbol = new Map<string, MarketQuote>();

  for (const ref of positionRefs) {
    refBySymbol.set(normalizeSymbolKey(ref.symbolKey), ref);
  }
  for (const q of marketQuotes) {
    quoteBySymbol.set(normalizeSymbolKey(q.symbolKey), q);
  }

  let cashEur = settings.initialCapital;
  let realizedPnlEur = 0;
  let totalCommissionsEur = 0;
  const warnings: RiskWarning[] = [];

  for (const tx of sorted) {
    const key = normalizeSymbolKey(tx.ticker);
    const grossEur = tx.quantity * tx.price * tx.fxRateToEur;
    totalCommissionsEur += tx.commission;

    if (tx.type === 'BUY') {
      const totalOutflow = grossEur + tx.commission;
      cashEur -= totalOutflow;

      const existing = lots.get(key);
      if (existing) {
        existing.quantity += tx.quantity;
        existing.costBasisEur += totalOutflow;
        existing.productName = tx.productName;
        existing.isin = tx.isin || existing.isin;
        existing.assetType = tx.assetType;
        existing.currency = tx.currency;
        existing.lastExecutionPrice = tx.price;
        existing.lastExecutionDate = tx.date;
        existing.lastExecutionFxRate = tx.fxRateToEur;
      } else {
        lots.set(key, {
          symbolKey: key,
          productName: tx.productName,
          ticker: tx.ticker.trim().toUpperCase(),
          isin: tx.isin.trim().toUpperCase(),
          assetType: tx.assetType,
          currency: tx.currency,
          quantity: tx.quantity,
          costBasisEur: totalOutflow,
          lastExecutionPrice: tx.price,
          lastExecutionDate: tx.date,
          lastExecutionFxRate: tx.fxRateToEur,
        });
      }
    } else {
      const existing = lots.get(key);
      if (!existing || existing.quantity <= 1e-8) {
        warnings.push({
          id: `oversell-${tx.id}`,
          severity: 'warning',
          title: `Vendita senza posizione aperta (${tx.ticker})`,
          detail: `L'operazione di vendita del ${formatDateIt(tx.date)} per ${tx.quantity} quote supera la quantità disponibile in portafoglio.`,
        });
        continue;
      }

      if (tx.quantity > existing.quantity + 1e-6) {
        warnings.push({
          id: `oversell-qty-${tx.id}`,
          severity: 'warning',
          title: `Quantità venduta superiore al posseduto (${tx.ticker})`,
          detail: `Vendute ${tx.quantity} quote il ${formatDateIt(tx.date)}, ma erano disponibili solo ${formatNumber(existing.quantity, 4)} quote.`,
        });
      }

      const sellQty = Math.min(tx.quantity, existing.quantity);
      const proportionSold = sellQty / existing.quantity;
      const costSoldEur = existing.costBasisEur * proportionSold;
      const actualGrossEur = sellQty * tx.price * tx.fxRateToEur;
      const netProceedsEur = actualGrossEur - tx.commission;

      cashEur += netProceedsEur;
      realizedPnlEur += netProceedsEur - costSoldEur;

      existing.quantity -= sellQty;
      existing.costBasisEur -= costSoldEur;
      existing.lastExecutionPrice = tx.price;
      existing.lastExecutionDate = tx.date;
      existing.lastExecutionFxRate = tx.fxRateToEur;

      if (existing.quantity <= 1e-8) {
        lots.delete(key);
      }
    }
  }

  const openPositionsRaw: Omit<OpenPosition, 'weightPct'>[] = [];
  let investedValueEur = 0;
  let totalCostBasisEur = 0;
  let dailyPnlAccum = 0;
  let hasAnyDailyQuote = false;

  for (const lot of lots.values()) {
    const apiQuote = quoteBySymbol.get(lot.symbolKey);
    const manualRef = refBySymbol.get(lot.symbolKey);

    let currentPrice = lot.lastExecutionPrice;
    let currentFxRateToEur = lot.lastExecutionFxRate;
    let priceDate = lot.lastExecutionDate;
    let priceSource = 'EXECUTION' as OpenPosition['priceSource'];
    let fetchedAtIso: string | undefined;
    let isDelayed: boolean | undefined;
    let marketState: string | undefined;
    let provider: string | undefined;
    let dailyChangePct: number | undefined;
    let dailyPnlEur: number | undefined;

    if (apiQuote && apiQuote.price > 0) {
      currentPrice = apiQuote.price;
      currentFxRateToEur = apiQuote.fxRateToEur;
      priceDate = apiQuote.priceDate;
      priceSource = 'API';
      fetchedAtIso = apiQuote.fetchedAtIso;
      isDelayed = apiQuote.isDelayed;
      marketState = apiQuote.marketState;
      provider = apiQuote.provider;
      dailyChangePct = apiQuote.changePct;
      if (apiQuote.previousClose > 0) {
        dailyPnlEur =
          lot.quantity * (apiQuote.price - apiQuote.previousClose) * apiQuote.fxRateToEur;
        dailyPnlAccum += dailyPnlEur;
        hasAnyDailyQuote = true;
      }
    } else if (manualRef) {
      currentPrice = manualRef.referencePrice;
      currentFxRateToEur = manualRef.fxRateToEur;
      priceDate = manualRef.priceDate;
      priceSource = manualRef.source;
    }

    const currentPriceEur = currentPrice * currentFxRateToEur;
    const marketValueEur = lot.quantity * currentPriceEur;
    const avgCostEur = lot.quantity > 0 ? lot.costBasisEur / lot.quantity : 0;
    const unrealizedPnlEur = marketValueEur - lot.costBasisEur;
    const unrealizedPnlPct =
      lot.costBasisEur > 0 ? (unrealizedPnlEur / lot.costBasisEur) * 100 : 0;

    investedValueEur += marketValueEur;
    totalCostBasisEur += lot.costBasisEur;

    openPositionsRaw.push({
      symbolKey: lot.symbolKey,
      productName: lot.productName,
      ticker: lot.ticker,
      isin: lot.isin,
      assetType: lot.assetType,
      currency: lot.currency,
      quantity: lot.quantity,
      avgCostEur,
      costBasisEur: lot.costBasisEur,
      lastExecutionPrice: lot.lastExecutionPrice,
      lastExecutionDate: lot.lastExecutionDate,
      lastExecutionFxRate: lot.lastExecutionFxRate,
      currentPrice,
      currentFxRateToEur,
      currentPriceEur,
      priceDate,
      priceSource,
      fetchedAtIso,
      isDelayed,
      marketState,
      provider,
      dailyChangePct,
      dailyPnlEur,
      marketValueEur,
      unrealizedPnlEur,
      unrealizedPnlPct,
    });
  }

  const totalPortfolioValueEur = cashEur + investedValueEur;
  const denom = totalPortfolioValueEur > 0 ? totalPortfolioValueEur : 1;

  const openPositions: OpenPosition[] = openPositionsRaw
    .map((pos) => ({
      ...pos,
      weightPct: (pos.marketValueEur / denom) * 100,
    }))
    .sort((a, b) => b.marketValueEur - a.marketValueEur);

  const cashPct = totalPortfolioValueEur > 0 ? (cashEur / totalPortfolioValueEur) * 100 : 100;
  const unrealizedPnlEur = investedValueEur - totalCostBasisEur;
  const unrealizedPnlPct =
    totalCostBasisEur > 0 ? (unrealizedPnlEur / totalCostBasisEur) * 100 : 0;
  const totalPnlEur = totalPortfolioValueEur - settings.initialCapital;
  const totalPnlPct =
    settings.initialCapital > 0 ? (totalPnlEur / settings.initialCapital) * 100 : 0;

  if (cashEur < 0) {
    warnings.push({
      id: 'negative-cash',
      severity: 'warning',
      title: 'Liquidità negativa',
      detail: `Le operazioni registrate superano la liquidità disponibile di ${formatEur(Math.abs(cashEur))}. Verifica il capitale iniziale o le operazioni inserite.`,
    });
  } else if (openPositions.length > 0 && cashPct < settings.minCashPct) {
    warnings.push({
      id: 'min-cash',
      severity: 'warning',
      title: `Liquidità sotto la soglia minima (${settings.minCashPct}%)`,
      detail: `La liquidità attuale è ${formatNumber(cashPct, 1)}% (${formatEur(cashEur)}), inferiore alla regola impostata del ${settings.minCashPct}%.`,
    });
  }

  if (openPositions.length > 0 && openPositions.length < settings.minPositions) {
    warnings.push({
      id: 'min-positions',
      severity: 'info',
      title: `Diversificazione in costruzione (${openPositions.length}/${settings.minPositions} posizioni)`,
      detail: `La regola di portafoglio prevede almeno ${settings.minPositions} posizioni per una diversificazione adeguata.`,
    });
  }

  for (const pos of openPositions) {
    const limitPct =
      pos.assetType === 'AZIONE' ? settings.maxSingleStockPct : settings.maxBroadEtfPct;
    if (pos.weightPct > limitPct) {
      warnings.push({
        id: `concentration-${pos.symbolKey}`,
        severity: 'warning',
        title: `Concentrazione elevata su ${pos.ticker}`,
        detail: `${pos.productName} pesa il ${formatNumber(pos.weightPct, 1)}% sul portafoglio (limite configurato: ${limitPct}%).`,
      });
    }
    if (pos.unrealizedPnlPct <= -settings.defaultStopLossPct) {
      warnings.push({
        id: `stoploss-${pos.symbolKey}`,
        severity: 'warning',
        title: `Soglia Stop Loss raggiunta su ${pos.ticker}`,
        detail: `Perdita non realizzata di ${formatNumber(pos.unrealizedPnlPct, 1)}% (soglia di attenzione: -${settings.defaultStopLossPct}%).`,
      });
    }
  }

  const byType = new Map<AssetType, number>();
  for (const pos of openPositions) {
    byType.set(pos.assetType, (byType.get(pos.assetType) || 0) + pos.marketValueEur);
  }

  const allocationByAssetType: AllocationSlice[] = [];
  for (const [assetType, valueEur] of byType.entries()) {
    if (valueEur > 0) {
      allocationByAssetType.push({
        key: assetType,
        label: ASSET_TYPE_SHORT[assetType],
        valueEur,
        weightPct: (valueEur / denom) * 100,
        color: ASSET_COLORS[assetType],
      });
    }
  }
  if (cashEur > 0) {
    allocationByAssetType.push({
      key: 'CASH',
      label: 'Liquidità',
      valueEur: cashEur,
      weightPct: (cashEur / denom) * 100,
      color: ASSET_COLORS.CASH,
    });
  }

  return {
    initialCapital: settings.initialCapital,
    cashEur,
    cashPct,
    investedValueEur,
    totalCostBasisEur,
    totalPortfolioValueEur,
    dailyPnlEur: hasAnyDailyQuote ? dailyPnlAccum : null,
    unrealizedPnlEur,
    unrealizedPnlPct,
    realizedPnlEur,
    totalPnlEur,
    totalPnlPct,
    totalCommissionsEur,
    openPositions,
    warnings,
    allocationByAssetType,
  };
}

export function previewTradeImpact(
  summary: PortfolioSummary,
  settings: PortfolioSettings,
  draft: TransactionInput
): {
  grossEur: number;
  netCashImpactEur: number;
  projectedCashEur: number;
  projectedCashPct: number;
  projectedWeightPct: number;
  alerts: string[];
} {
  const grossEur = draft.quantity * draft.price * draft.fxRateToEur;
  const netCashImpactEur =
    draft.type === 'BUY' ? -(grossEur + draft.commission) : grossEur - draft.commission;
  const projectedCashEur = summary.cashEur + netCashImpactEur;

  const key = normalizeSymbolKey(draft.ticker);
  const existingPos = summary.openPositions.find((p) => p.symbolKey === key);
  const existingValueEur = existingPos ? existingPos.marketValueEur : 0;

  let projectedPosValueEur = existingValueEur;
  let projectedTotalValueEur = summary.totalPortfolioValueEur;

  if (draft.type === 'BUY') {
    projectedPosValueEur += grossEur;
    projectedTotalValueEur -= draft.commission;
  } else {
    projectedPosValueEur = Math.max(0, existingValueEur - grossEur);
    projectedTotalValueEur -= draft.commission;
  }

  const denom = projectedTotalValueEur > 0 ? projectedTotalValueEur : 1;
  const projectedCashPct = (projectedCashEur / denom) * 100;
  const projectedWeightPct = (projectedPosValueEur / denom) * 100;

  const alerts: string[] = [];
  if (draft.type === 'BUY' && projectedCashEur < 0) {
    alerts.push(
      `Liquidità insufficiente: il saldo scenderebbe a ${formatEur(projectedCashEur)}.`
    );
  } else if (draft.type === 'BUY' && projectedCashPct < settings.minCashPct) {
    alerts.push(
      `La liquidità residua scenderebbe al ${formatNumber(projectedCashPct, 1)}% (regola minima: ${settings.minCashPct}%).`
    );
  }

  if (draft.type === 'BUY') {
    const limitPct =
      draft.assetType === 'AZIONE' ? settings.maxSingleStockPct : settings.maxBroadEtfPct;
    if (projectedWeightPct > limitPct) {
      alerts.push(
        `Il peso del prodotto salirebbe al ${formatNumber(projectedWeightPct, 1)}% (limite regola: ${limitPct}%).`
      );
    }
  }

  if (draft.type === 'SELL') {
    if (!existingPos) {
      alerts.push(`Non hai posizioni aperte per il ticker ${draft.ticker.toUpperCase()}.`);
    } else if (draft.quantity > existingPos.quantity) {
      alerts.push(
        `Quantità superiore al posseduto (${formatNumber(existingPos.quantity, 4)} quote disponibili).`
      );
    }
  }

  return {
    grossEur,
    netCashImpactEur,
    projectedCashEur,
    projectedCashPct,
    projectedWeightPct,
    alerts,
  };
}

export function formatEur(value: number, withSign = false): string {
  const absFormatted = new Intl.NumberFormat('it-IT', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(value));

  if (value < 0) return `-${absFormatted}`;
  if (withSign && value > 0) return `+${absFormatted}`;
  return absFormatted;
}

export function formatNativeCurrency(value: number, currency: CurrencyCode): string {
  return new Intl.NumberFormat('it-IT', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  }).format(value);
}

export function formatNumber(value: number, maxDecimals = 2): string {
  return new Intl.NumberFormat('it-IT', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDecimals,
  }).format(value);
}

export function formatPct(value: number, withSign = true): string {
  const formatted = new Intl.NumberFormat('it-IT', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(value));
  if (value < 0) return `-${formatted}%`;
  if (withSign && value > 0) return `+${formatted}%`;
  return `${formatted}%`;
}

export function formatDateIt(isoDate: string): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate || '—';
  const [y, m, d] = isoDate.split('-');
  return `${d}/${m}/${y}`;
}

export function formatDateTimeIt(isoString?: string): string {
  if (!isoString) return '—';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('it-IT', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export const SIX_MONTH_TRIAL_DAYS = 180;

export interface SixMonthTrialStatus {
  hasStarted: boolean;
  startDate: string | null;
  firstBuyDate: string | null;
  elapsedDays: number;
  targetDays: number;
  remainingDays: number;
  progressPct: number;
  isComplete: boolean;
}

export function getSixMonthTrialStatus(
  transactions: Transaction[],
  _settings?: PortfolioSettings,
  todayIso: string = getTodayIsoDate()
): SixMonthTrialStatus {
  const sortedBuys = sortTransactionsChronologically(
    transactions.filter((tx) => tx.type === 'BUY' && Boolean(tx.date))
  );
  const firstBuyDate = sortedBuys[0]?.date || null;

  if (!firstBuyDate) {
    return {
      hasStarted: false,
      startDate: null,
      firstBuyDate: null,
      elapsedDays: 0,
      targetDays: SIX_MONTH_TRIAL_DAYS,
      remainingDays: SIX_MONTH_TRIAL_DAYS,
      progressPct: 0,
      isComplete: false,
    };
  }

  const startMs = Date.parse(`${firstBuyDate}T00:00:00Z`);
  const todayMs = Date.parse(`${todayIso}T00:00:00Z`);
  const elapsedDays =
    Number.isFinite(startMs) && Number.isFinite(todayMs)
      ? Math.max(0, Math.floor((todayMs - startMs) / 86_400_000))
      : 0;
  const remainingDays = Math.max(0, SIX_MONTH_TRIAL_DAYS - elapsedDays);
  const progressPct = Math.min(
    100,
    Math.round((elapsedDays / SIX_MONTH_TRIAL_DAYS) * 100)
  );

  return {
    hasStarted: true,
    startDate: firstBuyDate,
    firstBuyDate,
    elapsedDays,
    targetDays: SIX_MONTH_TRIAL_DAYS,
    remainingDays,
    progressPct,
    isComplete: elapsedDays >= SIX_MONTH_TRIAL_DAYS,
  };
}
