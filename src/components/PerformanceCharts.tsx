import React, { useMemo, useState } from 'react';
import { Info } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  computeAllocationBreakdown,
  computePositionPnlBars,
  reconstructPortfolioHistory,
} from '../lib/historyEngine';
import {
  formatDateIt,
  formatEur,
  formatNumber,
  formatPct,
} from '../lib/portfolioEngine';
import {
  AllocationDimension,
  CatalogProduct,
  HistoryPeriod,
  MarketHistorySeries,
  MarketQuote,
  PortfolioSettings,
  PortfolioSummary,
  Transaction,
} from '../types/portfolio';

interface PerformanceChartsProps {
  settings: PortfolioSettings;
  summary: PortfolioSummary;
  transactions: Transaction[];
  catalog: CatalogProduct[];
  marketQuotes: MarketQuote[];
  marketHistory: MarketHistorySeries[];
  compact?: boolean;
}

const PERIOD_OPTIONS: { id: HistoryPeriod; label: string }[] = [
  { id: '1W', label: '1W' },
  { id: '1M', label: '1M' },
  { id: '3M', label: '3M' },
  { id: 'ALL', label: 'Tutto' },
];

const ALLOC_OPTIONS: { id: AllocationDimension; label: string }[] = [
  { id: 'assetType', label: 'Classe' },
  { id: 'product', label: 'Prodotto' },
  { id: 'geography', label: 'Geografia' },
  { id: 'sector', label: 'Settore' },
];

