import { auth } from '../lib/firebase';
import { normalizeSymbolKey } from '../lib/portfolioEngine';
import {
  MacroContext,
  MarketFundamental,
  MarketNewsItem,
  PortfolioAlertRecord,
  PortfolioExposureSummary,
  PortfolioNewsLink,
  PortfolioReportRecord,
  PortfolioSettings,
  PortfolioSummary,
  SavedBacktestRecord,
  StrategyCandidateScore,
  StrategyRiskProfile,
  StrategySuggestionDraft,
  TechnicalAnalysisSummary,
} from '../types/portfolio';
import { CryptoHighImpactAlert } from '../lib/cryptoEngine';
import {
  CryptoMarketPulse,
  CryptoPortfolioSettings,
  CryptoPortfolioSummary,
  CryptoStrategyCandidateScore,
  CryptoStrategySuggestion,
  CryptoTechnicalAnalysis,
} from '../types/crypto';

export interface AssistantChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AssistantWorkspaceSnapshot {
  generatedAtIso: string;
  activeTab: string;
  selectedAnalysisTicker?: string;
  riskProfile: string;
  portfolio: {
    initialCapitalEur: number;
    totalValueEur: number;
    cashEur: number;
    cashPct: number;
    investedCostEur: number;
    totalPnlEur: number;
    totalPnlPct: number;
    realizedPnlEur: number;
    unrealizedPnlEur: number;
    commissionsEur: number;
    openPositionsCount: number;
    openPositions: Array<{
      ticker: string;
      name: string;
      assetType: string;
      currency: string;
      weightPct: number;
      pnlPct: number;
      pnlEur: number;
      marketValueEur: number;
      avgPrice: number;
      currentPrice: number;
    }>;
  };
  riskRules: {
    maxSingleStockPct: number;
    maxBroadEtfPct: number;
    maxSectorPct: number;
    minCashPct: number;
    defaultStopLossPct: number;
    minPositions: number;
  };
  exposures: {
    usdExposurePct: number;
    nonEurInvestedPct: number;
    topSectors: Array<{ label: string; weightPct: number; exceedsLimit: boolean }>;
    currencies: Array<{ label: string; weightPct: number }>;
  };
  macroContext: {
    regimeLabel: string;
    geopoliticalRisk: string;
    regimeSummary: string;
    ecbStance: string;
    fedStance: string;
    inflationOutlook: string;
    fetchedAtIso: string;
  } | null;
  activeAlerts: Array<{
    category: string;
    severity: string;
    title: string;
    detail: string;
    ticker: string;
  }>;
  activeSuggestions: Array<{
    action: string;
    ticker: string;
    name: string;
    compositeScore: number;
    confidence: string;
    pillars: { technical: number; fundamental: number; macro: number; news: number };
    suggestedAmountEur: number;
    suggestedQuantity: number;
    rationale: string;
    riskNote: string;
    finecoAvailable: string;
  }>;
  topRankedCandidates: Array<{
    ticker: string;
    name: string;
    assetType: string;
    compositeScore: number;
    confidence: string;
    pillars: { technical: number; fundamental: number; macro: number; news: number };
    inPortfolio: boolean;
    excludedReason: string;
    keyReasons: string[];
  }>;
  selectedAssetAnalysis?: {
    ticker: string;
    barsCount: number;
    trendRegime: string;
    technicalScore: number | null;
    distSma20Pct: number | null;
    distSma50Pct: number | null;
    distSma200Pct: number | null;
    rsi14: number | null;
    rsiState: string;
    macdState: string;
    volatilityAnnPct: number | null;
    drawdownFrom52WHighPct: number | null;
    scoreFactors: Array<{ label: string; impact: number; detail: string }>;
    fundamentals?: {
      peTrailing: number | null;
      peForward: number | null;
      roePct: number | null;
      profitMarginPct: number | null;
      debtToEbitda: number | null;
      revenueGrowthPct: number | null;
      terPct: number | null;
    };
  } | null;
  recentHighOrLinkedNews: Array<{
    title: string;
    sentiment: string;
    impactLevel: string;
    category: string;
    linkedTickers: string[];
    summaryReason: string;
  }>;
  latestSavedBacktest?: {
    name: string;
    strategyMode: string;
    horizon: string;
    netReturnPct: number;
    grossReturnPct: number;
    benchmarkReturnPct: number | null;
    maxDrawdownPct: number;
    sharpeRatio: number | null;
    totalCommissionsEur: number;
    tradesCount: number;
  } | null;
  latestSavedReport?: {
    reportType: string;
    verdict: string;
    netReturnPct: number;
    sp500ReturnPct: number | null;
    eurBenchReturnPct: number | null;
    elapsedTestDays: number;
  } | null;
  cryptoAndGlobal?: {
    globalTotalValueEur: number;
    globalInitialCapitalEur: number;
    globalTotalPnlEur: number;
    globalTotalPnlPct: number;
    cryptoTotalValueEur: number;
    cryptoInitialCapitalEur: number;
    cryptoCashEur: number;
    cryptoCashPct: number;
    cryptoStablecoinEur?: number;
    cryptoLiquidityPct?: number;
    cryptoBtcEthCorePct?: number;
    cryptoAltcoinPct?: number;
    cryptoTotalPnlEur: number;
    cryptoTotalPnlPct: number;
    cryptoRiskProfile?: string;
    cryptoTradingFeePct?: number;
    fearGreedValue: number | null;
    fearGreedLabel?: string;
    cycleRegime: string;
    btcDominancePct?: number | null;
    totalMarketCapEur?: number | null;
    nasdaqCorrelation30d?: number | null;
    rules?: {
      maxSingleAssetPct: number;
      minBtcEthCorePct: number;
      minStableCashPct: number;
      defaultStopLossPct: number;
      defaultTakeProfitPct: number;
      minPositions: number;
    };
    openPositions: Array<{
      symbol: string;
      name: string;
      category?: string;
      weightPct: number;
      pnlPct: number;
      marketValueEur: number;
      avgPriceEur?: number;
      currentPriceEur?: number;
    }>;
    activeSuggestions?: Array<{
      action: string;
      symbol: string;
      name: string;
      compositeScore: number;
      confidence: string;
      pillars: {
        technical: number;
        cycleSentiment: number;
        riskStructure: number;
        newsCatalyst: number;
      };
      suggestedAmountEur: number;
      rationale: string;
      riskNote: string;
    }>;
    topCandidates?: Array<{
      symbol: string;
      name: string;
      category: string;
      compositeScore: number;
      confidence: string;
      pillars: {
        technical: number;
        cycleSentiment: number;
        riskStructure: number;
        newsCatalyst: number;
      };
      inPortfolio: boolean;
      strategyNote: string;
    }>;
    highImpactAlerts?: Array<{
      sentiment: string;
      topicLabel: string;
      title: string;
      impactSummary: string;
      exposedPositions: string[];
      exposedCatalog: string[];
      isUnconfirmed: boolean;
    }>;
    selectedCryptoAnalysis?: {
      symbol: string;
      barsCount: number;
      trendRegime: string;
      technicalScore: number | null;
      rsi14: number | null;
      rsiState: string;
      macdState: string;
      distSma50Pct: number | null;
      distSma200Pct: number | null;
      volatilityAnn365Pct: number | null;
      drawdownFromHighPct: number | null;
      factors: Array<{ label: string; impact: number; detail: string }>;
    } | null;
  } | null;
}

