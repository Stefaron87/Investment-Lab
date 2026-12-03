import React, { useEffect, useMemo, useRef, useState } from 'react';
import { hierarchy, interpolateRgb, scaleLinear, treemap, treemapSquarify } from 'd3';
import { ArrowDownRight, ArrowUpRight, Layers, TrendingUp } from 'lucide-react';
import {
  formatEur,
  formatNativeCurrency,
  formatNumber,
  formatPct,
} from '../lib/portfolioEngine';
import { useTheme } from '../lib/theme';
import {
  ASSET_TYPE_SHORT,
  AssetType,
  OpenPosition,
  TransactionType,
} from '../types/portfolio';

type ColorMetric = 'daily' | 'total';

interface PortfolioTreemapProps {
  positions: OpenPosition[];
  totalPortfolioValueEur: number;
  isFiltered?: boolean;
  onTradeOnPosition: (position: OpenPosition, type: TransactionType) => void;
  onAnalyzeTicker?: (ticker: string) => void;
}

interface TreemapLeafDatum {
  kind: 'leaf';
  name: string;
  position: OpenPosition;
  value: number;
  investedSharePct: number;
}

interface TreemapGroupDatum {
  kind: 'group';
  name: string;
  assetType?: AssetType;
  children: (TreemapGroupDatum | TreemapLeafDatum)[];
}

type TreemapNodeDatum = TreemapGroupDatum | TreemapLeafDatum;

interface ComputedLeafTile {
  symbolKey: string;
  position: OpenPosition;
  investedSharePct: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  fill: string;
  metricValue: number | null;
}