export const PerformanceCharts: React.FC<PerformanceChartsProps> = ({
  settings,
  summary,
  transactions,
  catalog,
  marketQuotes,
  marketHistory,
  compact = false,
}) => {
  const [period, setPeriod] = useState<HistoryPeriod>('1M');
  const [eurBench, setEurBench] = useState<'CSSPX.MI' | 'SWDA.MI'>('CSSPX.MI');
  const [allocDim, setAllocDim] = useState<AllocationDimension>('assetType');

  const reconstructed = useMemo(
    () =>
      reconstructPortfolioHistory({
        settings,
        transactions,
        marketHistory,
        marketQuotes,
        period,
        eurBenchmarkTicker: eurBench,
      }),
    [settings, transactions, marketHistory, marketQuotes, period, eurBench]
  );

  const allocationSlices = useMemo(
    () => computeAllocationBreakdown(summary, catalog, allocDim),
    [summary, catalog, allocDim]
  );

  const pnlBars = useMemo(() => computePositionPnlBars(summary), [summary]);

  const alphaPoints = useMemo(
    () =>
      reconstructed.points.filter(
        (p) => p.alphaVsSp500Pct !== null || p.alphaVsEurBenchPct !== null
      ),
    [reconstructed.points]
  );

  const hasChartData = reconstructed.points.length > 0;
  const hasPortfolioCurve = reconstructed.portfolioDaysCount >= 2;

  return (
    <div className="space-y-6">
      {/* Storico ricostruito Portafoglio vs S&P 500 & Benchmark EUR (Base 100) */}
      <section
        aria-label="Grafico storico portafoglio e benchmark"
        className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Andamento Portafoglio vs Benchmark (Base 100)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Ricostruzione continua dai prezzi giornalieri di chiusura applicati alle tue operazioni
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Benchmark europeo di confronto"
              value={eurBench}
              onChange={(e) =>
                setEurBench(e.target.value as 'CSSPX.MI' | 'SWDA.MI')
              }
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-teal-600 min-h-[36px]"
            >
              <option value="CSSPX.MI">Benchmark EUR: CSSPX.MI (S&amp;P 500)</option>
              <option value="SWDA.MI">Benchmark EUR: SWDA.MI (MSCI World)</option>
            </select>

            <div
              role="group"
              aria-label="Intervallo temporale"
              className="inline-flex bg-slate-100 p-0.5 rounded-lg border border-slate-200"
            >
              {PERIOD_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPeriod(opt.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    period === opt.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {!hasPortfolioCurve && (
          <div className="flex items-start gap-2.5 p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700">
            <Info className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
            <p>
              Lo storico del portafoglio parte dal{' '}
              <span className="font-mono font-medium">
                {formatDateIt(reconstructed.portfolioStartDate)}
              </span>
              . Con una sola giornata registrata, il grafico mostra i prezzi storici reali dei
              benchmark e completerà la curva del portafoglio giorno per giorno (anche se non apri
              l'app ogni giorno).
            </p>
          </div>
        )}

        {reconstructed.missingHistoryTickers.length > 0 && (
          <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
            Storico giornaliero non ancora disponibile per:{' '}
            <span className="font-mono font-medium">
              {reconstructed.missingHistoryTickers.join(', ')}
            </span>
            . Per quei giorni viene usato il prezzo dell'operazione senza inventare serie.
          </div>
        )}

        {!hasChartData ? (
          <div className="h-64 flex items-center justify-center border border-dashed border-slate-200 rounded-lg text-xs text-slate-500">
            Premi &quot;Aggiorna&quot; in alto per scaricare le serie storiche dei benchmark e dei
            titoli.
          </div>
        ) : (
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={reconstructed.points}
                margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis
                  dataKey="dateLabel"
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  minTickGap={24}
                />
                <YAxis
                  domain={['auto', 'auto']}
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  width={46}
                  tickFormatter={(v) => formatNumber(Number(v ?? 100), 1)}
                />
                <ReferenceLine y={100} stroke="#CBD5E1" strokeDasharray="4 4" />
                <Tooltip
                  labelFormatter={(_, payload) => {
                    const pt = payload?.[0]?.payload as
                      | { date?: string; portfolioValueEur?: number; portfolioBase100?: number | null }
                      | undefined;
                    if (!pt?.date) return '';
                    return pt.portfolioBase100 !== null
                      ? `${formatDateIt(pt.date)} · Portafoglio: ${formatEur(
                          pt.portfolioValueEur || 0
                        )}`
                      : formatDateIt(pt.date);
                  }}
                  formatter={(value, name) => {
                    if (value === null || value === undefined) return ['—', String(name)];
                    const num = Number(value);
                    return [
                      `${formatNumber(num, 2)} (${formatPct(num - 100)})`,
                      String(name),
                    ];
                  }}
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #E2E8F0',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Line
                  type="monotone"
                  dataKey="portfolioBase100"
                  name="Portafoglio (EUR)"
                  stroke="#0F766E"
                  strokeWidth={2.5}
                  dot={hasPortfolioCurve ? false : { r: 4, fill: '#0F766E' }}
                  connectNulls={false}
                />
                <Line
                  type="monotone"
                  dataKey="sp500Base100"
                  name="S&P 500 (^GSPC)"
                  stroke="#1D4ED8"
                  strokeWidth={1.75}
                  strokeDasharray="4 3"
                  dot={false}
                  connectNulls
                />
                <Line
                  type="monotone"
                  dataKey="eurBenchBase100"
                  name={`Benchmark EUR (${eurBench})`}
                  stroke="#B45309"
                  strokeWidth={1.75}
                  dot={false}
                  connectNulls
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      {/* Tabella Confronto & Grafico Alpha */}
      <div className={`grid grid-cols-1 ${compact ? '' : 'lg:grid-cols-2'} gap-6`}>
        <section
          aria-label="Tabella confronto metriche"
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Confronto rendimento e rischio ({period === 'ALL' ? 'Tutto' : period})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Volatilità e Sharpe annualizzati (tasso risk-free EUR 2,5%) calcolati sulle chiusure
              disponibili
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-medium text-slate-500 uppercase tracking-wider">
                  <th className="py-2 pr-3">Serie</th>
                  <th className="py-2 px-2 text-right">Rend. %</th>
                  <th className="py-2 px-2 text-right">Volat. %</th>
                  <th className="py-2 px-2 text-right">Drawdown</th>
                  <th className="py-2 pl-2 text-right">Sharpe</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs tabular-nums">
                {reconstructed.comparisonRows.map((row) => (
                  <tr key={row.id}>
                    <td className="py-2.5 pr-3">
                      <p className="font-medium text-slate-900">{row.label}</p>
                      <p className="text-[11px] text-slate-500 font-mono">
                        {row.ticker} · {row.observations} gg
                      </p>
                    </td>
                    <td
                      className={`py-2.5 px-2 text-right font-mono font-medium ${
                        row.returnPct === null
                          ? 'text-slate-400'
                          : row.returnPct >= 0
                            ? 'text-emerald-700'
                            : 'text-red-700'
                      }`}
                    >
                      {row.returnPct !== null ? formatPct(row.returnPct) : '—'}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono text-slate-700">
                      {row.volatilityPct !== null
                        ? `${formatNumber(row.volatilityPct, 2)}%`
                        : '—'}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono text-red-700">
                      {row.maxDrawdownPct !== null
                        ? `${formatNumber(row.maxDrawdownPct, 2)}%`
                        : '—'}
                    </td>
                    <td className="py-2.5 pl-2 text-right font-mono text-slate-800">
                      {row.sharpeRatio !== null ? formatNumber(row.sharpeRatio, 2) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section
          aria-label="Differenziale di performance rispetto al benchmark"
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Differenziale di performance (Alpha cumulato)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Differenza in punti percentuali tra Portafoglio e Benchmark sullo stesso periodo
            </p>
          </div>

          {alphaPoints.length < 2 ? (
            <div className="h-52 flex items-center justify-center border border-dashed border-slate-200 rounded-lg px-4 text-center text-xs text-slate-500">
              Servono almeno 2 giorni di storico portafoglio per calcolare la curva dell&apos;Alpha
              rispetto ai benchmark.
            </div>
          ) : (
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={alphaPoints}
                  margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis
                    dataKey="dateLabel"
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    minTickGap={24}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    width={46}
                    tickFormatter={(v) => `${formatNumber(Number(v ?? 0), 1)}%`}
                  />
                  <ReferenceLine y={0} stroke="#64748B" strokeDasharray="3 3" />
                  <Tooltip
                    labelFormatter={(_, payload) => {
                      const pt = payload?.[0]?.payload as { date?: string } | undefined;
                      return pt?.date ? formatDateIt(pt.date) : '';
                    }}
                    formatter={(value, name) => [
                      value !== null && value !== undefined
                        ? `${formatPct(Number(value))}`
                        : '—',
                      String(name),
                    ]}
                    contentStyle={{
                      borderRadius: '8px',
                      border: '1px solid #E2E8F0',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Area
                    type="monotone"
                    dataKey="alphaVsSp500Pct"
                    name="Alpha vs ^GSPC"
                    stroke="#0F766E"
                    fill="#CCFBF1"
                    fillOpacity={0.5}
                    strokeWidth={2}
                    connectNulls
                  />
                  <Area
                    type="monotone"
                    dataKey="alphaVsEurBenchPct"
                    name={`Alpha vs ${eurBench}`}
                    stroke="#B45309"
                    fill="#FEF3C7"
                    fillOpacity={0.35}
                    strokeWidth={1.75}
                    connectNulls
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>

      {/* Allocazione multi-dimensione & P&L per posizione */}
      <div className={`grid grid-cols-1 ${compact ? '' : 'lg:grid-cols-2'} gap-6`}>
        <section
          aria-label="Allocazione portafoglio dettagliata"
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Allocazione portafoglio
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Esposizione corrente inclusa liquidità residua
              </p>
            </div>

            <div
              role="group"
              aria-label="Dimensione allocazione"
              className="inline-flex bg-slate-100 p-0.5 rounded-lg border border-slate-200 self-start sm:self-auto"
            >
              {ALLOC_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setAllocDim(opt.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    allocDim === opt.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
            <div className="h-52">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={allocationSlices}
                    dataKey="valueEur"
                    nameKey="label"
                    cx="50%"
                    cy="50%"
                    innerRadius={50}
                    outerRadius={76}
                    paddingAngle={2}
                    stroke="none"
                  >
                    {allocationSlices.map((entry) => (
                      <Cell key={entry.key} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(value) => formatEur(Number(value ?? 0))}
                    contentStyle={{
                      borderRadius: '8px',
                      border: '1px solid #E2E8F0',
                      fontSize: '12px',
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>

            <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
              {allocationSlices.map((slice) => (
                <div
                  key={slice.key}
                  className="flex items-center justify-between gap-2 text-xs tabular-nums"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: slice.color }}
                      aria-hidden="true"
                    />
                    <span className="text-slate-700 truncate">{slice.label}</span>
                  </div>
                  <span className="font-mono text-slate-900 shrink-0">
                    {formatNumber(slice.weightPct, 1)}%
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section
          aria-label="Profitto e perdita per posizione"
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              P&amp;L non realizzato per posizione (€)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Contributo economico di ciascuna posizione aperta rispetto al prezzo medio di carico
            </p>
          </div>

          {pnlBars.length === 0 ? (
            <div className="h-52 flex items-center justify-center border border-dashed border-slate-200 rounded-lg text-xs text-slate-500 text-center px-4">
              Nessuna posizione aperta al momento. Registra una prima operazione per analizzare i
              singoli contributi P&amp;L.
            </div>
          ) : (
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={pnlBars}
                  margin={{ top: 8, right: 12, left: 4, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis
                    dataKey="ticker"
                    tick={{ fontSize: 11, fill: '#475569' }}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    width={52}
                    tickFormatter={(v) => `${formatNumber(Number(v ?? 0), 0)}€`}
                  />
                  <ReferenceLine y={0} stroke="#64748B" />
                  <Tooltip
                    formatter={(value, _name, item) => {
                      const row = item?.payload as
                        | { unrealizedPnlPct?: number; name?: string }
                        | undefined;
                      const val = Number(value ?? 0);
                      const pctLabel =
                        row?.unrealizedPnlPct !== undefined
                          ? ` (${formatPct(row.unrealizedPnlPct)})`
                          : '';
                      return [`${formatEur(val, true)}${pctLabel}`, row?.name || 'P&L'];
                    }}
                    contentStyle={{
                      borderRadius: '8px',
                      border: '1px solid #E2E8F0',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="unrealizedPnlEur" radius={[4, 4, 0, 0]}>
                    {pnlBars.map((entry) => (
                      <Cell
                        key={entry.ticker}
                        fill={entry.unrealizedPnlEur >= 0 ? '#047857' : '#B91C1C'}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
