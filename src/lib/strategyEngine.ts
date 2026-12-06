import {
  formatEur,
  formatNumber,
  formatPct,
  getDefaultCommissionForType,
  normalizeSymbolKey,
} from './portfolioEngine';
import {
  AssetType,
  CatalogProduct,
  MacroContext,
  MarketFundamental,
  MarketNewsItem,
  MarketQuote,
  OpenPosition,
  PortfolioAlertRecord,
  PortfolioExposureSummary,
  PortfolioNewsLink,
  PortfolioSettings,
  PortfolioSummary,
  StrategyActionType,
  StrategyCandidateScore,
  StrategyChangeSummary,
  StrategyConfidence,
  StrategyMetaRecord,
  StrategyPillarBreakdown,
  StrategyRiskProfile,
  StrategySuggestionDraft,
  StrategySuggestionRecord,
  TechnicalAnalysisSummary,
} from '../types/portfolio';

const LEVERAGE_OR_DERIVATIVE_REGEX =
  /\b(2x|3x|-2x|-3x|leveraged|ultra\s*pro|turbo|warrant|cfd|opzion|futures?|short\s+daily|daily\s+short|inverse)\b/i;

function clampScore(value: number): number {
  if (!Number.isFinite(value)) return 50;
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function isLeveragedOrDerivativeProduct(
  product: Pick<CatalogProduct, 'name' | 'ticker' | 'assetType'>
): boolean {
  if (product.assetType === 'INDICE') return true;
  const text = `${product.name} ${product.ticker}`;
  return LEVERAGE_OR_DERIVATIVE_REGEX.test(text);
}

function getPillarWeights(profile: StrategyRiskProfile): {
  technical: number;
  fundamental: number;
  macro: number;
  news: number;
} {
  if (profile === 'PRUDENTE') {
    return { technical: 0.25, fundamental: 0.35, macro: 0.25, news: 0.15 };
  }
  if (profile === 'DINAMICO') {
    return { technical: 0.38, fundamental: 0.25, macro: 0.17, news: 0.2 };
  }
  return { technical: 0.3, fundamental: 0.3, macro: 0.22, news: 0.18 };
}

function scoreFundamentalAndCost(
  product: CatalogProduct,
  fundamental: MarketFundamental | undefined
): { score: number; notes: string[]; missingCoreData: boolean } {
  let score = 52;
  const notes: string[] = [];
  let missingCoreData = false;

  const effectiveTer =
    fundamental?.terPct !== null && fundamental?.terPct !== undefined
      ? fundamental.terPct
      : product.terPct >= 0
        ? product.terPct
        : null;

  if (product.assetType === 'ETF' || product.assetType === 'ETC' || product.assetType === 'FONDO') {
    if (effectiveTer !== null && effectiveTer >= 0) {
      if (effectiveTer <= 0.15) {
        score += 14;
        notes.push(`Costi annui molto competitivi (TER ${formatNumber(effectiveTer, 2)}%)`);
      } else if (effectiveTer <= 0.3) {
        score += 8;
        notes.push(`TER contenuto (${formatNumber(effectiveTer, 2)}%)`);
      } else if (effectiveTer <= 0.55) {
        score += 2;
      } else if (effectiveTer > 0.85) {
        score -= 10;
        notes.push(`TER elevato (${formatNumber(effectiveTer, 2)}%)`);
      }
    } else if (product.assetType === 'FONDO') {
      score -= 8;
      missingCoreData = true;
      notes.push('TER/NAV fondo non verificato');
    }

    if (product.broadDiversified) {
      score += 8;
      notes.push('Esposizione core diversificata');
    }

    if (fundamental?.totalAssets && fundamental.totalAssets >= 1_000_000_000) {
      score += 6;
      notes.push('Elevata liquidità / patrimonio gestito');
    }

    if (product.assetType === 'FONDO' && product.dataQuality !== 'OK') {
      missingCoreData = true;
      score -= 6;
    }

    return { score: clampScore(score), notes, missingCoreData };
  }

  if (product.assetType === 'OBBLIGAZIONE') {
    if (effectiveTer !== null && effectiveTer >= 0 && effectiveTer <= 0.25) {
      score += 10;
      notes.push(`Costi contenuti (TER ${formatNumber(effectiveTer, 2)}%)`);
    }
    score += 4;
    return { score: clampScore(score), notes, missingCoreData };
  }

  // AZIONE
  if (!fundamental) {
    missingCoreData = true;
    return {
      score: 48,
      notes: ['Dati fondamentali non ancora in cache'],
      missingCoreData: true,
    };
  }

  const pe = fundamental.peForward ?? fundamental.peTrailing;
  if (pe !== null && pe > 0) {
    if (pe <= 16) {
      score += 9;
      notes.push(`Valutazione conveniente (P/E ${formatNumber(pe, 1)})`);
    } else if (pe <= 26) {
      score += 5;
      notes.push(`Valutazione equilibrata (P/E ${formatNumber(pe, 1)})`);
    } else if (pe > 42) {
      score -= 9;
      notes.push(`Multipli elevati (P/E ${formatNumber(pe, 1)})`);
    }
  }

  if (fundamental.roePct !== null) {
    if (fundamental.roePct >= 18) {
      score += 9;
      notes.push(`Redditività elevata (ROE ${formatNumber(fundamental.roePct, 1)}%)`);
    } else if (fundamental.roePct >= 10) {
      score += 4;
    } else if (fundamental.roePct < 0) {
      score -= 10;
      notes.push('ROE negativo');
    }
  }

  if (fundamental.profitMarginPct !== null) {
    if (fundamental.profitMarginPct >= 15) score += 6;
    else if (fundamental.profitMarginPct < 0) score -= 8;
  }

  if (fundamental.debtToEbitda !== null) {
    if (fundamental.debtToEbitda <= 2) score += 5;
    else if (fundamental.debtToEbitda > 4.5) {
      score -= 8;
      notes.push(`Leva finanziaria elevata (Debito/EBITDA ${formatNumber(fundamental.debtToEbitda, 1)}x)`);
    }
  }

  if (fundamental.revenueGrowthPct !== null) {
    if (fundamental.revenueGrowthPct >= 8) score += 6;
    else if (fundamental.revenueGrowthPct < -5) score -= 6;
  }

  if (
    fundamental.dividendYieldPct !== null &&
    fundamental.dividendYieldPct >= 2 &&
    fundamental.dividendYieldPct <= 6.5
  ) {
    score += 3;
  }

  return { score: clampScore(score), notes, missingCoreData };
}

function scoreMacroAlignment(
  product: CatalogProduct,
  macroContext: MacroContext | null,
  riskProfile: StrategyRiskProfile
): { score: number; note: string | null } {
  let score = 54;
  let note: string | null = null;
  const sectorLower = (product.sector || '').toLowerCase();
  const nameLower = product.name.toLowerCase();
  const isGoldOrCommodity =
    product.assetType === 'ETC' ||
    sectorLower.includes('materie') ||
    nameLower.includes('gold') ||
    nameLower.includes('oro');
  const isBondOrCash =
    product.assetType === 'OBBLIGAZIONE' ||
    sectorLower.includes('obbligaz') ||
    nameLower.includes('bond') ||
    nameLower.includes('btp') ||
    nameLower.includes('overnight') ||
    nameLower.includes('treasury');
  const isDefensiveSector =
    sectorLower.includes('health') ||
    sectorLower.includes('sanit') ||
    sectorLower.includes('consum') ||
    sectorLower.includes('utilit') ||
    sectorLower.includes('divid') ||
    sectorLower.includes('quality');
  const isGrowthTech =
    sectorLower.includes('tech') ||
    sectorLower.includes('tecnolog') ||
    sectorLower.includes('semicond');

  const regime = macroContext?.regimeLabel || 'INCERTO';
  const geoRisk = macroContext?.geopoliticalRisk || 'MODERATO';

  if (regime === 'ESPANSIONE') {
    if (product.broadDiversified || isGrowthTech || product.assetType === 'AZIONE') {
      score += 14;
      note = 'Allineato a regime macro espansivo';
    } else if (isBondOrCash) {
      score -= 4;
    }
  } else if (regime === 'RALLENTAMENTO') {
    if (isBondOrCash || isDefensiveSector || isGoldOrCommodity) {
      score += 14;
      note = 'Asset difensivo coerente con rallentamento macro';
    } else if (product.broadDiversified) {
      score += 6;
    } else if (isGrowthTech) {
      score -= 6;
    }
  } else if (regime === 'STAGFLAZIONE') {
    if (isGoldOrCommodity || sectorLower.includes('energy') || isDefensiveSector) {
      score += 16;
      note = 'Protezione su materie prime/difensivi in contesto inflattivo';
    } else if (isBondOrCash && nameLower.includes('breve')) {
      score += 8;
    } else if (isGrowthTech) {
      score -= 10;
    }
  } else if (regime === 'RESTRITTIVO') {
    if (isDefensiveSector || (isBondOrCash && (nameLower.includes('breve') || nameLower.includes('overnight')))) {
      score += 12;
      note = 'Buona tenuta con tassi restrittivi';
    } else if (isGrowthTech) {
      score -= 8;
    }
  } else {
    // INCERTO
    if (product.broadDiversified || isGoldOrCommodity || isBondOrCash) {
      score += 8;
    }
  }

  if (geoRisk === 'ELEVATO') {
    if (isGoldOrCommodity || sectorLower.includes('energy') || isBondOrCash) {
      score += 8;
    } else if (product.assetType === 'AZIONE' && !isDefensiveSector) {
      score -= 5;
    }
  }

  if (riskProfile === 'PRUDENTE') {
    if (isBondOrCash || product.broadDiversified || isDefensiveSector) score += 8;
    if (product.assetType === 'AZIONE' && !isDefensiveSector) score -= 7;
  } else if (riskProfile === 'DINAMICO') {
    if (isGrowthTech || product.assetType === 'AZIONE' || product.broadDiversified) score += 6;
    if (isBondOrCash) score -= 10;
  }

  return { score: clampScore(score), note };
}

function scoreNewsAlignment(
  symbolKey: string,
  product: CatalogProduct,
  news: MarketNewsItem[],
  newsLinksById: Record<string, PortfolioNewsLink>
): { score: number; note: string | null } {
  let score = 50;
  let positiveHits = 0;
  let negativeHits = 0;
  const sectorLower = (product.sector || '').toLowerCase();

  for (const item of news) {
    const link = newsLinksById[item.id];
    const directTicker =
      item.relatedTickers.some((t) => normalizeSymbolKey(t) === symbolKey) ||
      Boolean(link?.matchedPositions.some((m) => normalizeSymbolKey(m.ticker) === symbolKey));

    const sectorHit =
      !directTicker &&
      sectorLower &&
      sectorLower !== 'diversificato' &&
      sectorLower !== 'indice' &&
      item.relatedSectors.some(
        (s) =>
          s.toLowerCase().includes(sectorLower) ||
          sectorLower.includes(s.toLowerCase())
      );

    if (!directTicker && !sectorHit) continue;

    const weight =
      (directTicker ? 1 : 0.45) *
      (item.impactLevel === 'ALTO' ? 12 : item.impactLevel === 'MEDIO' ? 7 : 3);

    if (item.sentiment === 'POSITIVO') {
      score += weight;
      positiveHits += 1;
    } else if (item.sentiment === 'NEGATIVO') {
      score -= weight * 1.15;
      negativeHits += 1;
    }
  }

  let note: string | null = null;
  if (positiveHits > 0 && negativeHits === 0) {
    note = `${positiveHits} ${positiveHits === 1 ? 'notizia favorevole' : 'notizie favorevoli'} recenti`;
  } else if (negativeHits > 0 && negativeHits >= positiveHits) {
    note = `${negativeHits} ${negativeHits === 1 ? 'notizia negativa' : 'notizie di attenzione'} recenti`;
  }

  return { score: clampScore(score), note };
}

export function scoreUniverseForStrategy(params: {
  catalog: CatalogProduct[];
  summary: PortfolioSummary;
  marketQuotes: MarketQuote[];
  technicalBySymbol: Record<string, TechnicalAnalysisSummary>;
  fundamentals: MarketFundamental[];
  macroContext: MacroContext | null;
  news: MarketNewsItem[];
  newsLinksById: Record<string, PortfolioNewsLink>;
  riskProfile: StrategyRiskProfile;
}): StrategyCandidateScore[] {
  const {
    catalog,
    summary,
    marketQuotes,
    technicalBySymbol,
    fundamentals,
    macroContext,
    news,
    newsLinksById,
    riskProfile,
  } = params;

  const quoteMap = new Map<string, MarketQuote>();
  for (const q of marketQuotes) {
    quoteMap.set(normalizeSymbolKey(q.symbolKey), q);
  }
  const fundamentalMap = new Map<string, MarketFundamental>();
  for (const f of fundamentals) {
    fundamentalMap.set(normalizeSymbolKey(f.symbolKey), f);
  }
  const positionMap = new Map<string, OpenPosition>();
  for (const p of summary.openPositions) {
    positionMap.set(p.symbolKey, p);
  }

  const weights = getPillarWeights(riskProfile);
  const scored: StrategyCandidateScore[] = [];

  for (const product of catalog) {
    const sym = normalizeSymbolKey(product.ticker);
    const pos = positionMap.get(sym);
    const quote = quoteMap.get(sym);

    if (!product.active && !pos) continue;

    let excludedReason = '';
    if (product.assetType === 'INDICE') {
      excludedReason = 'Benchmark/indice non acquistabile direttamente';
    } else if (isLeveragedOrDerivativeProduct(product)) {
      excludedReason = 'Escluso: prodotto a leva o derivato';
    } else if (!pos && product.finecoAvailable === 'NO') {
      excludedReason = 'Segnato non disponibile su Fineco';
    }

    const assetType: AssetType = product.assetType === 'INDICE' ? 'ETF' : product.assetType;
    const tech = technicalBySymbol[sym];
    const fundamental = fundamentalMap.get(sym);

    const techScore =
      tech && tech.technicalScore !== null ? clampScore(tech.technicalScore) : 50;
    const fundEval = scoreFundamentalAndCost(product, fundamental);
    const macroEval = scoreMacroAlignment(product, macroContext, riskProfile);
    const newsEval = scoreNewsAlignment(sym, product, news, newsLinksById);

    const pillars: StrategyPillarBreakdown = {
      technical: techScore,
      fundamental: fundEval.score,
      macro: macroEval.score,
      news: newsEval.score,
    };

    const compositeScore = clampScore(
      pillars.technical * weights.technical +
        pillars.fundamental * weights.fundamental +
        pillars.macro * weights.macro +
        pillars.news * weights.news
    );

    const hasTech = Boolean(tech && tech.technicalScore !== null && tech.barsCount >= 20);
    const hasPrice = Boolean((quote && quote.price > 0) || (pos && pos.currentPrice > 0));
    let confidence: StrategyConfidence = 'ALTA';
    if (!hasPrice || product.dataQuality !== 'OK' || (!hasTech && fundEval.missingCoreData)) {
      confidence = 'BASSA';
    } else if (!hasTech || fundEval.missingCoreData || product.finecoAvailable === 'TO_VERIFY') {
      confidence = 'MEDIA';
    }

    const keyReasons: string[] = [];
    if (hasTech && tech) {
      keyReasons.push(`Tecnico ${techScore}/100 (${tech.trendRegime.toLowerCase()})`);
    } else {
      keyReasons.push('Storico tecnico incompleto (confidenza ridotta)');
    }
    if (fundEval.notes[0]) keyReasons.push(fundEval.notes[0]);
    if (macroEval.note) keyReasons.push(macroEval.note);
    if (newsEval.note) keyReasons.push(newsEval.note);
    if (product.dataQuality !== 'OK') {
      keyReasons.push('Dati limitati sul prodotto');
    }

    const currentPrice = quote?.price && quote.price > 0 ? quote.price : pos?.currentPrice || 0;
    const currentFxRateToEur =
      quote?.fxRateToEur && quote.fxRateToEur > 0
        ? quote.fxRateToEur
        : pos?.currentFxRateToEur || 1;
    const currentPriceEur =
      quote?.priceEur && quote.priceEur > 0
        ? quote.priceEur
        : currentPrice * currentFxRateToEur;

    scored.push({
      symbolKey: sym,
      ticker: product.ticker,
      productName: product.name,
      isin: product.isin,
      assetType,
      currency: quote?.currency || product.currency,
      finecoAvailable: product.finecoAvailable,
      broadDiversified: product.broadDiversified,
      sector: product.sector || 'Diversificato',
      geography: product.geography || 'Globale',
      terPct: product.terPct,
      dataQuality: product.dataQuality,
      inPortfolio: Boolean(pos),
      inWatchlist: product.inWatchlist,
      currentPrice,
      currentFxRateToEur,
      currentPriceEur,
      portfolioWeightPct: pos?.weightPct || 0,
      portfolioPnlPct: pos?.unrealizedPnlPct || 0,
      compositeScore,
      confidence,
      pillars,
      excludedReason,
      keyReasons,
    });
  }

  return scored.sort((a, b) => {
    if (Boolean(a.excludedReason) !== Boolean(b.excludedReason)) {
      return a.excludedReason ? 1 : -1;
    }
    return b.compositeScore - a.compositeScore;
  });
}

function buildSuggestionKey(action: StrategyActionType, ticker: string, now = new Date()): string {
  const safeTicker = ticker.replace(/[^a-zA-Z0-9_\-]/g, '_').toUpperCase();
  const ym = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  return `${action}_${safeTicker}_${ym}`.slice(0, 100);
}

function roundQuantity(rawQty: number, priceEur: number, maxQty?: number): number {
  if (!Number.isFinite(rawQty) || rawQty <= 0 || priceEur <= 0) return 0;
  let qty: number;
  if (priceEur >= 1200) {
    qty = Math.max(0.01, Math.floor(rawQty * 100) / 100);
  } else {
    qty = Math.floor(rawQty);
    if (qty === 0 && rawQty >= 0.5) qty = 1;
  }
  if (maxQty !== undefined) {
    qty = Math.min(maxQty, qty);
    if (qty > 0 && qty < 0.0001) return 0;
  }
  return Number(qty.toFixed(4));
}

export function generateStrategySuggestions(params: {
  settings: PortfolioSettings;
  summary: PortfolioSummary;
  catalog: CatalogProduct[];
  marketQuotes: MarketQuote[];
  technicalBySymbol: Record<string, TechnicalAnalysisSummary>;
  fundamentals: MarketFundamental[];
  exposures: PortfolioExposureSummary;
  macroContext: MacroContext | null;
  news: MarketNewsItem[];
  newsLinksById: Record<string, PortfolioNewsLink>;
  existingRecords: StrategySuggestionRecord[];
  riskProfile: StrategyRiskProfile;
}): {
  candidates: StrategyCandidateScore[];
  activeDrafts: StrategySuggestionDraft[];
} {
  const {
    settings,
    summary,
    catalog,
    marketQuotes,
    technicalBySymbol,
    fundamentals,
    exposures,
    macroContext,
    news,
    newsLinksById,
    existingRecords,
    riskProfile,
  } = params;

  const candidates = scoreUniverseForStrategy({
    catalog,
    summary,
    marketQuotes,
    technicalBySymbol,
    fundamentals,
    macroContext,
    news,
    newsLinksById,
    riskProfile,
  });

  const candidateBySymbol = new Map<string, StrategyCandidateScore>();
  for (const c of candidates) {
    candidateBySymbol.set(c.symbolKey, c);
  }

  const sectorWeightMap = new Map<string, number>();
  for (const s of exposures.sectorExposures) {
    sectorWeightMap.set(s.label, s.weightPct);
  }
  const overLimitSectors = new Set(
    exposures.sectorExposures.filter((s) => s.exceedsLimit).map((s) => s.label)
  );

  const decidedKeysThisCycle = new Set(
    existingRecords
      .filter((r) => r.status === 'APPLIED' || r.status === 'IGNORED')
      .map((r) => r.suggestionKey)
  );

  const drafts: StrategySuggestionDraft[] = [];
  const symbolsPlanned = new Set<string>();
  const totalVal = Math.max(summary.totalPortfolioValueEur, settings.initialCapital, 1);

  // 1. PROTECTION / REBALANCE ON OPEN POSITIONS (SELL / REDUCE)
  for (const pos of summary.openPositions) {
    const cand = candidateBySymbol.get(pos.symbolKey);
    const score = cand?.compositeScore ?? 50;
    const pillars: StrategyPillarBreakdown = cand?.pillars ?? {
      technical: 50,
      fundamental: 50,
      macro: 50,
      news: 50,
    };
    const confidence: StrategyConfidence = cand?.confidence ?? 'MEDIA';
    const priceEur = pos.currentPriceEur > 0 ? pos.currentPriceEur : pos.currentPrice * pos.currentFxRateToEur;
    if (priceEur <= 0 || pos.quantity <= 0) continue;

    const stopBreached = pos.unrealizedPnlPct <= -settings.defaultStopLossPct;
    const singleLimit =
      pos.assetType === 'AZIONE'
        ? settings.maxSingleStockPct
        : cand?.broadDiversified
          ? settings.maxBroadEtfPct
          : Math.max(settings.maxSingleStockPct * 2, 25);
    const weightExceeded = pos.weightPct > singleLimit + 1.5;
    const sectorName = cand?.sector || 'Non classificato';
    const sectorExceeded = overLimitSectors.has(sectorName) && pos.weightPct >= 5;

    let action: StrategyActionType | null = null;
    let targetQty = 0;
    let rationale = '';
    let riskNote = '';
    let priority = 50;

    if (stopBreached) {
      if (pillars.technical <= 42 || pillars.news <= 40 || score < 46) {
        action = 'SELL';
        targetQty = pos.quantity;
        priority = 100;
        rationale = `Soglia di stop loss (-${settings.defaultStopLossPct}%) superata con rendimento attuale ${formatPct(pos.unrealizedPnlPct)} e quadro tecnico/news debole (${score}/100). Chiusura completa consigliata per proteggere il capitale virtuale.`;
      } else {
        action = 'REDUCE';
        targetQty = roundQuantity(pos.quantity * 0.5, priceEur, pos.quantity);
        priority = 92;
        rationale = `Posizione in perdita oltre lo stop loss (-${settings.defaultStopLossPct}% -> ${formatPct(pos.unrealizedPnlPct)}), ma fondamentali/macro restano discreti (${score}/100). Riduzione del 50% per contenere il drawdown.`;
      }
      riskNote = `Stop loss di default (-${settings.defaultStopLossPct}%) attivato.`;
    } else if (weightExceeded) {
      action = 'REDUCE';
      const excessWeight = pos.weightPct - Math.max(1, singleLimit - 1);
      const trimValueEur = (excessWeight / 100) * totalVal;
      targetQty = roundQuantity(trimValueEur / priceEur, priceEur, pos.quantity * 0.8);
      priority = 85;
      rationale = `Peso in portafoglio (${formatNumber(pos.weightPct, 1)}%) superiore al limite massimo configurato (${singleLimit}%). Alleggerimento suggerito per riportare il rischio singolo entro i parametri.`;
      riskNote = `Regola concentrazione: max ${singleLimit}% rispettata dopo la riduzione.`;
    } else if (sectorExceeded && score < 65) {
      action = 'REDUCE';
      targetQty = roundQuantity(pos.quantity * 0.35, priceEur, pos.quantity * 0.75);
      priority = 78;
      rationale = `Il settore "${sectorName}" supera il tetto look-through (${settings.maxSectorPct}%). Riduzione parziale per riequilibrare l'esposizione settoriale.`;
      riskNote = `Settore "${sectorName}" oltre la soglia max ${settings.maxSectorPct}%.`;
    } else if (score <= 34 && pos.weightPct >= 3) {
      if (score <= 22 && pillars.technical <= 32) {
        action = 'SELL';
        targetQty = pos.quantity;
        priority = 80;
        rationale = `Deterioramento critico multi-fattore (${score}/100: Tecnico ${pillars.technical}, News ${pillars.news}). Uscita totale preventiva consigliata.`;
        riskNote = `Chiusura completa per debolezza strutturale prima dello stop-loss.`;
      } else {
        action = 'REDUCE';
        targetQty = roundQuantity(pos.quantity * 0.5, priceEur, pos.quantity);
        priority = 70;
        rationale = `Punteggio multi-fattore deteriorato (${score}/100: Tecnico ${pillars.technical}, News ${pillars.news}). Presa di profitto o riduzione difensiva del rischio.`;
        riskNote = `Controllo qualità segnale e gestione rischio attivo.`;
      }
    }

    if (!action || targetQty <= 0) continue;
    const amountEur = targetQty * priceEur;
    if (amountEur < 120 && action !== 'SELL') continue;

    const suggestionKey = buildSuggestionKey(action, pos.ticker);
    symbolsPlanned.add(pos.symbolKey);

    if (decidedKeysThisCycle.has(suggestionKey)) continue;

    const comm = getDefaultCommissionForType(settings, pos.assetType);
    drafts.push({
      suggestionKey,
      action,
      ticker: pos.ticker,
      productName: pos.productName,
      isin: pos.isin,
      assetType: pos.assetType,
      currency: pos.currency,
      suggestedPrice: Number(pos.currentPrice.toFixed(4)),
      suggestedFxRateToEur: Number(pos.currentFxRateToEur.toFixed(6)),
      suggestedQuantity: targetQty,
      suggestedAmountEur: Number(amountEur.toFixed(2)),
      estimatedCommissionEur: comm,
      compositeScore: score,
      confidence,
      pillars,
      rationale,
      riskNote,
      finecoAvailable: cand?.finecoAvailable || 'TO_VERIFY',
      priorityOrder: priority,
    });
  }

  // 2. DEPLOYMENT / DIVERSIFICATION (BUY / INCREASE) WITHIN CASH & RISK CAPS
  const minReserveEur = totalVal * (settings.minCashPct / 100);
  let remainingInvestableCash = Math.max(0, summary.cashEur - minReserveEur);

  const needsDiversification = summary.openPositions.length < settings.minPositions;
  const minBuyScore = needsDiversification ? 52 : 58;
  const usedExposureBuckets = new Set<string>();

  if (remainingInvestableCash >= 350) {
    // Prioritize core diversified ETFs / bonds if openPositions < minPositions, while respecting compositeScore
    const sortedBuyCandidates = candidates
      .filter((c) => !c.excludedReason && c.currentPriceEur > 0)
      .sort((a, b) => {
        const aBoost =
          needsDiversification && !a.inPortfolio && a.broadDiversified ? 6 : 0;
        const bBoost =
          needsDiversification && !b.inPortfolio && b.broadDiversified ? 6 : 0;
        return b.compositeScore + bBoost - (a.compositeScore + aBoost);
      });

    let buyCount = 0;
    for (const cand of sortedBuyCandidates) {
      if (buyCount >= 6 || remainingInvestableCash < 300) break;
      if (symbolsPlanned.has(cand.symbolKey)) continue;
      if (cand.compositeScore < minBuyScore) continue;

      const comm = getDefaultCommissionForType(settings, cand.assetType);
      const maxSinglePct =
        cand.assetType === 'AZIONE'
          ? settings.maxSingleStockPct
          : cand.broadDiversified
            ? settings.maxBroadEtfPct
            : Math.max(settings.maxSingleStockPct * 2, 25);

      const singleHeadroomEur = Math.max(
        0,
        (maxSinglePct / 100) * totalVal - (cand.portfolioWeightPct / 100) * totalVal
      );
      if (singleHeadroomEur < 250) continue;

      // Sector cap check (skip check for broad diversified global/multi-sector ETFs)
      const currentSectorPct = sectorWeightMap.get(cand.sector) || 0;
      const isSpecificSector =
        !cand.broadDiversified &&
        cand.sector !== 'Diversificato' &&
        cand.sector !== 'Non classificato';
      let sectorHeadroomEur = remainingInvestableCash;
      if (isSpecificSector) {
        sectorHeadroomEur = Math.max(
          0,
          ((settings.maxSectorPct - currentSectorPct) / 100) * totalVal
        );
        if (sectorHeadroomEur < 250) continue;
      }

      // Avoid suggesting two near-identical non-held products in the exact same bucket at once
      const bucketKey = `${cand.assetType}_${cand.sector}_${cand.geography}`;
      if (!cand.inPortfolio && cand.assetType !== 'AZIONE' && usedExposureBuckets.has(bucketKey)) {
        continue;
      }

      // Target sizing based on risk profile and diversification
      const idealSlicePct =
        cand.broadDiversified
          ? riskProfile === 'PRUDENTE'
            ? 14
            : 18
          : cand.assetType === 'AZIONE'
            ? riskProfile === 'DINAMICO'
              ? 8
              : 6
            : 10;

      const targetBudgetEur = Math.min(
        remainingInvestableCash - comm,
        singleHeadroomEur,
        sectorHeadroomEur,
        (idealSlicePct / 100) * totalVal
      );
      if (targetBudgetEur < 250) continue;

      const qty = roundQuantity(targetBudgetEur / cand.currentPriceEur, cand.currentPriceEur);
      if (qty <= 0) continue;

      const actualAmountEur = qty * cand.currentPriceEur;
      if (actualAmountEur + comm > remainingInvestableCash) continue;
      if (actualAmountEur > singleHeadroomEur * 1.02) continue;

      const action: StrategyActionType = cand.inPortfolio ? 'INCREASE' : 'BUY';
      const suggestionKey = buildSuggestionKey(action, cand.ticker);
      if (decidedKeysThisCycle.has(suggestionKey)) continue;

      const finecoNote =
        cand.finecoAvailable === 'YES'
          ? 'Fineco confermato'
          : 'Disponibilità Fineco da verificare';
      const dataNote =
        cand.dataQuality !== 'OK' || cand.confidence === 'BASSA'
          ? ' Dati parziali: confidenza ridotta.'
          : '';
      const actionVerb =
        action === 'BUY' ? 'Ingresso per diversificazione e qualità' : 'Incremento posizione';
      const rationale = `${actionVerb} (${cand.compositeScore}/100): ${cand.keyReasons.slice(0, 3).join('; ')}.${dataNote}`;

      const projectedWeightPct =
        cand.portfolioWeightPct + (actualAmountEur / totalVal) * 100;
      const riskNote = `Peso stimato ${formatNumber(projectedWeightPct, 1)}% (limite ${maxSinglePct}%) · Riserva cassa ≥ ${settings.minCashPct}% · ${finecoNote}`;

      drafts.push({
        suggestionKey,
        action,
        ticker: cand.ticker,
        productName: cand.productName,
        isin: cand.isin,
        assetType: cand.assetType,
        currency: cand.currency,
        suggestedPrice: Number(cand.currentPrice.toFixed(4)),
        suggestedFxRateToEur: Number(cand.currentFxRateToEur.toFixed(6)),
        suggestedQuantity: qty,
        suggestedAmountEur: Number(actualAmountEur.toFixed(2)),
        estimatedCommissionEur: comm,
        compositeScore: cand.compositeScore,
        confidence: cand.confidence,
        pillars: cand.pillars,
        rationale,
        riskNote,
        finecoAvailable: cand.finecoAvailable,
        priorityOrder: (action === 'BUY' && needsDiversification ? 68 : 60) + Math.round(cand.compositeScore / 10),
      });

      remainingInvestableCash -= actualAmountEur + comm;
      if (isSpecificSector) {
        sectorWeightMap.set(
          cand.sector,
          currentSectorPct + (actualAmountEur / totalVal) * 100
        );
      }
      usedExposureBuckets.add(bucketKey);
      symbolsPlanned.add(cand.symbolKey);
      buyCount += 1;
    }
  }

  drafts.sort((a, b) => b.priorityOrder - a.priorityOrder);

  return {
    candidates,
    activeDrafts: drafts.slice(0, 8),
  };
}

export function computeSessionDiff(params: {
  baselineMeta: StrategyMetaRecord | null;
  currentSummary: PortfolioSummary;
  sp500Quote: MarketQuote | undefined;
  macroContext: MacroContext | null;
  activeAlerts: PortfolioAlertRecord[];
  news: MarketNewsItem[];
  activeDrafts: StrategySuggestionDraft[];
}): StrategyChangeSummary {
  const {
    baselineMeta,
    currentSummary,
    sp500Quote,
    macroContext,
    activeAlerts,
    news,
    activeDrafts,
  } = params;

  const currentRegime = macroContext?.regimeLabel || '';
  const currentHighNewsCount = news.filter((n) => n.impactLevel === 'ALTO').length;
  const currentActiveAlerts = activeAlerts.filter((a) => a.active).length;

  if (!baselineMeta || !baselineMeta.snapshotAtMs) {
    return {
      hasBaseline: false,
      previousSnapshotIso: '',
      hoursSinceLastVisit: null,
      portfolioDeltaEur: null,
      portfolioDeltaPct: null,
      sp500DeltaPct: null,
      regimeChanged: false,
      previousRegime: '',
      currentRegime,
      newAlertsCount: 0,
      newHighNewsCount: 0,
      enteredSuggestions: activeDrafts.map((d) => d.ticker),
      exitedSuggestions: [],
      bullets: [
        'Primo checkpoint strategico registrato: dalla prossima apertura vedrai il confronto puntuale su portafoglio, S&P 500, regime macro, allarmi e suggerimenti cambiati.',
      ],
    };
  }

  const hoursSinceLastVisit = Math.max(
    0,
    (Date.now() - baselineMeta.snapshotAtMs) / (1000 * 60 * 60)
  );
  const portfolioDeltaEur = currentSummary.totalPortfolioValueEur - baselineMeta.portfolioValueEur;
  const portfolioDeltaPct =
    baselineMeta.portfolioValueEur > 0
      ? (portfolioDeltaEur / baselineMeta.portfolioValueEur) * 100
      : null;

  const sp500DeltaPct =
    baselineMeta.sp500Price > 0 && sp500Quote && sp500Quote.price > 0
      ? ((sp500Quote.price - baselineMeta.sp500Price) / baselineMeta.sp500Price) * 100
      : null;

  const regimeChanged =
    Boolean(baselineMeta.regimeLabel) &&
    Boolean(currentRegime) &&
    baselineMeta.regimeLabel !== currentRegime;

  const newAlertsCount = Math.max(0, currentActiveAlerts - baselineMeta.activeAlertsCount);
  const newHighNewsCount = Math.max(0, currentHighNewsCount - baselineMeta.highNewsCount);

  const prevKeys = new Set(baselineMeta.topSuggestionKeys || []);
  const currKeys = new Set(activeDrafts.map((d) => d.suggestionKey));

  const enteredSuggestions = activeDrafts
    .filter((d) => !prevKeys.has(d.suggestionKey))
    .map((d) => `${d.action === 'BUY' || d.action === 'INCREASE' ? '+' : '-'}${d.ticker}`);

  const exitedSuggestions = (baselineMeta.topSuggestionKeys || [])
    .filter((k) => !currKeys.has(k))
    .map((k) => k.split('_')[1] || k);

  const bullets: string[] = [];

  if (Math.abs(portfolioDeltaEur) >= 0.5) {
    bullets.push(
      `Portafoglio virtuale ${portfolioDeltaEur >= 0 ? 'in rialzo' : 'in calo'} di ${formatEur(portfolioDeltaEur, true)} (${formatPct(portfolioDeltaPct ?? 0)}) dall'ultimo checkpoint.`
    );
  } else {
    bullets.push('Valore del portafoglio virtuale invariato rispetto all’ultimo checkpoint.');
  }

  if (sp500DeltaPct !== null && Math.abs(sp500DeltaPct) >= 0.01) {
    bullets.push(
      `S&P 500 variato del ${formatPct(sp500DeltaPct)} nello stesso intervallo.`
    );
  }

  if (regimeChanged) {
    bullets.push(
      `Cambio di regime macro: da ${baselineMeta.regimeLabel} a ${currentRegime}.`
    );
  }

  if (newAlertsCount > 0) {
    bullets.push(
      `Rilevati ${newAlertsCount} ${newAlertsCount === 1 ? 'nuovo allarme attivo' : 'nuovi allarmi attivi'}.`
    );
  }

  if (newHighNewsCount > 0) {
    bullets.push(
      `${newHighNewsCount} ${newHighNewsCount === 1 ? 'nuova notizia' : 'nuove notizie'} ad alto impatto aggiunte in analisi.`
    );
  }

  if (enteredSuggestions.length > 0) {
    bullets.push(`Nuovi segnali entrati in lista: ${enteredSuggestions.join(', ')}.`);
  }
  if (exitedSuggestions.length > 0) {
    bullets.push(`Segnali usciti o già gestiti: ${exitedSuggestions.join(', ')}.`);
  }

  if (bullets.length === 1 && enteredSuggestions.length === 0 && exitedSuggestions.length === 0) {
    bullets.push('Nessuna variazione rilevante nei segnali strategici o nel contesto macro.');
  }

  return {
    hasBaseline: true,
    previousSnapshotIso: baselineMeta.snapshotAtIso,
    hoursSinceLastVisit,
    portfolioDeltaEur,
    portfolioDeltaPct,
    sp500DeltaPct,
    regimeChanged,
    previousRegime: baselineMeta.regimeLabel,
    currentRegime,
    newAlertsCount,
    newHighNewsCount,
    enteredSuggestions,
    exitedSuggestions,
    bullets,
  };
}
