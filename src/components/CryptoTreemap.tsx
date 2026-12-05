import React, { useEffect, useMemo, useRef, useState } from 'react';
import { hierarchy, interpolateRgb, scaleLinear, treemap, treemapSquarify } from 'd3';
import { ArrowDownRight, ArrowUpRight, TrendingUp } from 'lucide-react';
import { formatCryptoUnitPriceEur } from '../lib/cryptoEngine';
import { formatEur, formatNumber, formatPct } from '../lib/portfolioEngine';
import { useTheme } from '../lib/theme';
import {
  CRYPTO_TIER_LABELS,
  CryptoOpenPosition,
  CryptoRiskTier,
} from '../types/crypto';

type ColorMetric = 'daily' | 'total';

interface CryptoTreemapProps {
  positions: CryptoOpenPosition[];
  totalPortfolioValueEur: number;
  onTradeOnPosition: (pos: CryptoOpenPosition, type: 'BUY' | 'SELL') => void;
  onAnalyzeSymbol?: (symbol: string) => void;
}

interface LeafDatum {
  kind: 'leaf';
  name: string;
  position: CryptoOpenPosition;
  value: number;
}

interface GroupDatum {
  kind: 'group';
  name: string;
  children: (GroupDatum | LeafDatum)[];
}

function buildScale(metric: ColorMetric) {
  const domain =
    metric === 'daily'
      ? [-8, -3, -0.2, 0, 0.2, 3, 8]
      : [-25, -8, -1, 0, 1, 8, 25];
  return scaleLinear<string>()
    .domain(domain)
    .range([
      '#991b1b',
      '#b91c1c',
      '#7f3d46',
      '#475569',
      '#2f6659',
      '#047857',
      '#065f46',
    ])
    .interpolate(interpolateRgb)
    .clamp(true);
}

function truncateLabel(text: string, maxChars: number): string {
  if (maxChars <= 2) return '';
  return text.length <= maxChars ? text : `${text.slice(0, maxChars - 1)}…`;
}

