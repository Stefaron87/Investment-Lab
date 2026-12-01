import {
  formatDateIt,
  formatNumber,
  getTodayIsoDate,
  normalizeSymbolKey,
} from './portfolioEngine';
import {
  CatalogProduct,
  DetectedAlertDraft,
  ExposureBucket,
  MacroContext,
  MarketEventItem,
  MarketFundamental,
  MarketNewsItem,
  PortfolioExposureSummary,
  PortfolioNewsLink,
  PortfolioSettings,
  PortfolioSummary,
  TechnicalAnalysisSummary,
} from '../types/portfolio';

function baseTicker(sym: string): string {
  const clean = normalizeSymbolKey(sym);
  const dotIdx = clean.indexOf('.');
  return dotIdx > 0 ? clean.slice(0, dotIdx) : clean;
}

function normalizeSectorName(raw: string): string {
  return (raw || '').trim().toLowerCase();
}

function sectorsRoughlyMatch(a: string, b: string): boolean {
  const na = normalizeSectorName(a);
  const nb = normalizeSectorName(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  if (na.includes(nb) || nb.includes(na)) return true;

  const aliases: Array<[string[], string]> = [
    [['tech', 'tecnologia', 'semiconduttori', 'software', 'ai'], 'tech'],
    [['finanz', 'banche', 'assicuraz', 'financial'], 'finanza'],
    [['energ', 'petrol', 'gas', 'oil'], 'energia'],
    [['salut', 'farma', 'health'], 'salute'],
    [['materie', 'oro', 'metalli', 'commodit', 'basic materials'], 'materie'],
    [['industr', 'difesa', 'aerospaz'], 'industria'],
    [['obbligaz', 'titoli di stato', 'btp', 'bond', 'reddito fisso'], 'obbligazioni'],
  ];

  for (const [tokens, group] of aliases) {
    const hasA = tokens.some((t) => na.includes(t)) || na === group;
    const hasB = tokens.some((t) => nb.includes(t)) || nb === group;
    if (hasA && hasB) return true;
  }
  return false;
}

export function computePortfolioExposures(
  summary: PortfolioSummary,
  catalog: CatalogProduct[],
  fundamentals: MarketFundamental[],
  maxSectorPct: number
): PortfolioExposureSummary {
  const catalogByTicker = new Map<string, CatalogProduct>();
  for (const c of catalog) {
    catalogByTicker.set(normalizeSymbolKey(c.ticker), c);
  }
  const fundByTicker = new Map<string, MarketFundamental>();
  for (const f of fundamentals) {
    fundByTicker.set(normalizeSymbolKey(f.symbolKey), f);
  }

  const currencyMap = new Map<string, number>();
  const sectorMap = new Map<string, number>();
  const totalPort = summary.totalPortfolioValueEur > 0 ? summary.totalPortfolioValueEur : 1;

  let nonEurInvestedEur = 0;
  let usdEur = 0;

  for (const pos of summary.openPositions) {
    currencyMap.set(pos.currency, (currencyMap.get(pos.currency) || 0) + pos.marketValueEur);
    if (pos.currency !== 'EUR') {
      nonEurInvestedEur += pos.marketValueEur;
    }
    if (pos.currency === 'USD') {
      usdEur += pos.marketValueEur;
    }

    const cat = catalogByTicker.get(pos.symbolKey);
    const fund = fundByTicker.get(pos.symbolKey);

    if (fund && fund.sectorWeights.length > 0) {
      let coveredPct = 0;
      for (const sw of fund.sectorWeights) {
        if (sw.weightPct > 0) {
          const val = pos.marketValueEur * (sw.weightPct / 100);
          sectorMap.set(sw.sector, (sectorMap.get(sw.sector) || 0) + val);
          coveredPct += sw.weightPct;
        }
      }
      if (coveredPct < 98) {
        const restVal = pos.marketValueEur * ((100 - coveredPct) / 100);
        const fallbackSec = cat?.sector || 'Altro / Diversificato';
        sectorMap.set(fallbackSec, (sectorMap.get(fallbackSec) || 0) + restVal);
      }
    } else {
      const sec =
        fund?.sector ||
        cat?.sector ||
        (pos.assetType === 'OBBLIGAZIONE'
          ? 'Obbligazioni'
          : pos.assetType === 'ETC'
            ? 'Materie Prime'
            : 'Non classificato');
      sectorMap.set(sec, (sectorMap.get(sec) || 0) + pos.marketValueEur);
    }
  }

  const currencyExposures: ExposureBucket[] = Array.from(currencyMap.entries())
    .map(([label, valueEur]) => ({
      label,
      valueEur,
      weightPct: (valueEur / totalPort) * 100,
    }))
    .sort((a, b) => b.valueEur - a.valueEur);

  const sectorExposures: ExposureBucket[] = Array.from(sectorMap.entries())
    .map(([label, valueEur]) => {
      const weightPct = (valueEur / totalPort) * 100;
      const isBroad =
        normalizeSectorName(label).includes('ampio') ||
        normalizeSectorName(label).includes('diversif');
      return {
        label,
        valueEur,
        weightPct,
        exceedsLimit: !isBroad && weightPct > maxSectorPct,
      };
    })
    .sort((a, b) => b.valueEur - a.valueEur);

  return {
    currencyExposures,
    sectorExposures,
    nonEurInvestedPct: (nonEurInvestedEur / totalPort) * 100,
    usdExposurePct: (usdEur / totalPort) * 100,
  };
}

export function computeNewsPortfolioLinks(
  news: MarketNewsItem[],
  summary: PortfolioSummary,
  catalog: CatalogProduct[],
  fundamentals: MarketFundamental[]
): Record<string, PortfolioNewsLink> {
  const catalogByTicker = new Map<string, CatalogProduct>();
  for (const c of catalog) {
    catalogByTicker.set(normalizeSymbolKey(c.ticker), c);
  }
  const fundByTicker = new Map<string, MarketFundamental>();
  for (const f of fundamentals) {
    fundByTicker.set(normalizeSymbolKey(f.symbolKey), f);
  }

  // Tracked assets = Open positions first + Active watchlist items
  const trackedItems: Array<{
    ticker: string;
    name: string;
    weightPct: number;
    inPortfolio: boolean;
    assetType: string;
    currency: string;
    sector: string;
    geography: string;
    fundamental?: MarketFundamental;
  }> = [];

  const seenTickers = new Set<string>();
  for (const pos of summary.openPositions) {
    seenTickers.add(pos.symbolKey);
    const cat = catalogByTicker.get(pos.symbolKey);
    const fund = fundByTicker.get(pos.symbolKey);
    trackedItems.push({
      ticker: pos.ticker,
      name: pos.productName,
      weightPct: pos.weightPct,
      inPortfolio: true,
      assetType: pos.assetType,
      currency: pos.currency,
      sector: fund?.sector || cat?.sector || '',
      geography: fund?.country || cat?.geography || '',
      fundamental: fund,
    });
  }

  for (const cat of catalog) {
    const sym = normalizeSymbolKey(cat.ticker);
    if (!seenTickers.has(sym) && cat.inWatchlist && cat.active && cat.assetType !== 'INDICE') {
      seenTickers.add(sym);
      const fund = fundByTicker.get(sym);
      trackedItems.push({
        ticker: cat.ticker,
        name: cat.name,
        weightPct: 0,
        inPortfolio: false,
        assetType: cat.assetType,
        currency: cat.currency,
        sector: fund?.sector || cat.sector || '',
        geography: fund?.country || cat.geography || '',
        fundamental: fund,
      });
    }
  }

  const result: Record<string, PortfolioNewsLink> = {};

  for (const item of news) {
    const newsTickers = item.relatedTickers.map(normalizeSymbolKey);
    const newsBaseTickers = new Set(newsTickers.map(baseTicker));
    const haystack = `${item.title} ${item.summary} ${item.interpretation}`.toLowerCase();

    const matchedPositions: PortfolioNewsLink['matchedPositions'] = [];
    let score = 0;

    for (const asset of trackedItems) {
      const sym = normalizeSymbolKey(asset.ticker);
      const base = baseTicker(sym);
      let reason = '';
      let assetScore = 0;

      // 1. Direct ticker mention
      if (newsTickers.includes(sym) || newsBaseTickers.has(base)) {
        reason = asset.inPortfolio
          ? `Titolo in portafoglio (${formatNumber(asset.weightPct, 1)}%)`
          : 'Titolo in watchlist';
        assetScore = asset.inPortfolio ? 50 : 30;
      }

      // 2. ETF / Fund topHoldings look-through match
      if (!reason && asset.fundamental && asset.fundamental.topHoldings.length > 0) {
        const hitHolding = asset.fundamental.topHoldings.find((h) => {
          const hs = normalizeSymbolKey(h.symbol || '');
          const hBase = hs ? baseTicker(hs) : '';
          return (
            (hs && (newsTickers.includes(hs) || newsBaseTickers.has(hBase))) ||
            (h.name.length >= 5 && haystack.includes(h.name.toLowerCase()))
          );
        });
        if (hitHolding) {
          reason = `Presente tra i primi titoli dell’ETF (${hitHolding.name}, ${formatNumber(hitHolding.weightPct, 1)}%)`;
          assetScore = asset.inPortfolio ? 35 : 20;
        }
      }

      // 3. Sector exposure match
      if (!reason) {
        const matchedSector = item.relatedSectors.find(
          (ns) =>
            sectorsRoughlyMatch(ns, asset.sector) ||
            Boolean(
              asset.fundamental?.sectorWeights.some(
                (sw) => sw.weightPct >= 10 && sectorsRoughlyMatch(ns, sw.sector)
              )
            )
        );
        if (matchedSector) {
          reason = `Esposizione al settore ${matchedSector}`;
          assetScore = asset.inPortfolio ? 25 : 15;
        }
      }

      // 4. Macro / Central Bank / Bond / FX / Commodity thematic match
      if (!reason) {
        if (
          (item.category === 'BANCHE_CENTRALI' || haystack.includes('tassi') || haystack.includes('bce') || haystack.includes('fed')) &&
          (asset.assetType === 'OBBLIGAZIONE' || asset.currency === 'USD')
        ) {
          reason =
            asset.assetType === 'OBBLIGAZIONE'
              ? 'Sensibile a tassi e rendimenti obbligazionari'
              : 'Sensibile al cambio EUR/USD e ai tassi USA';
          assetScore = asset.inPortfolio ? 20 : 10;
        } else if (item.category === 'MATERIE_PRIME' && asset.assetType === 'ETC') {
          reason = 'Esposizione diretta a materie prime';
          assetScore = asset.inPortfolio ? 25 : 12;
        }
      }

      if (reason) {
        matchedPositions.push({
          ticker: asset.ticker,
          name: asset.name,
          weightPct: asset.weightPct,
          inPortfolio: asset.inPortfolio,
          reason,
        });
        score = Math.max(score, assetScore + (item.impactLevel === 'ALTO' ? 20 : 0));
      }
    }

    if (matchedPositions.length > 0) {
      matchedPositions.sort((a, b) => Number(b.inPortfolio) - Number(a.inPortfolio) || b.weightPct - a.weightPct);
      const top = matchedPositions[0];
      const direction: PortfolioNewsLink['direction'] =
        item.sentiment === 'POSITIVO'
          ? 'FAVOREVOLE'
          : item.sentiment === 'NEGATIVO'
            ? 'ATTENZIONE'
            : 'NEUTRALE';

      result[item.id] = {
        newsId: item.id,
        matchedPositions: matchedPositions.slice(0, 5),
        direction,
        relevanceScore: Math.min(100, score),
        summaryReason: `${top.ticker}: ${top.reason}`,
      };
    }
  }

  return result;
}

export function evaluatePortfolioAlerts(params: {
  settings: PortfolioSettings;
  summary: PortfolioSummary;
  exposures: PortfolioExposureSummary;
  technicalBySymbol: Record<string, TechnicalAnalysisSummary>;
  news: MarketNewsItem[];
  newsLinksById: Record<string, PortfolioNewsLink>;
  events: MarketEventItem[];
  fundamentals: MarketFundamental[];
  macroContext: MacroContext | null;
}): DetectedAlertDraft[] {
  const {
    settings,
    summary,
    exposures,
    technicalBySymbol,
    news,
    newsLinksById,
    events,
    fundamentals,
    macroContext,
  } = params;

  const today = getTodayIsoDate();
  const alerts: DetectedAlertDraft[] = [];

  const sanitizeKey = (raw: string) =>
    raw.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 96);

  // 1. Stop Loss & Near-Stop-Loss alerts
  for (const pos of summary.openPositions) {
    if (pos.unrealizedPnlPct <= -settings.defaultStopLossPct) {
      alerts.push({
        alertKey: sanitizeKey(`stoploss_hit_${pos.symbolKey}`),
        category: 'STOP_LOSS',
        severity: 'CRITICO',
        title: `Stop Loss superato su ${pos.ticker}`,
        detail: `${pos.productName} registra una perdita non realizzata del ${formatNumber(pos.unrealizedPnlPct, 2)}% (soglia di controllo: -${settings.defaultStopLossPct}%). Valuta revisione o riduzione della posizione.`,
        relatedTicker: pos.ticker,
        sourceDate: pos.priceDate || today,
      });
    } else if (pos.unrealizedPnlPct <= -(settings.defaultStopLossPct - 2)) {
      alerts.push({
        alertKey: sanitizeKey(`stoploss_near_${pos.symbolKey}`),
        category: 'STOP_LOSS',
        severity: 'ATTENZIONE',
        title: `Posizione vicina allo Stop Loss: ${pos.ticker}`,
        detail: `${pos.productName} è a ${formatNumber(pos.unrealizedPnlPct, 2)}% rispetto al prezzo medio di carico (stop loss configurato: -${settings.defaultStopLossPct}%).`,
        relatedTicker: pos.ticker,
        sourceDate: pos.priceDate || today,
      });
    }
  }

  // 2. Portfolio Risk Rules
  if (summary.cashEur < 0) {
    alerts.push({
      alertKey: 'risk_negative_cash',
      category: 'REGOLA_RISCHIO',
      severity: 'CRITICO',
      title: 'Liquidità virtuale negativa',
      detail: `Le operazioni registrate superano il capitale disponibile (${formatNumber(summary.cashEur, 2)} €). Verifica gli importi inseriti o il capitale iniziale.`,
      relatedTicker: '',
      sourceDate: today,
    });
  } else if (summary.openPositions.length > 0 && summary.cashPct < settings.minCashPct) {
    alerts.push({
      alertKey: 'risk_min_cash',
      category: 'REGOLA_RISCHIO',
      severity: 'ATTENZIONE',
      title: `Liquidità sotto il minimo (${formatNumber(summary.cashPct, 1)}% vs ${settings.minCashPct}%)`,
      detail: `La quota liquida è inferiore alla soglia prudenziale impostata del ${settings.minCashPct}%.`,
      relatedTicker: '',
      sourceDate: today,
    });
  }

  if (summary.openPositions.length > 0 && summary.openPositions.length < settings.minPositions) {
    alerts.push({
      alertKey: 'risk_min_positions',
      category: 'REGOLA_RISCHIO',
      severity: 'INFO',
      title: `Diversificazione incompleta (${summary.openPositions.length}/${settings.minPositions} posizioni)`,
      detail: `Il portafoglio contiene meno delle ${settings.minPositions} posizioni minime configurate nelle regole di rischio.`,
      relatedTicker: '',
      sourceDate: today,
    });
  }

  for (const pos of summary.openPositions) {
    const limit =
      pos.assetType === 'AZIONE' ? settings.maxSingleStockPct : settings.maxBroadEtfPct;
    if (pos.weightPct > limit) {
      alerts.push({
        alertKey: sanitizeKey(`risk_weight_${pos.symbolKey}`),
        category: 'REGOLA_RISCHIO',
        severity: 'ATTENZIONE',
        title: `Concentrazione eccessiva su ${pos.ticker} (${formatNumber(pos.weightPct, 1)}%)`,
        detail: `${pos.productName} supera il peso massimo consentito del ${limit}% per la sua categoria.`,
        relatedTicker: pos.ticker,
        sourceDate: today,
      });
    }
  }

  for (const sec of exposures.sectorExposures) {
    if (sec.exceedsLimit) {
      alerts.push({
        alertKey: sanitizeKey(`risk_sector_${sec.label.toLowerCase()}`),
        category: 'REGOLA_RISCHIO',
        severity: 'ATTENZIONE',
        title: `Esposizione settoriale elevata: ${sec.label} (${formatNumber(sec.weightPct, 1)}%)`,
        detail: `Inclusa la scomposizione degli ETF, l’esposizione al settore ${sec.label} supera il limite impostato del ${settings.maxSectorPct}%.`,
        relatedTicker: '',
        sourceDate: today,
      });
    }
  }

  // 3. High-Impact News Linked to Portfolio / Watchlist
  for (const item of news) {
    const link = newsLinksById[item.id];
    if (!link) continue;
    const touchesHeld = link.matchedPositions.some((m) => m.inPortfolio);
    if (item.impactLevel === 'ALTO' && (touchesHeld || item.sentiment === 'NEGATIVO')) {
      const primary = link.matchedPositions[0];
      alerts.push({
        alertKey: sanitizeKey(`news_${item.id}`),
        category: 'NOTIZIA_IMPATTO',
        severity: touchesHeld && item.sentiment === 'NEGATIVO' ? 'CRITICO' : 'ATTENZIONE',
        title: `Notizia ad alto impatto: ${item.title.slice(0, 120)}`,
        detail: `${link.summaryReason}. ${item.interpretation || item.summary}`.slice(0, 560),
        relatedTicker: primary?.ticker || '',
        sourceDate: item.publishedDate,
      });
    }
  }

  // 4. Imminent Events (Earnings <= 5 days for held positions, High Macro events <= 2 days)
  const heldSet = new Set(summary.openPositions.map((p) => p.symbolKey));
  const todayMs = Date.parse(`${today}T00:00:00Z`);

  for (const ev of events) {
    const evMs = Date.parse(`${ev.eventDate}T00:00:00Z`);
    if (!Number.isFinite(evMs)) continue;
    const days = Math.round((evMs - todayMs) / (24 * 60 * 60 * 1000));
    if (days < 0) continue;

    if (ev.ticker && heldSet.has(normalizeSymbolKey(ev.ticker)) && days <= 5) {
      alerts.push({
        alertKey: sanitizeKey(`event_${ev.ticker}_${ev.eventDate}`),
        category: 'EVENTO_IMMINENTE',
        severity: 'ATTENZIONE',
        title: `Evento imminente su ${ev.ticker} (${formatDateIt(ev.eventDate)})`,
        detail: `${ev.title}. ${ev.description}`.slice(0, 560),
        relatedTicker: ev.ticker,
        sourceDate: ev.eventDate,
      });
    } else if (ev.importance === 'ALTO' && days <= 2) {
      alerts.push({
        alertKey: sanitizeKey(`macro_event_${ev.id}`),
        category: 'EVENTO_IMMINENTE',
        severity: 'INFO',
        title: `Appuntamento macro entro 48h: ${ev.title.slice(0, 110)}`,
        detail: `${formatDateIt(ev.eventDate)} (${ev.region}) — ${ev.description || 'Possibile aumento di volatilità su tassi e listini.'}`.slice(0, 560),
        relatedTicker: '',
        sourceDate: ev.eventDate,
      });
    }
  }

  // Also check nextEarningsDate from fundamentals if within 5 days for held positions
  for (const f of fundamentals) {
    if (!f.nextEarningsDate || !/^\d{4}-\d{2}-\d{2}$/.test(f.nextEarningsDate)) continue;
    const sym = normalizeSymbolKey(f.symbolKey);
    if (!heldSet.has(sym)) continue;
    const evMs = Date.parse(`${f.nextEarningsDate}T00:00:00Z`);
    const days = Math.round((evMs - todayMs) / (24 * 60 * 60 * 1000));
    if (days >= 0 && days <= 5) {
      alerts.push({
        alertKey: sanitizeKey(`earnings_${sym}_${f.nextEarningsDate}`),
        category: 'EVENTO_IMMINENTE',
        severity: 'ATTENZIONE',
        title: `Trimestrale ${sym} tra ${days} giorni (${formatDateIt(f.nextEarningsDate)})`,
        detail: `Titolo presente in portafoglio con pubblicazione risultati prevista il ${formatDateIt(f.nextEarningsDate)}.`,
        relatedTicker: sym,
        sourceDate: f.nextEarningsDate,
      });
    }
  }

  // 5. Technical / Currency / Geopolitical warnings
  if (summary.openPositions.length > 0 && exposures.usdExposurePct > 55) {
    alerts.push({
      alertKey: 'fx_usd_concentration',
      category: 'TECNICO_VALUTA',
      severity: 'INFO',
      title: `Esposizione al dollaro USA elevata (${formatNumber(exposures.usdExposurePct, 1)}%)`,
      detail: `Oltre metà del portafoglio è esposta a strumenti quotati in USD: oscillazioni EUR/USD possono influenzare il rendimento in euro.`,
      relatedTicker: '',
      sourceDate: today,
    });
  }

  for (const pos of summary.openPositions) {
    const tech = technicalBySymbol[pos.symbolKey];
    if (
      tech &&
      tech.distSma200Pct !== null &&
      tech.distSma200Pct < -3 &&
      tech.macdState === 'RIBASSISTA'
    ) {
      alerts.push({
        alertKey: sanitizeKey(`tech_bearish_${pos.symbolKey}`),
        category: 'TECNICO_VALUTA',
        severity: 'ATTENZIONE',
        title: `Debolezza tecnica su ${pos.ticker} (sotto SMA 200)`,
        detail: `${pos.productName} scambia a ${formatNumber(tech.distSma200Pct, 1)}% rispetto alla media a 200 giorni con MACD ribassista.`,
        relatedTicker: pos.ticker,
        sourceDate: tech.latestDate || today,
      });
    }
  }

  if (macroContext?.geopoliticalRisk === 'ELEVATO') {
    alerts.push({
      alertKey: 'macro_geopolitics_high',
      category: 'TECNICO_VALUTA',
      severity: 'ATTENZIONE',
      title: 'Rischio geopolitico classificato Elevato',
      detail: macroContext.geopoliticalSummary || 'Tensioni geopolitiche con potenziale impatto su energia, dazi e volatilità.',
      relatedTicker: '',
      sourceDate: macroContext.fetchedAtIso.slice(0, 10) || today,
    });
  }

  // Deduplicate by alertKey
  const deduped = new Map<string, DetectedAlertDraft>();
  for (const a of alerts) {
    if (!deduped.has(a.alertKey)) {
      deduped.set(a.alertKey, a);
    }
  }
  return Array.from(deduped.values());
}