export function buildAssistantContextSnapshot(params: {
  activeTab: string;
  selectedAnalysisTicker: string;
  riskProfile: StrategyRiskProfile;
  settings: PortfolioSettings;
  summary: PortfolioSummary;
  exposures: PortfolioExposureSummary;
  macroContext: MacroContext | null;
  alerts: PortfolioAlertRecord[];
  activeDrafts: StrategySuggestionDraft[];
  candidates: StrategyCandidateScore[];
  technicalBySymbol: Record<string, TechnicalAnalysisSummary>;
  fundamentals: MarketFundamental[];
  news: MarketNewsItem[];
  newsLinksById: Record<string, PortfolioNewsLink>;
  savedBacktests: SavedBacktestRecord[];
  savedReports: PortfolioReportRecord[];
  cryptoSummary?: CryptoPortfolioSummary;
  cryptoSettings?: CryptoPortfolioSettings;
  cryptoPulse?: CryptoMarketPulse | null;
  selectedCryptoSymbol?: string;
  cryptoTechnicalBySymbol?: Record<string, CryptoTechnicalAnalysis>;
  cryptoSuggestions?: CryptoStrategySuggestion[];
  cryptoCandidates?: CryptoStrategyCandidateScore[];
  cryptoHighImpactAlerts?: CryptoHighImpactAlert[];
}): AssistantWorkspaceSnapshot {
  const {
    activeTab,
    selectedAnalysisTicker,
    riskProfile,
    settings,
    summary,
    exposures,
    macroContext,
    alerts,
    activeDrafts,
    candidates,
    technicalBySymbol,
    fundamentals,
    news,
    newsLinksById,
    savedBacktests,
    savedReports,
    cryptoSummary,
    cryptoSettings,
    cryptoPulse,
    selectedCryptoSymbol,
    cryptoTechnicalBySymbol,
    cryptoSuggestions = [],
    cryptoCandidates = [],
    cryptoHighImpactAlerts = [],
  } = params;

  const selectedSym = normalizeSymbolKey(selectedAnalysisTicker);
  const selectedTech = technicalBySymbol[selectedSym];
  const selectedFund = fundamentals.find(
    (f) => normalizeSymbolKey(f.symbolKey) === selectedSym
  );

  const prioritizedNews = news
    .filter((n) => n.impactLevel === 'ALTO' || Boolean(newsLinksById[n.id]))
    .slice(0, 8)
    .map((n) => {
      const link = newsLinksById[n.id];
      return {
        title: n.title.slice(0, 140),
        sentiment: n.sentiment,
        impactLevel: n.impactLevel,
        category: n.category,
        linkedTickers: link?.matchedPositions.map((m) => m.ticker) || n.relatedTickers.slice(0, 3),
        summaryReason: (link?.summaryReason || n.interpretation || n.summary || '').slice(0, 180),
      };
    });

  const latestBt = savedBacktests[0];
  const latestRpt = savedReports[0];

  return {
    generatedAtIso: new Date().toISOString(),
    activeTab,
    selectedAnalysisTicker,
    riskProfile,
    portfolio: {
      initialCapitalEur: settings.initialCapital,
      totalValueEur: Number(summary.totalPortfolioValueEur.toFixed(2)),
      cashEur: Number(summary.cashEur.toFixed(2)),
      cashPct: Number(summary.cashPct.toFixed(2)),
      investedCostEur: Number(summary.totalCostBasisEur.toFixed(2)),
      totalPnlEur: Number(summary.totalPnlEur.toFixed(2)),
      totalPnlPct: Number(summary.totalPnlPct.toFixed(2)),
      realizedPnlEur: Number(summary.realizedPnlEur.toFixed(2)),
      unrealizedPnlEur: Number(summary.unrealizedPnlEur.toFixed(2)),
      commissionsEur: Number(summary.totalCommissionsEur.toFixed(2)),
      openPositionsCount: summary.openPositions.length,
      openPositions: summary.openPositions.slice(0, 20).map((p) => ({
        ticker: p.ticker,
        name: p.productName,
        assetType: p.assetType,
        currency: p.currency,
        weightPct: Number(p.weightPct.toFixed(2)),
        pnlPct: Number(p.unrealizedPnlPct.toFixed(2)),
        pnlEur: Number(p.unrealizedPnlEur.toFixed(2)),
        marketValueEur: Number(p.marketValueEur.toFixed(2)),
        avgPrice: Number(p.avgCostEur.toFixed(4)),
        currentPrice: Number(p.currentPriceEur.toFixed(4)),
      })),
    },
    riskRules: {
      maxSingleStockPct: settings.maxSingleStockPct,
      maxBroadEtfPct: settings.maxBroadEtfPct,
      maxSectorPct: settings.maxSectorPct,
      minCashPct: settings.minCashPct,
      defaultStopLossPct: settings.defaultStopLossPct,
      minPositions: settings.minPositions,
    },
    exposures: {
      usdExposurePct: Number(exposures.usdExposurePct.toFixed(2)),
      nonEurInvestedPct: Number(exposures.nonEurInvestedPct.toFixed(2)),
      topSectors: exposures.sectorExposures.slice(0, 8).map((s) => ({
        label: s.label,
        weightPct: Number(s.weightPct.toFixed(2)),
        exceedsLimit: Boolean(s.exceedsLimit),
      })),
      currencies: exposures.currencyExposures.map((c) => ({
        label: c.label,
        weightPct: Number(c.weightPct.toFixed(2)),
      })),
    },
    macroContext: macroContext
      ? {
          regimeLabel: macroContext.regimeLabel,
          geopoliticalRisk: macroContext.geopoliticalRisk,
          regimeSummary: macroContext.regimeSummary.slice(0, 400),
          ecbStance: macroContext.ecbStance.slice(0, 250),
          fedStance: macroContext.fedStance.slice(0, 250),
          inflationOutlook: macroContext.inflationOutlook.slice(0, 250),
          fetchedAtIso: macroContext.fetchedAtIso,
        }
      : null,
    activeAlerts: alerts
      .filter((a) => a.active)
      .slice(0, 12)
      .map((a) => ({
        category: a.category,
        severity: a.severity,
        title: a.title.slice(0, 120),
        detail: a.detail.slice(0, 240),
        ticker: a.relatedTicker,
      })),
    activeSuggestions: activeDrafts.slice(0, 8).map((d) => ({
      action: d.action,
      ticker: d.ticker,
      name: d.productName,
      compositeScore: d.compositeScore,
      confidence: d.confidence,
      pillars: d.pillars,
      suggestedAmountEur: d.suggestedAmountEur,
      suggestedQuantity: d.suggestedQuantity,
      rationale: d.rationale.slice(0, 280),
      riskNote: d.riskNote.slice(0, 180),
      finecoAvailable: d.finecoAvailable,
    })),
    topRankedCandidates: candidates.slice(0, 15).map((c) => ({
      ticker: c.ticker,
      name: c.productName,
      assetType: c.assetType,
      compositeScore: c.compositeScore,
      confidence: c.confidence,
      pillars: c.pillars,
      inPortfolio: c.inPortfolio,
      excludedReason: c.excludedReason,
      keyReasons: c.keyReasons.slice(0, 4),
    })),
    selectedAssetAnalysis: selectedTech
      ? {
          ticker: selectedAnalysisTicker,
          barsCount: selectedTech.barsCount,
          trendRegime: selectedTech.trendRegime,
          technicalScore: selectedTech.technicalScore,
          distSma20Pct: selectedTech.distSma20Pct,
          distSma50Pct: selectedTech.distSma50Pct,
          distSma200Pct: selectedTech.distSma200Pct,
          rsi14: selectedTech.rsi14,
          rsiState: selectedTech.rsiState,
          macdState: selectedTech.macdState,
          volatilityAnnPct: selectedTech.volatilityAnnPct,
          drawdownFrom52WHighPct: selectedTech.drawdownFrom52WHighPct,
          scoreFactors: selectedTech.scoreFactors.map((sf) => ({
            label: sf.label,
            impact: sf.impact,
            detail: sf.detail,
          })),
          fundamentals: selectedFund
            ? {
                peTrailing: selectedFund.peTrailing,
                peForward: selectedFund.peForward,
                roePct: selectedFund.roePct,
                profitMarginPct: selectedFund.profitMarginPct,
                debtToEbitda: selectedFund.debtToEbitda,
                revenueGrowthPct: selectedFund.revenueGrowthPct,
                terPct: selectedFund.terPct,
              }
            : undefined,
        }
      : null,
    recentHighOrLinkedNews: prioritizedNews,
    latestSavedBacktest: latestBt
      ? {
          name: latestBt.name,
          strategyMode: latestBt.strategyMode,
          horizon: latestBt.horizon,
          netReturnPct: latestBt.totalReturnPct,
          grossReturnPct: latestBt.grossReturnPct,
          benchmarkReturnPct: latestBt.sp500ReturnPct,
          maxDrawdownPct: latestBt.maxDrawdownPct,
          sharpeRatio: latestBt.sharpeRatio,
          totalCommissionsEur: latestBt.totalCommissionsEur,
          tradesCount: latestBt.tradesCount,
        }
      : null,
    latestSavedReport: latestRpt
      ? {
          reportType: latestRpt.reportType,
          verdict: latestRpt.verdictStatus,
          netReturnPct: latestRpt.netReturnPct,
          sp500ReturnPct: latestRpt.sp500ReturnPct,
          eurBenchReturnPct: latestRpt.eurBenchReturnPct,
          elapsedTestDays: latestRpt.elapsedTestDays,
        }
      : null,
    cryptoAndGlobal: cryptoSummary
      ? (() => {
          const globalInitialCapitalEur =
            settings.initialCapital + (cryptoSettings?.initialCapital || cryptoSummary.initialCapital);
          const globalTotalValueEur =
            summary.totalPortfolioValueEur + cryptoSummary.totalPortfolioValueEur;
          const globalTotalPnlEur = summary.totalPnlEur + cryptoSummary.totalPnlEur;
          const globalTotalPnlPct =
            globalInitialCapitalEur > 0 ? (globalTotalPnlEur / globalInitialCapitalEur) * 100 : 0;

          const targetCryptoSym =
            selectedCryptoSymbol ||
            cryptoSuggestions[0]?.symbol ||
            cryptoSummary.openPositions[0]?.symbolKey ||
            'BTC-EUR';
          const selectedCryptoTech = cryptoTechnicalBySymbol?.[targetCryptoSym] || null;

          return {
            globalTotalValueEur: Number(globalTotalValueEur.toFixed(2)),
            globalInitialCapitalEur: Number(globalInitialCapitalEur.toFixed(2)),
            globalTotalPnlEur: Number(globalTotalPnlEur.toFixed(2)),
            globalTotalPnlPct: Number(globalTotalPnlPct.toFixed(2)),
            cryptoTotalValueEur: Number(cryptoSummary.totalPortfolioValueEur.toFixed(2)),
            cryptoInitialCapitalEur: Number(cryptoSummary.initialCapital.toFixed(2)),
            cryptoCashEur: Number(cryptoSummary.cashEur.toFixed(2)),
            cryptoCashPct: Number(cryptoSummary.cashPct.toFixed(2)),
            cryptoStablecoinEur: Number(cryptoSummary.stablecoinsEur.toFixed(2)),
            cryptoLiquidityPct: Number(cryptoSummary.liquidityPct.toFixed(2)),
            cryptoBtcEthCorePct: Number(cryptoSummary.btcEthCorePct.toFixed(2)),
            cryptoAltcoinPct: Number(cryptoSummary.altcoinPct.toFixed(2)),
            cryptoTotalPnlEur: Number(cryptoSummary.totalPnlEur.toFixed(2)),
            cryptoTotalPnlPct: Number(cryptoSummary.totalPnlPct.toFixed(2)),
            cryptoRiskProfile: cryptoSettings?.riskProfile || 'BILANCIATO',
            cryptoTradingFeePct: cryptoSettings?.tradingFeePct ?? 0.4,
            fearGreedValue: cryptoPulse ? cryptoPulse.fearGreedValue : null,
            fearGreedLabel: cryptoPulse ? cryptoPulse.fearGreedLabel : undefined,
            cycleRegime: cryptoPulse ? cryptoPulse.cycleRegime : 'LATERALE',
            btcDominancePct: cryptoPulse ? cryptoPulse.btcDominancePct : null,
            totalMarketCapEur: cryptoPulse ? cryptoPulse.totalMarketCapEur : null,
            nasdaqCorrelation30d: cryptoPulse?.corrNasdaq30d ?? null,
            rules: cryptoSettings
              ? {
                  maxSingleAssetPct: cryptoSettings.maxSingleAssetPct,
                  minBtcEthCorePct: cryptoSettings.minBtcEthCorePct,
                  minStableCashPct: cryptoSettings.minStableCashPct,
                  defaultStopLossPct: cryptoSettings.defaultStopLossPct,
                  defaultTakeProfitPct: cryptoSettings.defaultTakeProfitPct,
                  minPositions: cryptoSettings.minPositions,
                }
              : undefined,
            openPositions: cryptoSummary.openPositions.slice(0, 15).map((p) => ({
              symbol: p.symbolKey,
              name: p.assetName,
              category: p.category,
              weightPct: Number(p.weightPct.toFixed(2)),
              pnlPct: Number(p.unrealizedPnlPct.toFixed(2)),
              marketValueEur: Number(p.marketValueEur.toFixed(2)),
              avgPriceEur: Number(p.avgCostEur.toFixed(4)),
              currentPriceEur: Number(p.currentPriceEur.toFixed(4)),
            })),
            activeSuggestions: cryptoSuggestions.slice(0, 8).map((s) => ({
              action: s.action,
              symbol: s.symbol,
              name: s.assetName,
              compositeScore: s.compositeScore,
              confidence: s.confidence,
              pillars: s.pillars,
              suggestedAmountEur: Number(s.suggestedAmountEur.toFixed(2)),
              rationale: s.rationale.slice(0, 280),
              riskNote: s.riskNote.slice(0, 180),
            })),
            topCandidates: cryptoCandidates.slice(0, 14).map((c) => ({
              symbol: c.symbolKey,
              name: c.name,
              category: c.category,
              compositeScore: c.compositeScore,
              confidence: c.confidence,
              pillars: c.pillars,
              inPortfolio: c.inPortfolio,
              strategyNote: (c.strategyNote || c.keyReasons[0] || '').slice(0, 180),
            })),
            highImpactAlerts: cryptoHighImpactAlerts.slice(0, 8).map((a) => ({
              sentiment: a.sentiment,
              topicLabel: a.topicLabel,
              title: a.title.slice(0, 140),
              impactSummary: a.impactSummary.slice(0, 220),
              exposedPositions: a.exposedPositions,
              exposedCatalog: a.exposedCatalog,
              isUnconfirmed: a.isUnconfirmed,
            })),
            selectedCryptoAnalysis: selectedCryptoTech
              ? {
                  symbol: selectedCryptoTech.symbolKey,
                  barsCount: selectedCryptoTech.barsCount,
                  trendRegime: selectedCryptoTech.trendRegime,
                  technicalScore: selectedCryptoTech.technicalScore,
                  rsi14: selectedCryptoTech.rsi14,
                  rsiState: selectedCryptoTech.rsiState,
                  macdState: selectedCryptoTech.macdState,
                  distSma50Pct: selectedCryptoTech.distSma50Pct,
                  distSma200Pct: selectedCryptoTech.distSma200Pct,
                  volatilityAnn365Pct: selectedCryptoTech.volatilityAnn365Pct,
                  drawdownFromHighPct: selectedCryptoTech.drawdownFromHighPct,
                  factors: selectedCryptoTech.factors.slice(0, 6),
                }
              : null,
          };
        })()
      : null,
  };
}

export async function askAssistantApi(params: {
  messages: AssistantChatMessage[];
  contextSnapshot: AssistantWorkspaceSnapshot;
}): Promise<{ reply: string; answeredAtIso: string }> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Sessione non autenticata. Accedi di nuovo per usare l’assistente.');
  }
  const token = await user.getIdToken();

  const res = await fetch('/api/assistant/ask', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(params),
  });

  const payload = await res.json().catch(() => null);
  if (!res.ok) {
    const errMsg =
      payload && typeof payload.error === 'string'
        ? payload.error
        : `Errore assistente (${res.status}).`;
    throw new Error(errMsg);
  }

  return payload as { reply: string; answeredAtIso: string };
}