interface ComputedGroupFrame {
  key: string;
  label: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

function buildPerformanceColorScale(metric: ColorMetric) {
  const domain =
    metric === 'daily'
      ? [-4, -1.2, -0.1, 0, 0.1, 1.2, 4]
      : [-15, -4, -0.5, 0, 0.5, 4, 15];

  return scaleLinear<string>()
    .domain(domain)
    .range([
      '#991b1b', // strong underperformer (red-800)
      '#b91c1c', // moderate underperformer (red-700)
      '#7f3d46', // slight negative
      '#475569', // flat 0.00% (slate-600)
      '#2f6659', // slight positive
      '#047857', // moderate outperformer (emerald-700)
      '#065f46', // strong outperformer (emerald-800)
    ])
    .interpolate(interpolateRgb)
    .clamp(true);
}

function truncateSvgLabel(text: string, maxChars: number): string {
  if (maxChars <= 2) return '';
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars - 1)}…`;
}

export const PortfolioTreemap: React.FC<PortfolioTreemapProps> = ({
  positions,
  totalPortfolioValueEur,
  isFiltered = false,
  onTradeOnPosition,
  onAnalyzeTicker,
}) => {
  const { isDark } = useTheme();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState<{ width: number; height: number }>({
    width: 920,
    height: 360,
  });
  const [colorMetric, setColorMetric] = useState<ColorMetric>('daily');
  const [groupByClass, setGroupByClass] = useState(true);
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [pointerPos, setPointerPos] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const nextWidth = Math.max(260, Math.round(rect.width));
      const nextHeight =
        nextWidth < 520 ? 320 : nextWidth < 860 ? 350 : 380;
      setSize((prev) =>
        prev.width === nextWidth && prev.height === nextHeight
          ? prev
          : { width: nextWidth, height: nextHeight }
      );
    };

    updateSize();

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', updateSize);
      return () => window.removeEventListener('resize', updateSize);
    }

    const observer = new ResizeObserver(() => updateSize());
    observer.observe(el);
    return () => observer.disconnect();
  }, [positions.length]);

  const positiveValuePositions = useMemo(
    () => positions.filter((p) => p.marketValueEur > 0),
    [positions]
  );

  const distinctAssetTypes = useMemo(() => {
    const set = new Set<AssetType>();
    positiveValuePositions.forEach((p) => set.add(p.assetType));
    return Array.from(set);
  }, [positiveValuePositions]);

  const useGroupedLayout = groupByClass && distinctAssetTypes.length > 1 && size.width >= 420;

  const { tiles, groups, topWinner, topLoser, missingDailyCount } = useMemo(() => {
    if (positiveValuePositions.length === 0) {
      return {
        tiles: [] as ComputedLeafTile[],
        groups: [] as ComputedGroupFrame[],
        topWinner: null as OpenPosition | null,
        topLoser: null as OpenPosition | null,
        missingDailyCount: 0,
      };
    }

    const subsetSum = positiveValuePositions.reduce(
      (sum, p) => sum + p.marketValueEur,
      0
    );
    const colorScale = buildPerformanceColorScale(colorMetric);

    const leafChildren = (items: OpenPosition[]): TreemapLeafDatum[] =>
      items.map((p) => ({
        kind: 'leaf',
        name: p.ticker,
        position: p,
        value: p.marketValueEur,
        investedSharePct: subsetSum > 0 ? (p.marketValueEur / subsetSum) * 100 : 0,
      }));

    let rootData: TreemapGroupDatum;
    if (useGroupedLayout) {
      const byType = new Map<AssetType, OpenPosition[]>();
      positiveValuePositions.forEach((pos) => {
        const list = byType.get(pos.assetType) || [];
        list.push(pos);
        byType.set(pos.assetType, list);
      });
      rootData = {
        kind: 'group',
        name: 'Portafoglio',
        children: Array.from(byType.entries()).map(([assetType, items]) => ({
          kind: 'group',
          name: ASSET_TYPE_SHORT[assetType],
          assetType,
          children: leafChildren(items),
        })),
      };
    } else {
      rootData = {
        kind: 'group',
        name: 'Portafoglio',
        children: leafChildren(positiveValuePositions),
      };
    }

    const rootNode = hierarchy<TreemapNodeDatum>(rootData)
      .sum((d) => (d.kind === 'leaf' ? d.value : 0))
      .sort((a, b) => (b.value || 0) - (a.value || 0));

    const layout = treemap<TreemapNodeDatum>()
      .size([size.width, size.height])
      .tile(treemapSquarify.ratio(1.25))
      .paddingOuter(useGroupedLayout ? 4 : 2)
      .paddingInner(3)
      .paddingTop((node) => {
        if (node.depth === 1 && useGroupedLayout) return 20;
        return 0;
      })
      .round(true);

    const laidOut = layout(rootNode);

    const computedGroups: ComputedGroupFrame[] = [];
    if (useGroupedLayout && laidOut.children) {
      laidOut.children.forEach((grp) => {
        if (grp.data.kind === 'group') {
          computedGroups.push({
            key: grp.data.assetType || grp.data.name,
            label: grp.data.name,
            x0: grp.x0,
            y0: grp.y0,
            x1: grp.x1,
            y1: grp.y1,
          });
        }
      });
    }

    const computedTiles: ComputedLeafTile[] = laidOut.leaves().map((leaf) => {
      const leafData = leaf.data as TreemapLeafDatum;
      const pos = leafData.position;
      const metricValue =
        colorMetric === 'daily'
          ? typeof pos.dailyChangePct === 'number' && Number.isFinite(pos.dailyChangePct)
            ? pos.dailyChangePct
            : null
          : Number.isFinite(pos.unrealizedPnlPct)
            ? pos.unrealizedPnlPct
            : null;

      const fill =
        metricValue === null
          ? isDark
            ? '#334155'
            : '#64748b'
          : colorScale(metricValue);

      return {
        symbolKey: pos.symbolKey,
        position: pos,
        investedSharePct: leafData.investedSharePct,
        x0: leaf.x0,
        y0: leaf.y0,
        x1: leaf.x1,
        y1: leaf.y1,
        fill,
        metricValue,
      };
    });

    const withMetric = positiveValuePositions.filter((pos) =>
      colorMetric === 'daily'
        ? typeof pos.dailyChangePct === 'number' && Number.isFinite(pos.dailyChangePct)
        : Number.isFinite(pos.unrealizedPnlPct)
    );

    const getMetric = (p: OpenPosition): number =>
      colorMetric === 'daily' ? p.dailyChangePct ?? 0 : p.unrealizedPnlPct;

    let winner: OpenPosition | null = null;
    let loser: OpenPosition | null = null;
    withMetric.forEach((pos) => {
      const val = getMetric(pos);
      if (val > 0 && (!winner || val > getMetric(winner))) {
        winner = pos;
      }
      if (val < 0 && (!loser || val < getMetric(loser))) {
        loser = pos;
      }
    });

    const missingDaily = positiveValuePositions.filter(
      (p) => typeof p.dailyChangePct !== 'number' || !Number.isFinite(p.dailyChangePct)
    ).length;

    return {
      tiles: computedTiles,
      groups: computedGroups,
      topWinner: winner,
      topLoser: loser,
      missingDailyCount: missingDaily,
    };
  }, [positiveValuePositions, colorMetric, useGroupedLayout, size.width, size.height, isDark]);

  const activeKey = hoveredKey || selectedKey;
  const activeTile = useMemo(
    () => (activeKey ? tiles.find((t) => t.symbolKey === activeKey) || null : null),
    [tiles, activeKey]
  );
  const selectedTile = useMemo(
    () => (selectedKey ? tiles.find((t) => t.symbolKey === selectedKey) || null : null),
    [tiles, selectedKey]
  );

  if (positiveValuePositions.length === 0) {
    return null;
  }

  const legendStops =
    colorMetric === 'daily'
      ? [
          { label: '≤ -4%', color: '#991b1b' },
          { label: '-1%', color: '#b91c1c' },
          { label: '0%', color: '#475569' },
          { label: '+1%', color: '#047857' },
          { label: '≥ +4%', color: '#065f46' },
        ]
      : [
          { label: '≤ -15%', color: '#991b1b' },
          { label: '-4%', color: '#b91c1c' },
          { label: '0%', color: '#475569' },
          { label: '+4%', color: '#047857' },
          { label: '≥ +15%', color: '#065f46' },
        ];

  return (
    <section
      aria-label="Mappa termica del portafoglio"
      className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4"
    >
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-teal-700 shrink-0" />
            <h2 className="text-sm font-semibold text-slate-900">
              Mappa termica pesi e performance
            </h2>
          </div>
          <p className="text-xs text-slate-500">
            Area proporzionale al controvalore in euro · Colore su{' '}
            {colorMetric === 'daily' ? 'variazione giornaliera' : 'P&L totale non realizzato'}
            {isFiltered ? ' · Vista filtrata' : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {distinctAssetTypes.length > 1 && size.width >= 420 && (
            <button
              type="button"
              onClick={() => setGroupByClass((prev) => !prev)}
              aria-pressed={groupByClass}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap min-h-[34px] ${
                groupByClass
                  ? 'bg-teal-50 text-teal-800 border-teal-200'
                  : 'bg-white text-slate-600 border-slate-200 hover:text-slate-900'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Per classe</span>
            </button>
          )}

          <div
            role="group"
            aria-label="Metrica colore mappa"
            className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg"
          >
            <button
              type="button"
              onClick={() => setColorMetric('daily')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                colorMetric === 'daily'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Oggi (%)
            </button>
            <button
              type="button"
              onClick={() => setColorMetric('total')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                colorMetric === 'total'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              P&amp;L totale (%)
            </button>
          </div>
        </div>
      </div>

      {/* Winners vs Losers quick callout strip */}
      {(topWinner || topLoser) && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 pb-1 border-b border-slate-100">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            {topWinner && (
              <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                <ArrowUpRight className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                <span className="font-sans text-slate-500">Migliore:</span>
                <span className="font-semibold text-slate-900">{topWinner.ticker}</span>
                <span className="text-emerald-700 font-medium">
                  {formatPct(
                    colorMetric === 'daily'
                      ? topWinner.dailyChangePct ?? 0
                      : topWinner.unrealizedPnlPct
                  )}
                </span>
              </span>
            )}
            {topLoser && (
              <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                <ArrowDownRight className="w-3.5 h-3.5 text-red-700 shrink-0" />
                <span className="font-sans text-slate-500">Peggiore:</span>
                <span className="font-semibold text-slate-900">{topLoser.ticker}</span>
                <span className="text-red-700 font-medium">
                  {formatPct(
                    colorMetric === 'daily'
                      ? topLoser.dailyChangePct ?? 0
                      : topLoser.unrealizedPnlPct
                  )}
                </span>
              </span>
            )}
          </div>

          {colorMetric === 'daily' && missingDailyCount > 0 && (
            <span className="text-[11px] text-slate-500">
              {missingDailyCount}{' '}
              {missingDailyCount === 1 ? 'titolo senza variazione oggi (N/D)' : 'titoli senza variazione oggi (N/D)'}
            </span>
          )}
        </div>
      )}

      {/* D3 Treemap Canvas */}
      <div
        ref={containerRef}
        className="relative w-full select-none"
        onMouseLeave={() => {
          setHoveredKey(null);
          setPointerPos(null);
        }}
      >
        <svg
          width={size.width}
          height={size.height}
          viewBox={`0 0 ${size.width} ${size.height}`}
          role="img"
          aria-label="Treemap allocazione e rendimento posizioni"
          className="block w-full h-auto rounded-lg overflow-hidden"
        >
          <defs>
            {tiles.map((tile) => (
              <clipPath
                key={`clip-${tile.symbolKey}`}
                id={`treemap-clip-${tile.symbolKey.replace(/[^a-zA-Z0-9_-]/g, '_')}`}
              >
                <rect
                  x={tile.x0 + 4}
                  y={tile.y0 + 3}
                  width={Math.max(0, tile.x1 - tile.x0 - 8)}
                  height={Math.max(0, tile.y1 - tile.y0 - 6)}
                  rx={4}
                />
              </clipPath>
            ))}
          </defs>

          {/* Background surface */}
          <rect
            x={0}
            y={0}
            width={size.width}
            height={size.height}
            fill={isDark ? '#0b1220' : '#f1f5f9'}
            rx={8}
          />

          {/* Asset Class Group Frames */}
          {groups.map((grp) => {
            const w = grp.x1 - grp.x0;
            const h = grp.y1 - grp.y0;
            if (w < 12 || h < 12) return null;
            return (
              <g key={`grp-${grp.key}`}>
                <rect
                  x={grp.x0}
                  y={grp.y0}
                  width={w}
                  height={h}
                  rx={6}
                  fill={isDark ? '#111c2e' : '#e2e8f0'}
                  stroke={isDark ? '#1e293b' : '#cbd5e1'}
                  strokeWidth={1}
                />
                {w >= 48 && (
                  <text
                    x={grp.x0 + 7}
                    y={grp.y0 + 13}
                    fontSize={10}
                    fontWeight={600}
                    fill={isDark ? '#94a3b8' : '#475569'}
                    style={{ fontFamily: 'var(--font-sans)' }}
                  >
                    {truncateSvgLabel(grp.label, Math.floor((w - 14) / 6.2))}
                  </text>
                )}
              </g>
            );
          })}

          {/* Position Leaf Tiles */}
          {tiles.map((tile) => {
            const w = Math.max(0, tile.x1 - tile.x0);
            const h = Math.max(0, tile.y1 - tile.y0);
            if (w < 2 || h < 2) return null;

            const isFocused = activeKey === tile.symbolKey;
            const clipId = `treemap-clip-${tile.symbolKey.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
            const perfLabel =
              tile.metricValue === null ? 'N/D' : formatPct(tile.metricValue);
            const weightLabel = `${formatNumber(tile.position.weightPct, 1)}%`;
            const valueLabel = formatEur(tile.position.marketValueEur);

            const showTicker = w >= 42 && h >= 26;
            const showPerf = w >= 54 && h >= 44;
            const showSubMetrics = w >= 106 && h >= 68;
            const showName = w >= 145 && h >= 92;

            const tickerChars = Math.max(3, Math.floor((w - 14) / 7.5));
            const nameChars = Math.max(6, Math.floor((w - 16) / 6.2));

            // Center text vertically inside the tile
            const lineCount =
              (showTicker ? 1 : 0) +
              (showPerf ? 1 : 0) +
              (showSubMetrics ? 1 : 0) +
              (showName ? 1 : 0);
            const totalTextHeight = lineCount * 15;
            const startY = tile.y0 + Math.max(16, (h - totalTextHeight) / 2 + 12);

            return (
              <g
                key={tile.symbolKey}
                role="button"
                tabIndex={0}
                aria-label={`${tile.position.productName} (${tile.position.ticker}): peso ${weightLabel}, variazione ${perfLabel}`}
                className="cursor-pointer outline-none"
                onMouseEnter={(e) => {
                  setHoveredKey(tile.symbolKey);
                  const rect = containerRef.current?.getBoundingClientRect();
                  if (rect) {
                    setPointerPos({
                      x: e.clientX - rect.left,
                      y: e.clientY - rect.top,
                    });
                  }
                }}
                onMouseMove={(e) => {
                  const rect = containerRef.current?.getBoundingClientRect();
                  if (rect) {
                    setPointerPos({
                      x: e.clientX - rect.left,
                      y: e.clientY - rect.top,
                    });
                  }
                }}
                onClick={() =>
                  setSelectedKey((prev) =>
                    prev === tile.symbolKey ? null : tile.symbolKey
                  )
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedKey((prev) =>
                      prev === tile.symbolKey ? null : tile.symbolKey
                    );
                  }
                }}
              >
                <rect
                  x={tile.x0}
                  y={tile.y0}
                  width={w}
                  height={h}
                  rx={5}
                  fill={tile.fill}
                  stroke={
                    isFocused
                      ? isDark
                        ? '#f8fafc'
                        : '#0f172a'
                      : isDark
                        ? 'rgba(15, 23, 42, 0.7)'
                        : 'rgba(255, 255, 255, 0.75)'
                  }
                  strokeWidth={isFocused ? 2 : 1}
                  opacity={hoveredKey && !isFocused ? 0.86 : 1}
                />

                <g clipPath={`url(#${clipId})`} pointerEvents="none">
                  {showTicker && (
                    <text
                      x={tile.x0 + w / 2}
                      y={startY}
                      textAnchor="middle"
                      fill="#ffffff"
                      fontSize={w >= 110 && h >= 70 ? 13 : 11}
                      fontWeight={700}
                      style={{ fontFamily: 'var(--font-mono)' }}
                    >
                      {truncateSvgLabel(tile.position.ticker, tickerChars)}
                    </text>
                  )}

                  {showPerf && (
                    <text
                      x={tile.x0 + w / 2}
                      y={startY + 16}
                      textAnchor="middle"
                      fill="#ffffff"
                      fontSize={w >= 110 && h >= 70 ? 12 : 10.5}
                      fontWeight={600}
                      style={{
                        fontFamily: 'var(--font-mono)',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {perfLabel}
                    </text>
                  )}

                  {showSubMetrics && (
                    <text
                      x={tile.x0 + w / 2}
                      y={startY + 32}
                      textAnchor="middle"
                      fill="rgba(255,255,255,0.88)"
                      fontSize={10.5}
                      fontWeight={500}
                      style={{
                        fontFamily: 'var(--font-mono)',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {`${weightLabel} · ${valueLabel}`}
                    </text>
                  )}

                  {showName && (
                    <text
                      x={tile.x0 + w / 2}
                      y={startY + 47}
                      textAnchor="middle"
                      fill="rgba(255,255,255,0.8)"
                      fontSize={10}
                      style={{ fontFamily: 'var(--font-sans)' }}
                    >
                      {truncateSvgLabel(tile.position.productName, nameChars)}
                    </text>
                  )}
                </g>
              </g>
            );
          })}
        </svg>

        {/* Floating Hover Tooltip (Desktop pointer) */}
        {activeTile && hoveredKey && pointerPos && (
          <div
            className="hidden sm:block pointer-events-none absolute z-20 w-64 rounded-lg border border-slate-200 bg-white/95 p-3 shadow-lg text-xs text-slate-700"
            style={{
              left: Math.min(
                Math.max(8, pointerPos.x + 14),
                Math.max(8, size.width - 268)
              ),
              top: Math.min(
                Math.max(8, pointerPos.y + 14),
                Math.max(8, size.height - 150)
              ),
            }}
          >
            <div className="flex items-start justify-between gap-2 pb-1.5 border-b border-slate-100">
              <div className="min-w-0">
                <p className="font-semibold text-slate-900 truncate">
                  {activeTile.position.productName}
                </p>
                <p className="font-mono text-[11px] text-slate-500">
                  {activeTile.position.ticker} ·{' '}
                  {ASSET_TYPE_SHORT[activeTile.position.assetType]}
                </p>
              </div>
              <span className="font-mono tabular-nums font-semibold text-slate-900 shrink-0">
                {formatNumber(activeTile.position.weightPct, 1)}%
              </span>
            </div>

            <div className="grid grid-cols-2 gap-x-3 gap-y-1 pt-2 font-mono tabular-nums text-[11px]">
              <span className="font-sans text-slate-500">Controvalore</span>
              <span className="text-right font-medium text-slate-900">
                {formatEur(activeTile.position.marketValueEur)}
              </span>

              <span className="font-sans text-slate-500">Prezzo attuale</span>
              <span className="text-right text-slate-900">
                {formatNativeCurrency(
                  activeTile.position.currentPrice,
                  activeTile.position.currency
                )}
              </span>

              <span className="font-sans text-slate-500">Variazione oggi</span>
              <span
                className={`text-right font-semibold ${
                  typeof activeTile.position.dailyChangePct !== 'number'
                    ? 'text-slate-500'
                    : activeTile.position.dailyChangePct >= 0
                      ? 'text-emerald-700'
                      : 'text-red-700'
                }`}
              >
                {typeof activeTile.position.dailyChangePct === 'number'
                  ? `${formatPct(activeTile.position.dailyChangePct)}${
                      typeof activeTile.position.dailyPnlEur === 'number'
                        ? ` (${formatEur(activeTile.position.dailyPnlEur, true)})`
                        : ''
                    }`
                  : 'N/D'}
              </span>

              <span className="font-sans text-slate-500">P&amp;L totale</span>
              <span
                className={`text-right font-semibold ${
                  activeTile.position.unrealizedPnlEur >= 0
                    ? 'text-emerald-700'
                    : 'text-red-700'
                }`}
              >
                {formatPct(activeTile.position.unrealizedPnlPct)} (
                {formatEur(activeTile.position.unrealizedPnlEur, true)})
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Selected Tile Detail Bar (touch-friendly inspection + direct actions) */}
      {selectedTile && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-100 text-xs">
          <div className="space-y-0.5 min-w-0">
            <p className="font-semibold text-slate-900 truncate">
              {selectedTile.position.productName}{' '}
              <span className="font-mono font-normal text-slate-500">
                ({selectedTile.position.ticker})
              </span>
            </p>
            <p className="font-mono tabular-nums text-slate-600">
              Peso: {formatNumber(selectedTile.position.weightPct, 1)}% su{' '}
              {formatEur(totalPortfolioValueEur)} · Valore:{' '}
              {formatEur(selectedTile.position.marketValueEur)} · Oggi:{' '}
              <span
                className={
                  typeof selectedTile.position.dailyChangePct !== 'number'
                    ? 'text-slate-500'
                    : selectedTile.position.dailyChangePct >= 0
                      ? 'text-emerald-700 font-semibold'
                      : 'text-red-700 font-semibold'
                }
              >
                {typeof selectedTile.position.dailyChangePct === 'number'
                  ? formatPct(selectedTile.position.dailyChangePct)
                  : 'N/D'}
              </span>{' '}
              · P&amp;L:{' '}
              <span
                className={
                  selectedTile.position.unrealizedPnlEur >= 0
                    ? 'text-emerald-700 font-semibold'
                    : 'text-red-700 font-semibold'
                }
              >
                {formatPct(selectedTile.position.unrealizedPnlPct)}
              </span>
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onAnalyzeTicker && (
              <button
                type="button"
                onClick={() => onAnalyzeTicker(selectedTile.position.ticker)}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors"
              >
                Analizza
              </button>
            )}
            <button
              type="button"
              onClick={() => onTradeOnPosition(selectedTile.position, 'BUY')}
              className="px-2.5 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-md transition-colors"
            >
              Compra
            </button>
            <button
              type="button"
              onClick={() => onTradeOnPosition(selectedTile.position, 'SELL')}
              className="px-2.5 py-1.5 text-xs font-medium text-red-800 bg-red-50 hover:bg-red-100 rounded-md transition-colors"
            >
              Vendi
            </button>
          </div>
        </div>
      )}

      {/* Color Scale Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-500">
        <span>Tocca o passa sopra un riquadro per ispezionare e operare</span>
        <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums">
          {legendStops.map((stop) => (
            <span key={stop.label} className="inline-flex items-center gap-1">
              <span
                aria-hidden="true"
                className="inline-block w-3 h-3 rounded-sm"
                style={{ backgroundColor: stop.color }}
              />
              <span>{stop.label}</span>
            </span>
          ))}
          <span className="inline-flex items-center gap-1">
            <span
              aria-hidden="true"
              className="inline-block w-3 h-3 rounded-sm"
              style={{ backgroundColor: isDark ? '#334155' : '#64748b' }}
            />
            <span>N/D</span>
          </span>
        </div>
      </div>
    </section>
  );
};
