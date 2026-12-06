import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  Bot,
  CheckCircle2,
  Coins,
  Compass,
  Globe2,
  Info,
  Layers,
  Newspaper,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import {
  formatCryptoQuantity,
  formatCryptoUnitPriceEur,
  getCryptoAssetRiskLevel,
  normalizeCryptoBaseCode,
  normalizeCryptoSymbol,
} from '../lib/cryptoEngine';
import { CryptoHighImpactAlert } from '../lib/cryptoEngine';
import {
  formatDateIt,
  formatDateTimeIt,
  formatEur,
  formatNumber,
  formatPct,
} from '../lib/portfolioEngine';
import {
  CRYPTO_CATEGORY_LABELS,
  CRYPTO_CYCLE_LABELS,
  CRYPTO_NEWS_TOPIC_LABELS,
  CRYPTO_RISK_LEVEL_LABELS,
  CRYPTO_TIER_LABELS,
  CryptoAsset,
  CryptoCategory,
  CryptoMarketPulse,
  CryptoNewsItem,
  CryptoNewsTopic,
  CryptoPortfolioSettings,
  CryptoPortfolioSummary,
  CryptoPrefillTrade,
  CryptoRiskLevel,
  CryptoRiskTier,
  CryptoTechnicalAnalysis,
} from '../types/crypto';
import {
  AlertSeverity,
  GeopoliticalRiskLevel,
  MACRO_REGIME_LABELS,
  MacroContext,
} from '../types/portfolio';

interface CryptoMacroAlertsViewProps {
  settings: CryptoPortfolioSettings;
  summary: CryptoPortfolioSummary;
  catalog: CryptoAsset[];
  pulse: CryptoMarketPulse | null;
  macroContext: MacroContext | null;
  news: CryptoNewsItem[];
  highImpactAlerts: CryptoHighImpactAlert[];
  technicalBySymbol: Record<string, CryptoTechnicalAnalysis>;
  refreshRunning: boolean;
  onRefreshCrypto: () => void;
  onAnalyzeSymbol: (symbol: string) => void;
  onOpenTrade: (prefill?: CryptoPrefillTrade | null) => void;
  onOpenNews: () => void;
  onOpenStrategy: () => void;
  onAskAssistant?: (prompt?: string) => void;
}

type CryptoAlertCategory = 'STOP_TP' | 'NEWS' | 'RULES' | 'CYCLE';
type CryptoAlertFilter = 'ALL' | 'CRITICAL' | 'STOP_TP' | 'NEWS' | 'RULES';

interface ComputedCryptoAlert {
  id: string;
  category: CryptoAlertCategory;
  categoryLabel: string;
  severity: AlertSeverity;
  title: string;
  detail: string;
  timestampLabel: string;
  symbol?: string;
  baseCode?: string;
  actionType?: 'TRADE_SELL' | 'ANALYZE' | 'NEWS' | 'STRATEGY';
  tradePrefill?: CryptoPrefillTrade;
}

function SeverityBadge({ severity }: { severity: AlertSeverity }) {
  if (severity === 'CRITICO') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-700">
        <AlertOctagon className="w-3.5 h-3.5 shrink-0" />
        <span>Critico</span>
      </span>
    );
  }
  if (severity === 'ATTENZIONE') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        <span>Attenzione</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600">
      <Info className="w-3.5 h-3.5 shrink-0" />
      <span>Informativo</span>
    </span>
  );
}

function GeopoliticalIndicator({ risk }: { risk: GeopoliticalRiskLevel }) {
  if (risk === 'ELEVATO') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700">
        <AlertOctagon className="w-3.5 h-3.5 shrink-0" />
        <span>Rischio geopolitico elevato</span>
      </span>
    );
  }
  if (risk === 'MODERATO') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        <span>Rischio geopolitico moderato</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
      <span>Rischio geopolitico contenuto</span>
    </span>
  );
}