export const CryptoTreemap: React.FC<CryptoTreemapProps> = ({
  positions,
  totalPortfolioValueEur,
  onTradeOnPosition,
  onAnalyzeSymbol,
}) => {
  const { isDark } = useTheme();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ width: 820, height: 320 });
  const [colorMetric, setColorMetric] = useState<ColorMetric>('daily');
  const [selectedSym, setSelectedSym] = useState<string | null>(null);
  const [hoveredSym, setHoveredSym] = useState<string | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const w = Math.max(260, Math.round(el.getBoundingClientRect().width));
      const h = w < 520 ? 270 : 320;
      setSize((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
    };
    update();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update);
      return () => window.removeEventListener('resize', update);
    }
    const obs = new ResizeObserver(update);
    obs.observe(el);
    return () => obs.disconnect();
  }, [positions.length]);

  const positive = useMemo(
    () => positions.filter((p) => p.marketValueEur > 0),
    [positions]
  );

  const { tiles, groups, winner, loser } = useMemo(() => {
    if (positive.length === 0) {
      return {
        tiles: [],
        groups: [],
        winner: null as CryptoOpenPosition | null,
        loser: null as CryptoOpenPosition | null,
      };
    }

    const scale = buildScale(colorMetric);
    const byTier = new Map<CryptoRiskTier, CryptoOpenPosition[]>();
    for (const p of positive) {
      const list = byTier.get(p.riskTier) || [];
      list.push(p);
      byTier.set(p.riskTier, list);
    }

    const grouped = byTier.size > 1 && size.width >= 440;
    const rootData: GroupDatum = grouped
      ? {
          kind: 'group',
          name: 'Cripto',
          children: Array.from(byTier.entries()).map(([tier, items]) => ({
            kind: 'group',
            name: CRYPTO_TIER_LABELS[tier],
            children: items.map((p) => ({
              kind: 'leaf',
              name: p.baseCode,
              position: p,
              value: p.marketValueEur,
            })),
          })),
        }
      : {
          kind: 'group',
          name: 'Cripto',
          children: positive.map((p) => ({
            kind: 'leaf',
            name: p.baseCode,
            position: p,
            value: p.marketValueEur,
          })),
        };

    const rootNode = hierarchy<GroupDatum | LeafDatum>(rootData)
      .sum((d) => (d.kind === 'leaf' ? d.value : 0))
      .sort((a, b) => (b.value || 0) - (a.value || 0));

    const layout = treemap<GroupDatum | LeafDatum>()
      .size([size.width, size.height])
      .tile(treemapSquarify.ratio(1.25))
      .paddingOuter(grouped ? 4 : 2)
      .paddingInner(3)
      .paddingTop((n) => (n.depth === 1 && grouped ? 18 : 0))
      .round(true);

    const laid = layout(rootNode);

    const computedGroups =
      grouped && laid.children
        ? laid.children.map((g) => ({
            label: (g.data as GroupDatum).name,
            x0: g.x0,
            y0: g.y0,
            x1: g.x1,
            y1: g.y1,
          }))
        : [];

    const computedTiles = laid.leaves().map((l) => {
      const pos = (l.data as LeafDatum).position;
      const metric =
        colorMetric === 'daily'
          ? pos.change24hPct
          : Number.isFinite(pos.unrealizedPnlPct)
            ? pos.unrealizedPnlPct
            : null;
      return {
        pos,
        metric,
        fill: metric === null ? (isDark ? '#334155' : '#64748b') : scale(metric),
        x0: l.x0,
        y0: l.y0,
        x1: l.x1,
        y1: l.y1,
      };
    });

    const getVal = (p: CryptoOpenPosition) =>
      colorMetric === 'daily' ? p.change24hPct : p.unrealizedPnlPct;
    let best: CryptoOpenPosition | null = null;
    let worst: CryptoOpenPosition | null = null;
    for (const p of positive) {
      const v = getVal(p);
      if (v === null) continue;
      if (v > 0 && (!best || v > (getVal(best) ?? -Infinity))) best = p;
      if (v < 0 && (!worst || v < (getVal(worst) ?? Infinity))) worst = p;
    }

    return { tiles: computedTiles, groups: computedGroups, winner: best, loser: worst };
  }, [positive, colorMetric, size.width, size.height, isDark]);

  if (positive.length === 0) return null;

  const activeSym = hoveredSym || selectedSym;
  const inspected = selectedSym
    ? tiles.find((t) => t.pos.symbolKey === selectedSym)?.pos || null
    : hoveredSym
      ? tiles.find((t) => t.pos.symbolKey === hoveredSym)?.pos || null
      : null;

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-teal-700 shrink-0" />
            <h2 className="text-sm font-semibold text-slate-900">
              Mappa termica pesi &amp; performance cripto
            </h2>
          </div>
          <p className="text-xs text-slate-500">
            Area proporzionale al controvalore EUR · Colore su{' '}
            {colorMetric === 'daily' ? 'variazione 24h' : 'P&L non realizzato'}
          </p>
        </div>

        <div
          role="group"
          aria-label="Metrica colore mappa cripto"
          className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start sm:self-auto"
        >
          <button
            type="button"
            onClick={() => setColorMetric('daily')}
            className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
              colorMetric === 'daily'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            24h (%)
          </button>
          <button
            type="button"
            onClick={() => setColorMetric('total')}
            className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
              colorMetric === 'total'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            P&amp;L totale (%)
          </button>
        </div>
      </div>

      {(winner || loser) && (
        <div className="flex flex-wrap items-center gap-4 text-xs pb-1 border-b border-slate-100">
          {winner && (
            <span className="inline-flex items-center gap-1 font-mono tabular-nums">
              <ArrowUpRight className="w-3.5 h-3.5 text-emerald-700" />
              <span className="font-sans text-slate-500">Migliore:</span>
              <span className="font-semibold text-slate-900">{winner.baseCode}</span>
              <span className="text-emerald-700 font-medium">
                {formatPct(
                  colorMetric === 'daily'
                    ? winner.change24hPct ?? 0
                    : winner.unrealizedPnlPct
                )}
              </span>
            </span>
          )}
          {loser && (
            <span className="inline-flex items-center gap-1 font-mono tabular-nums">
              <ArrowDownRight className="w-3.5 h-3.5 text-red-700" />
              <span className="font-sans text-slate-500">Peggiore:</span>
              <span className="font-semibold text-slate-900">{loser.baseCode}</span>
              <span className="text-red-700 font-medium">
                {formatPct(
                  colorMetric === 'daily'
                    ? loser.change24hPct ?? 0
                    : loser.unrealizedPnlPct
                )}
              </span>
            </span>
          )}
        </div>
      )}

      <div
        ref={containerRef}
        className="relative w-full select-none"
        onMouseLeave={() => setHoveredSym(null)}
      >
        <svg
          width={size.width}
          height={size.height}
          viewBox={`0 0 ${size.width} ${size.height}`}
          className="block w-full h-auto rounded-lg overflow-hidden"
        >
          <rect
            x={0}
            y={0}
            width={size.width}
            height={size.height}
            fill={isDark ? '#0b1220' : '#f1f5f9'}
            rx={8}
          />
          {groups.map((g, idx) => {
            const w = g.x1 - g.x0;
            const h = g.y1 - g.y0;
            if (w < 12 || h < 12) return null;
            return (
              <g key={idx}>
                <rect
                  x={g.x0}
                  y={g.y0}
                  width={w}
                  height={h}
                  rx={6}
                  fill={isDark ? '#111c2e' : '#e2e8f0'}
                  stroke={isDark ? '#1e293b' : '#cbd5e1'}
                  strokeWidth={1}
                />
                {w >= 55 && (
                  <text
                    x={g.x0 + 7}
                    y={g.y0 + 12}
                    fontSize={9.5}
                    fontWeight={600}
                    fill={isDark ? '#94a3b8' : '#475569'}
                  >
                    {truncateLabel(g.label, Math.floor((w - 14) / 5.8))}
                  </text>
                )}
              </g>
            );
          })}

          {tiles.map((t) => {
            const w = Math.max(0, t.x1 - t.x0);
            const h = Math.max(0, t.y1 - t.y0);
            if (w < 2 || h < 2) return null;
            const focused = activeSym === t.pos.symbolKey;
            const showCode = w >= 38 && h >= 26;
            const showPerf = w >= 48 && h >= 44;
            const showWeight = w >= 92 && h >= 64;
            const perfStr = t.metric === null ? 'N/D' : formatPct(t.metric);
            const startY = t.y0 + Math.max(15, (h - (showWeight ? 44 : showPerf ? 28 : 14)) / 2 + 10);

            return (
              <g
                key={t.pos.symbolKey}
                role="button"
                tabIndex={0}
                className="cursor-pointer outline-none"
                onMouseEnter={() => setHoveredSym(t.pos.symbolKey)}
                onClick={() =>
                  setSelectedSym((prev) =>
                    prev === t.pos.symbolKey ? null : t.pos.symbolKey
                  )
                }
              >
                <rect
                  x={t.x0}
                  y={t.y0}
                  width={w}
                  height={h}
                  rx={5}
                  fill={t.fill}
                  stroke={
                    focused
                      ? isDark
                        ? '#f8fafc'
                        : '#0f172a'
                      : isDark
                        ? 'rgba(15,23,42,0.75)'
                        : 'rgba(255,255,255,0.8)'
                  }
                  strokeWidth={focused ? 2 : 1}
                />
                {showCode && (
                  <text
                    x={t.x0 + w / 2}
                    y={startY}
                    textAnchor="middle"
                    fill="#ffffff"
                    fontSize={w >= 100 && h >= 65 ? 13 : 11}
                    fontWeight={700}
                    style={{ fontFamily: 'var(--font-mono)' }}
                  >
                    {truncateLabel(t.pos.baseCode, Math.floor((w - 10) / 7))}
                  </text>
                )}
                {showPerf && (
                  <text
                    x={t.x0 + w / 2}
                    y={startY + 15}
                    textAnchor="middle"
                    fill="#ffffff"
                    fontSize={10.5}
                    fontWeight={600}
                    style={{ fontFamily: 'var(--font-mono)' }}
                  >
                    {perfStr}
                  </text>
                )}
                {showWeight && (
                  <text
                    x={t.x0 + w / 2}
                    y={startY + 30}
                    textAnchor="middle"
                    fill="rgba(255,255,255,0.86)"
                    fontSize={10}
                    style={{ fontFamily: 'var(--font-mono)' }}
                  >
                    {`${formatNumber(t.pos.weightPct, 1)}% · ${formatEur(t.pos.marketValueEur)}`}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {inspected && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
          <div className="min-w-0 space-y-0.5">
            <p className="font-semibold text-slate-900">
              {inspected.assetName}{' '}
              <span className="font-mono font-normal text-slate-500">
                ({inspected.baseCode})
              </span>
            </p>
            <p className="font-mono tabular-nums text-slate-600">
              Prezzo {formatCryptoUnitPriceEur(inspected.currentPriceEur)} · Peso{' '}
              {formatNumber(inspected.weightPct, 1)}% su {formatEur(totalPortfolioValueEur)} ·
              P&amp;L {formatEur(inspected.unrealizedPnlEur, true)} (
              {formatPct(inspected.unrealizedPnlPct)})
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {onAnalyzeSymbol && (
              <button
                type="button"
                onClick={() => onAnalyzeSymbol(inspected.symbolKey)}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
              >
                Analizza
              </button>
            )}
            <button
              type="button"
              onClick={() => onTradeOnPosition(inspected, 'BUY')}
              className="px-2.5 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-md"
            >
              Compra
            </button>
            <button
              type="button"
              onClick={() => onTradeOnPosition(inspected, 'SELL')}
              className="px-2.5 py-1.5 text-xs font-medium text-red-800 bg-red-50 hover:bg-red-100 rounded-md"
            >
              Vendi
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