export const CryptoMacroAlertsView: React.FC<CryptoMacroAlertsViewProps> = ({
  settings,
  summary,
  catalog,
  pulse,
  macroContext,
  news,
  highImpactAlerts,
  technicalBySymbol,
  refreshRunning,
  onRefreshCrypto,
  onAnalyzeSymbol,
  onOpenTrade,
  onOpenNews,
  onOpenStrategy,
  onAskAssistant,
}) => {
  const [alertFilter, setAlertFilter] = useState<CryptoAlertFilter>('ALL');

  const computedAlerts = useMemo<ComputedCryptoAlert[]>(() => {
    const out: ComputedCryptoAlert[] = [];

    // 1. Stop-Loss & Take-Profit checks on open positions (excluding stablecoins)
    for (const pos of summary.openPositions) {
      if (pos.category === 'STABLECOIN') continue;
      if (pos.unrealizedPnlPct <= -settings.defaultStopLossPct) {
        out.push({
          id: `sl_${pos.symbolKey}`,
          category: 'STOP_TP',
          categoryLabel: 'Stop-Loss Cripto',
          severity: 'CRITICO',
          title: `Stop-Loss superato su ${pos.baseCode} (${formatPct(pos.unrealizedPnlPct)})`,
          detail: `La posizione ${pos.assetName} (${formatCryptoQuantity(pos.quantity)} ${pos.baseCode}, controvalore ${formatEur(pos.marketValueEur)}) è sotto la soglia di stop-loss configurata (-${settings.defaultStopLossPct}%). Prezzo medio ${formatCryptoUnitPriceEur(pos.avgCostEur)} vs attuale ${formatCryptoUnitPriceEur(pos.currentPriceEur)}.`,
          timestampLabel: pos.fetchedAtIso ? formatDateTimeIt(pos.fetchedAtIso) : 'LIVE',
          symbol: pos.symbolKey,
          baseCode: pos.baseCode,
          actionType: 'TRADE_SELL',
          tradePrefill: {
            type: 'SELL',
            symbol: pos.symbolKey,
            baseCode: pos.baseCode,
            assetName: pos.assetName,
            category: pos.category,
            priceEur: pos.currentPriceEur,
            quantity: pos.quantity,
            note: `Allarme Stop-Loss (-${settings.defaultStopLossPct}%) su ${pos.baseCode}.`,
          },
        });
      } else if (pos.unrealizedPnlPct <= -(settings.defaultStopLossPct - 4)) {
        out.push({
          id: `sl_near_${pos.symbolKey}`,
          category: 'STOP_TP',
          categoryLabel: 'Soglia Stop-Loss vicina',
          severity: 'ATTENZIONE',
          title: `${pos.baseCode} vicino allo Stop-Loss (${formatPct(pos.unrealizedPnlPct)})`,
          detail: `Distanza residua inferiore a 4 punti percentuali rispetto allo stop-loss del conto (-${settings.defaultStopLossPct}%). Verifica il trend tecnico prima di decidere.`,
          timestampLabel: pos.fetchedAtIso ? formatDateTimeIt(pos.fetchedAtIso) : 'LIVE',
          symbol: pos.symbolKey,
          baseCode: pos.baseCode,
          actionType: 'ANALYZE',
        });
      } else if (pos.unrealizedPnlPct >= settings.defaultTakeProfitPct) {
        out.push({
          id: `tp_${pos.symbolKey}`,
          category: 'STOP_TP',
          categoryLabel: 'Take-Profit Raggiunto',
          severity: 'ATTENZIONE',
          title: `Target Take-Profit raggiunto su ${pos.baseCode} (${formatPct(pos.unrealizedPnlPct)})`,
          detail: `Plusvalenza latente di ${formatEur(pos.unrealizedPnlEur, true)} superiore al target (+${settings.defaultTakeProfitPct}%). Valuta una presa di profitto parziale in Strategia Crypto.`,
          timestampLabel: pos.fetchedAtIso ? formatDateTimeIt(pos.fetchedAtIso) : 'LIVE',
          symbol: pos.symbolKey,
          baseCode: pos.baseCode,
          actionType: 'TRADE_SELL',
          tradePrefill: {
            type: 'SELL',
            symbol: pos.symbolKey,
            baseCode: pos.baseCode,
            assetName: pos.assetName,
            category: pos.category,
            priceEur: pos.currentPriceEur,
            quantity: Number((pos.quantity * 0.35).toFixed(8)),
            note: `Presa di profitto parziale (35%) su target +${settings.defaultTakeProfitPct}%.`,
          },
        });
      }
    }

    // 2. High-impact news alerts (Hack/Exploit, Depeg, Exchange, Regulation)
    for (const ha of highImpactAlerts) {
      const isSecurityCritical =
        ha.topicLabel === 'HACK_EXPLOIT' ||
        ha.topicLabel === 'STABLECOIN_PEG' ||
        ha.topicLabel === 'EXCHANGE_RISCHI';
      const hasExposedPosition = ha.exposedPositions.length > 0;
      const severity: AlertSeverity =
        (isSecurityCritical && (hasExposedPosition || ha.sentiment === 'NEGATIVO')) ||
        (hasExposedPosition && ha.sentiment === 'NEGATIVO' && !ha.isUnconfirmed)
          ? 'CRITICO'
          : 'ATTENZIONE';

      const topicText =
        CRYPTO_NEWS_TOPIC_LABELS[ha.topicLabel as CryptoNewsTopic] || ha.topicLabel;

      out.push({
        id: `news_${ha.id}`,
        category: 'NEWS',
        categoryLabel: `Notizia · ${topicText}`,
        severity,
        title: ha.title,
        detail: `${ha.impactSummary}${
          ha.exposedPositions.length > 0
            ? ` [Posizioni esposte: ${ha.exposedPositions.join(', ')}]`
            : ha.exposedCatalog.length > 0
              ? ` [Catalogo crypto: ${ha.exposedCatalog.join(', ')}]`
              : ''
        }${ha.isUnconfirmed ? ' · Segnalazione non confermata.' : ''}`,
        timestampLabel: `${ha.sourceName} · ${formatDateIt(ha.publishedDate)}`,
        actionType: 'NEWS',
      });
    }

    // 3. Structural portfolio warnings from crypto engine
    for (const w of summary.warnings) {
      out.push({
        id: `rule_${w.id}`,
        category: 'RULES',
        categoryLabel: 'Regola Conto Cripto',
        severity: w.severity === 'warning' ? 'ATTENZIONE' : 'INFO',
        title: w.title,
        detail: w.detail,
        timestampLabel: 'Controllo struttura conto',
        actionType: 'STRATEGY',
      });
    }

    // 4. Crypto Cycle / Sentiment / Technical macro regime signals
    if (pulse) {
      if (pulse.fearGreedValue <= 20) {
        out.push({
          id: 'cycle_extreme_fear',
          category: 'CYCLE',
          categoryLabel: 'Sentiment & Ciclo 24/7',
          severity: 'ATTENZIONE',
          title: `Paura Estrema sul mercato crypto (Fear & Greed ${pulse.fearGreedValue}/100)`,
          detail: `Storicamente le fasi di paura estrema aumentano la volatilità intraday ma offrono ingressi a sconto per gli asset Core BTC/ETH se la liquidità EUR+Stable (${formatNumber(summary.liquidityPct, 1)}%) resta adeguata.`,
          timestampLabel: formatDateTimeIt(pulse.updatedAtIso),
          actionType: 'STRATEGY',
        });
      } else if (pulse.fearGreedValue >= 78) {
        out.push({
          id: 'cycle_extreme_greed',
          category: 'CYCLE',
          categoryLabel: 'Sentiment & Ciclo 24/7',
          severity: 'ATTENZIONE',
          title: `Euforia Estrema sul mercato crypto (Fear & Greed ${pulse.fearGreedValue}/100)`,
          detail: `Livello di avidità elevato: il motore Strategia riduce le tranche d'acquisto e favorisce prese di profitto parziali sulle altcoin più estese.`,
          timestampLabel: formatDateTimeIt(pulse.updatedAtIso),
          actionType: 'STRATEGY',
        });
      }
      if (pulse.cycleRegime === 'CAPITOLAZIONE') {
        out.push({
          id: 'cycle_bear',
          category: 'CYCLE',
          categoryLabel: 'Regime Ciclo Crypto',
          severity: 'ATTENZIONE',
          title: 'Regime di capitolazione / pressione sul mercato crypto',
          detail: `La combinazione tra momentum BTC e sentiment indica fase di debolezza (${pulse.summary}). Privilegia la riserva di liquidità e i titoli Core.`,
          timestampLabel: formatDateTimeIt(pulse.updatedAtIso),
          actionType: 'STRATEGY',
        });
      } else if (pulse.cycleRegime === 'EUFORIA_RISCHIO') {
        out.push({
          id: 'cycle_euphoria',
          category: 'CYCLE',
          categoryLabel: 'Regime Ciclo Crypto',
          severity: 'ATTENZIONE',
          title: 'Regime di euforia e surriscaldamento crypto',
          detail: `Fase di forte estensione (${pulse.summary}). Valuta prese di profitto graduali sulle altcoin più volatili.`,
          timestampLabel: formatDateTimeIt(pulse.updatedAtIso),
          actionType: 'STRATEGY',
        });
      }
    }

    const btcTech = technicalBySymbol['BTC-EUR'];
    if (btcTech && btcTech.trendRegime === 'RIBASSISTA') {
      out.push({
        id: 'btc_trend_bear',
        category: 'CYCLE',
        categoryLabel: 'Benchmark BTC-EUR',
        severity: 'ATTENZIONE',
        title: `Bitcoin sotto trend rialzista (${btcTech.trendRegime}, score ${btcTech.technicalScore ?? 'N/D'}/100)`,
        detail: `BTC-EUR guida la correlazione del mercato altcoin. Verifica la quota Core e gli stop-loss sulle posizioni più volatili.`,
        timestampLabel: 'Serie 24/7 EUR',
        symbol: 'BTC-EUR',
        baseCode: 'BTC',
        actionType: 'ANALYZE',
      });
    }

    const sevRank: Record<AlertSeverity, number> = {
      CRITICO: 0,
      ATTENZIONE: 1,
      INFO: 2,
    };
    return out.sort((a, b) => sevRank[a.severity] - sevRank[b.severity]);
  }, [summary, settings, highImpactAlerts, pulse, technicalBySymbol]);

  const counts = useMemo(() => {
    let critical = 0;
    let attention = 0;
    let stopTp = 0;
    let newsCount = 0;
    let rulesCount = 0;
    for (const item of computedAlerts) {
      if (item.severity === 'CRITICO') critical += 1;
      if (item.severity === 'ATTENZIONE') attention += 1;
      if (item.category === 'STOP_TP') stopTp += 1;
      if (item.category === 'NEWS') newsCount += 1;
      if (item.category === 'RULES') rulesCount += 1;
    }
    return {
      total: computedAlerts.length,
      critical,
      attention,
      stopTp,
      newsCount,
      rulesCount,
    };
  }, [computedAlerts]);

  const filteredAlerts = useMemo(() => {
    return computedAlerts.filter((a) => {
      if (alertFilter === 'CRITICAL') return a.severity === 'CRITICO';
      if (alertFilter === 'STOP_TP') return a.category === 'STOP_TP';
      if (alertFilter === 'NEWS') return a.category === 'NEWS';
      if (alertFilter === 'RULES') return a.category === 'RULES' || a.category === 'CYCLE';
      return true;
    });
  }, [computedAlerts, alertFilter]);

  const exposures = useMemo(() => {
    const totalVal = Math.max(summary.totalPortfolioValueEur, 1);
    const byCatMap = new Map<string, { label: string; valueEur: number }>();
    const byRiskMap = new Map<CryptoRiskLevel, { label: string; valueEur: number }>();
    const byTierMap = new Map<CryptoRiskTier, { label: string; valueEur: number }>();

    const assetBySym = new Map<string, CryptoAsset>();
    for (const a of catalog) {
      assetBySym.set(normalizeCryptoSymbol(a.symbol), a);
    }

    if (summary.cashEur > 0) {
      byCatMap.set('CASH_EUR', { label: 'Liquidità EUR', valueEur: summary.cashEur });
    }

    for (const pos of summary.openPositions) {
      const catKey = pos.category as CryptoCategory;
      const catLabel = CRYPTO_CATEGORY_LABELS[catKey] || pos.category;
      const curCat = byCatMap.get(catKey) || { label: catLabel, valueEur: 0 };
      curCat.valueEur += pos.marketValueEur;
      byCatMap.set(catKey, curCat);

      const asset = assetBySym.get(normalizeCryptoSymbol(pos.symbolKey));
      const riskLevel = asset
        ? getCryptoAssetRiskLevel(asset)
        : pos.category === 'STABLECOIN'
          ? 'BASSO'
          : pos.riskTier === 'CORE'
            ? 'MEDIO'
            : pos.riskTier === 'HIGH_BETA'
              ? 'MOLTO_ALTO'
              : 'ALTO';
      const curRisk = byRiskMap.get(riskLevel) || {
        label: CRYPTO_RISK_LEVEL_LABELS[riskLevel],
        valueEur: 0,
      };
      curRisk.valueEur += pos.marketValueEur;
      byRiskMap.set(riskLevel, curRisk);

      const curTier = byTierMap.get(pos.riskTier) || {
        label: CRYPTO_TIER_LABELS[pos.riskTier],
        valueEur: 0,
      };
      curTier.valueEur += pos.marketValueEur;
      byTierMap.set(pos.riskTier, curTier);
    }

    const categories = Array.from(byCatMap.entries())
      .map(([key, v]) => ({
        key,
        label: v.label,
        valueEur: v.valueEur,
        weightPct: (v.valueEur / totalVal) * 100,
      }))
      .sort((a, b) => b.weightPct - a.weightPct);

    const riskLevels = Array.from(byRiskMap.entries())
      .map(([key, v]) => ({
        key,
        label: v.label,
        valueEur: v.valueEur,
        weightPct: (v.valueEur / totalVal) * 100,
      }))
      .sort((a, b) => b.weightPct - a.weightPct);

    const tiers = Array.from(byTierMap.entries())
      .map(([key, v]) => ({
        key,
        label: v.label,
        valueEur: v.valueEur,
        weightPct: (v.valueEur / totalVal) * 100,
      }))
      .sort((a, b) => b.weightPct - a.weightPct);

    return { categories, riskLevels, tiers };
  }, [summary, catalog]);

  const heldBaseCodes = useMemo(
    () => new Set(summary.openPositions.map((p) => normalizeCryptoBaseCode(p.baseCode))),
    [summary.openPositions]
  );

  const portfolioLinkedNews = useMemo(() => {
    return news
      .filter((item) => {
        const assets = (item.relatedAssets || []).map(normalizeCryptoBaseCode);
        return assets.some((c) => heldBaseCodes.has(c)) || item.impactLevel === 'ALTO';
      })
      .slice(0, 6);
  }, [news, heldBaseCodes]);

  return (
    <div className="space-y-6">
      {/* Sezione 1: Centro Allarmi Cripto */}
      <section
        aria-label="Centro allarmi portafoglio crypto"
        className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
              <h2 className="text-sm font-semibold text-slate-900">
                Crypto · Allarmi di portafoglio, stop-loss e sicurezza on-chain/exchange
              </h2>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Monitoraggio continuo alla riapertura su soglie Stop-Loss (-{settings.defaultStopLossPct}
              %), Take-Profit (+{settings.defaultTakeProfitPct}%), notizie ad alto impatto
              (hack/depeg/regolatori) e regole strutturali del conto cripto separato.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3 shrink-0 text-right">
            <div className="border border-slate-200 rounded-lg px-3 py-2">
              <p className="text-[11px] text-slate-500">Critici</p>
              <p
                className={`text-base font-semibold font-mono tabular-nums ${
                  counts.critical > 0 ? 'text-red-700' : 'text-slate-900'
                }`}
              >
                {counts.critical}
              </p>
            </div>
            <div className="border border-slate-200 rounded-lg px-3 py-2">
              <p className="text-[11px] text-slate-500">Attenzione</p>
              <p
                className={`text-base font-semibold font-mono tabular-nums ${
                  counts.attention > 0 ? 'text-amber-700' : 'text-slate-900'
                }`}
              >
                {counts.attention}
              </p>
            </div>
            <div className="border border-slate-200 rounded-lg px-3 py-2">
              <p className="text-[11px] text-slate-500">Totale</p>
              <p className="text-base font-semibold font-mono tabular-nums text-slate-800">
                {counts.total}
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'ALL', label: `Tutti (${counts.total})` },
                { id: 'CRITICAL', label: `Critici (${counts.critical})` },
                { id: 'STOP_TP', label: `Stop / TP (${counts.stopTp})` },
                { id: 'NEWS', label: `Notizie (${counts.newsCount})` },
                { id: 'RULES', label: `Regole & Ciclo` },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setAlertFilter(f.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  alertFilter === f.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {onAskAssistant && (
            <button
              type="button"
              onClick={() =>
                onAskAssistant(
                  'Valuta gli allarmi attivi sul portafoglio Crypto, il Fear & Greed attuale, le correlazioni macro e dimmi se occorre ridurre rischio o alzare la liquidità.'
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-teal-800 bg-teal-50/70 border border-teal-200 rounded-lg hover:bg-teal-50 transition-colors"
            >
              <Bot className="w-3.5 h-3.5" />
              <span>Analizza allarmi con Assistente</span>
            </button>
          )}
        </div>

        {filteredAlerts.length === 0 ? (
          <div className="border border-dashed border-slate-200 rounded-lg p-6 text-center space-y-1.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-700 mx-auto" />
            <p className="text-xs font-medium text-slate-800">
              Nessun allarme crypto attivo per questo filtro
            </p>
            <p className="text-xs text-slate-500">
              Tutte le soglie Stop-Loss, Take-Profit, regole strutturali e notizie ad alto impatto
              sono sotto controllo.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredAlerts.map((alert) => (
              <div
                key={alert.id}
                className="py-3.5 first:pt-0 last:pb-0 flex flex-col lg:flex-row lg:items-start justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <SeverityBadge severity={alert.severity} />
                    <span className="text-[11px] font-medium text-slate-500">
                      {alert.categoryLabel}
                    </span>
                    <span className="text-[11px] font-mono text-slate-400">
                      · {alert.timestampLabel}
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-slate-900">{alert.title}</p>
                  <p className="text-xs text-slate-600 leading-relaxed">{alert.detail}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {alert.symbol && (
                    <button
                      type="button"
                      onClick={() => onAnalyzeSymbol(alert.symbol!)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                    >
                      Analizza {alert.baseCode}
                    </button>
                  )}
                  {alert.actionType === 'TRADE_SELL' && alert.tradePrefill && (
                    <button
                      type="button"
                      onClick={() => onOpenTrade(alert.tradePrefill)}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors"
                    >
                      Prepara vendita
                    </button>
                  )}
                  {alert.actionType === 'NEWS' && (
                    <button
                      type="button"
                      onClick={onOpenNews}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-lg transition-colors"
                    >
                      <Newspaper className="w-3.5 h-3.5" />
                      <span>Vedi in Notizie Crypto</span>
                    </button>
                  )}
                  {alert.actionType === 'STRATEGY' && (
                    <button
                      type="button"
                      onClick={onOpenStrategy}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-lg transition-colors"
                    >
                      <Compass className="w-3.5 h-3.5" />
                      <span>Apri Strategia Crypto</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Sezione 2: Quadro Ciclo Crypto 24/7 + Contesto Macro Globale */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-amber-600 shrink-0" />
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Ciclo Crypto 24/7, Sentiment &amp; Metriche On-Chain
                </h3>
                <p className="text-xs text-slate-500">
                  Fear &amp; Greed, Dominance BTC/ETH, Correlazione con azionario USA e rete Bitcoin
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onRefreshCrypto}
              disabled={refreshRunning}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 self-start sm:self-auto"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshRunning ? 'animate-spin' : ''}`} />
              <span>{refreshRunning ? 'Aggiorno...' : 'Sincronizza ciclo'}</span>
            </button>
          </div>

          {pulse ? (
            <div className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono tabular-nums">
                <div className="p-3 border border-slate-200 rounded-lg">
                  <p className="font-sans text-[11px] text-slate-500">Fear &amp; Greed</p>
                  <p
                    className={`text-base font-semibold mt-0.5 ${
                      pulse.fearGreedValue <= 30
                        ? 'text-amber-700'
                        : pulse.fearGreedValue >= 75
                          ? 'text-red-700'
                          : 'text-emerald-700'
                    }`}
                  >
                    {pulse.fearGreedValue}/100
                  </p>
                  <p className="font-sans text-[11px] text-slate-600">{pulse.fearGreedLabel}</p>
                </div>
                <div className="p-3 border border-slate-200 rounded-lg">
                  <p className="font-sans text-[11px] text-slate-500">Dominance BTC / ETH</p>
                  <p className="text-base font-semibold text-slate-900 mt-0.5">
                    {pulse.btcDominancePct > 0
                      ? `${pulse.btcDominancePct.toFixed(1)}% / ${pulse.ethDominancePct.toFixed(1)}%`
                      : 'N/D'}
                  </p>
                </div>
                <div className="p-3 border border-slate-200 rounded-lg">
                  <p className="font-sans text-[11px] text-slate-500">Market Cap 24h</p>
                  <p
                    className={`text-base font-semibold mt-0.5 ${
                      pulse.marketCapChange24hPct >= 0 ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {pulse.totalMarketCapEur > 0
                      ? `${(pulse.totalMarketCapEur / 1e12).toFixed(2)} T€`
                      : formatPct(pulse.marketCapChange24hPct)}
                  </p>
                  <p className="font-mono text-[11px] text-slate-500">
                    {formatPct(pulse.marketCapChange24hPct)}
                  </p>
                </div>
                <div className="p-3 border border-slate-200 rounded-lg">
                  <p className="font-sans text-[11px] text-slate-500">Regime Ciclo</p>
                  <p className="font-sans text-sm font-semibold text-slate-900 mt-0.5">
                    {CRYPTO_CYCLE_LABELS[pulse.cycleRegime]}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-mono tabular-nums">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-0.5">
                  <p className="font-sans text-[11px] text-slate-500">
                    Correlazione BTC 30gg con Azionario
                  </p>
                  <p className="font-semibold text-slate-900">
                    Nasdaq:{' '}
                    {pulse.corrNasdaq30d !== null && pulse.corrNasdaq30d !== undefined
                      ? pulse.corrNasdaq30d.toFixed(2)
                      : 'N/D'}{' '}
                    · S&amp;P 500:{' '}
                    {pulse.corrSp50030d !== null && pulse.corrSp50030d !== undefined
                      ? pulse.corrSp50030d.toFixed(2)
                      : 'N/D'}
                  </p>
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-0.5">
                  <p className="font-sans text-[11px] text-slate-500">
                    Rete Bitcoin On-Chain &amp; Exchange
                  </p>
                  <p className="font-semibold text-slate-900">
                    Hash Rate:{' '}
                    {pulse.btcHashRateEhS !== null && pulse.btcHashRateEhS !== undefined
                      ? `${formatNumber(pulse.btcHashRateEhS, 1)} EH/s`
                      : 'N/D'}{' '}
                    · Indirizzi:{' '}
                    {pulse.btcActiveAddresses24h !== null && pulse.btcActiveAddresses24h !== undefined
                      ? new Intl.NumberFormat('it-IT').format(pulse.btcActiveAddresses24h)
                      : 'N/D'}
                  </p>
                </div>
              </div>

              <p className="text-xs text-slate-600 leading-relaxed">{pulse.summary}</p>
            </div>
          ) : (
            <div className="p-5 border border-dashed border-slate-200 rounded-lg text-xs text-slate-500">
              Nessun dato Fear &amp; Greed o Dominance in cache. Premi &ldquo;Sincronizza
              ciclo&rdquo; oppure &ldquo;Aggiorna&rdquo; in alto.
            </div>
          )}
        </section>

        {/* Contesto Macroeconomico Globale applicato al mercato Crypto */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Globe2 className="w-4 h-4 text-teal-700 shrink-0" />
              <h3 className="text-sm font-semibold text-slate-900">
                Quadro Macro Globale &amp; Liquidità USD
              </h3>
            </div>
            {macroContext && macroContext.fetchedAtIso && (
              <span className="text-[11px] font-mono text-slate-500">
                {formatDateTimeIt(macroContext.fetchedAtIso)}
              </span>
            )}
          </div>

          {macroContext ? (
            <div className="space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div>
                  <p className="text-[11px] text-slate-500">Regime Macro Globale</p>
                  <p className="font-semibold text-slate-900">
                    {MACRO_REGIME_LABELS[macroContext.regimeLabel]}
                  </p>
                </div>
                <GeopoliticalIndicator risk={macroContext.geopoliticalRisk} />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="p-2.5 border border-slate-200 rounded-lg">
                  <p className="text-[11px] text-slate-500">Politica Fed (USD)</p>
                  <p className="font-medium text-slate-800 mt-0.5 line-clamp-2">
                    {macroContext.fedStance || 'N/D'}
                  </p>
                </div>
                <div className="p-2.5 border border-slate-200 rounded-lg">
                  <p className="text-[11px] text-slate-500">Politica BCE (EUR)</p>
                  <p className="font-medium text-slate-800 mt-0.5 line-clamp-2">
                    {macroContext.ecbStance || 'N/D'}
                  </p>
                </div>
              </div>

              <p className="text-slate-600 leading-relaxed">{macroContext.regimeSummary}</p>

              <div className="p-2.5 bg-amber-50/70 border border-amber-200 rounded-lg text-[11px] text-amber-900 leading-relaxed">
                <strong>Impatto sul comparto Crypto:</strong> Tassi USA reali in calo e dollaro
                debole favoriscono storicamente Bitcoin e altcoin ad alto beta; fasi Risk-Off o
                tensioni geopolitiche acute tendono invece ad aumentare le correlazioni di breve
                periodo con il Nasdaq.
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-500">
              Quadro macroeconomico globale non ancora sincronizzato. Puoi aggiornarlo dal menu
              Titoli &rarr; Macro &amp; Allarmi oppure premendo Aggiorna su Dashboard Globale.
            </p>
          )}
        </section>
      </div>

      {/* Sezione 3: Esposizione Categorie, Fasce & Livelli di Rischio Crypto */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-amber-600 shrink-0" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Esposizione Look-Through del Portafoglio Crypto
              </h3>
              <p className="text-xs text-slate-500">
                Pesi effettivi su capitale totale ({formatEur(summary.totalPortfolioValueEur)}) per
                categoria, fascia Core/Alt e livello di rischio
              </p>
            </div>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-600">
            Core BTC+ETH: <strong>{formatNumber(summary.btcEthCorePct, 1)}%</strong> (min{' '}
            {settings.minBtcEthCorePct}%) · Liquidità:{' '}
            <strong>{formatNumber(summary.liquidityPct, 1)}%</strong> (min{' '}
            {settings.minStableCashPct}%)
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Breakdown per Categoria */}
          <div className="space-y-2.5">
            <p className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
              <Coins className="w-3.5 h-3.5 text-amber-600" />
              <span>Distribuzione per Categoria &amp; Liquidità</span>
            </p>
            <div className="space-y-2">
              {exposures.categories.map((cat) => (
                <div key={cat.key} className="space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-slate-700">{cat.label}</span>
                    <span className="font-mono tabular-nums text-slate-900">
                      {formatNumber(cat.weightPct, 1)}% · {formatEur(cat.valueEur)}
                    </span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        cat.key === 'CASH_EUR' || cat.key === 'STABLECOIN'
                          ? 'bg-teal-600'
                          : cat.key === 'RISERVA_VALORE' || cat.key === 'SMART_CONTRACT'
                            ? 'bg-amber-600'
                            : 'bg-indigo-600'
                      }`}
                      style={{ width: `${Math.min(100, Math.max(2, cat.weightPct))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Breakdown per Rischio e Fascia */}
          <div className="space-y-2.5">
            <p className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
              <TrendingUp className="w-3.5 h-3.5 text-teal-700" />
              <span>Distribuzione per Livello di Rischio (sugli asset investiti)</span>
            </p>
            {exposures.riskLevels.length === 0 ? (
              <p className="text-xs text-slate-500">
                Nessuna posizione crypto aperta: il conto è attualmente al 100% in liquidità EUR.
              </p>
            ) : (
              <div className="space-y-2">
                {exposures.riskLevels.map((rl) => (
                  <div key={rl.key} className="space-y-1 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-700">Rischio {rl.label}</span>
                      <span className="font-mono tabular-nums text-slate-900">
                        {formatNumber(rl.weightPct, 1)}% · {formatEur(rl.valueEur)}
                      </span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          rl.key === 'BASSO'
                            ? 'bg-emerald-600'
                            : rl.key === 'MEDIO'
                              ? 'bg-teal-600'
                              : rl.key === 'ALTO'
                                ? 'bg-amber-600'
                                : 'bg-red-600'
                        }`}
                        style={{ width: `${Math.min(100, Math.max(2, rl.weightPct))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Sezione 4: Notizie Crypto collegate alle posizioni */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Newspaper className="w-4 h-4 text-amber-600 shrink-0" />
            <h3 className="text-sm font-semibold text-slate-900">
              Notizie &amp; Catalyst collegati al Portafoglio Crypto ({portfolioLinkedNews.length})
            </h3>
          </div>
          <button
            type="button"
            onClick={onOpenNews}
            className="text-xs font-medium text-amber-700 hover:underline whitespace-nowrap"
          >
            Apri tutte in Notizie &amp; Eventi &rarr;
          </button>
        </div>

        {portfolioLinkedNews.length === 0 ? (
          <p className="text-xs text-slate-500">
            Nessuna notizia ad alto impatto o legata alle tue monete attualmente in archivio.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {portfolioLinkedNews.map((n) => (
              <div key={n.id} className="py-2.5 first:pt-0 last:pb-0 space-y-1 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                  <span className="text-slate-500">
                    {n.sourceName} · {formatDateIt(n.publishedDate)}
                  </span>
                  <span
                    className={`font-semibold ${
                      n.sentiment === 'NEGATIVO'
                        ? 'text-red-700'
                        : n.sentiment === 'POSITIVO'
                          ? 'text-emerald-700'
                          : 'text-slate-600'
                    }`}
                  >
                    {n.sentiment} · Impatto {n.impactLevel}
                  </span>
                </div>
                <p className="font-semibold text-slate-900">{n.title}</p>
                <p className="text-slate-600 line-clamp-2">
                  {n.portfolioImpactNote || n.interpretation || n.summary}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
