import {
  DashboardPresetId,
  DashboardWidgetConfig,
  DashboardWidgetId,
  DashboardWidgetSpan,
} from '../types/portfolio';

export interface DashboardWidgetDefinition {
  id: DashboardWidgetId;
  title: string;
  description: string;
  defaultSpan: DashboardWidgetSpan;
}

export const DASHBOARD_WIDGET_CATALOG: DashboardWidgetDefinition[] = [
  {
    id: 'GLOBAL_PORTFOLIO',
    title: 'Risultato Globale (Tradizionale + Cripto)',
    description: 'Patrimonio combinato dei due comparti separati da 100.000€ ciascuno, P&L netto e pesi.',
    defaultSpan: 'FULL',
  },
  {
    id: 'KPI_STRIP',
    title: 'Indicatori Principali',
    description: 'Valore totale, liquidità residua, P&L netto commissioni e numero posizioni.',
    defaultSpan: 'FULL',
  },
  {
    id: 'ALERTS',
    title: 'Allarmi di Portafoglio',
    description: 'Notifiche stop loss, superamento soglie di rischio e notizie critiche.',
    defaultSpan: 'FULL',
  },
  {
    id: 'BENCHMARKS',
    title: 'Benchmark & Cambi EUR',
    description: 'Andamento S&P 500, ETF UCITS EUR, cambi valuta e quadro macro sintetico.',
    defaultSpan: 'FULL',
  },
  {
    id: 'STRATEGY',
    title: 'Strategia & Novità',
    description: 'Cosa è cambiato dall’ultima apertura e suggerimenti prioritari BUY/SELL.',
    defaultSpan: 'FULL',
  },
  {
    id: 'PERFORMANCE_CHARTS',
    title: 'Grafici Storici & Allocazione',
    description: 'Storico ricostruito vs benchmark, alpha, pesi portafoglio e P&L posizioni.',
    defaultSpan: 'FULL',
  },
  {
    id: 'OPEN_POSITIONS',
    title: 'Posizioni Aperte',
    description: 'Riepilogo dei titoli attualmente in portafoglio con peso e P&L.',
    defaultSpan: 'HALF',
  },
  {
    id: 'RECENT_TRANSACTIONS',
    title: 'Ultime Operazioni',
    description: 'Ultimi movimenti di acquisto e vendita registrati sul conto virtuale.',
    defaultSpan: 'HALF',
  },
  {
    id: 'OPERATORS_REPORTS',
    title: 'Operatori 13F & Report 6 Mesi',
    description: 'Avanzamento del test a 6 mesi, ultimo report archiviato e copertura 13F/insider.',
    defaultSpan: 'HALF',
  },
  {
    id: 'RISK_RULES',
    title: 'Verifiche Regole di Rischio',
    description: 'Controllo automatico concentrazione titoli, settori, liquidità ed ETF.',
    defaultSpan: 'HALF',
  },
  {
    id: 'NEWS_EVENTS',
    title: 'Notizie & Calendario Eventi',
    description: 'Notizie finanziarie ad alto impatto e prossimi appuntamenti macro in calendario.',
    defaultSpan: 'FULL',
  },
];

const VALID_WIDGET_IDS = new Set<DashboardWidgetId>(
  DASHBOARD_WIDGET_CATALOG.map((item) => item.id)
);

export const DASHBOARD_WIDGET_MAP: Record<DashboardWidgetId, DashboardWidgetDefinition> =
  DASHBOARD_WIDGET_CATALOG.reduce(
    (acc, item) => {
      acc[item.id] = item;
      return acc;
    },
    {} as Record<DashboardWidgetId, DashboardWidgetDefinition>
  );

export const DASHBOARD_PRESET_LABELS: Record<DashboardPresetId, string> = {
  DEFAULT: 'Standard Completo',
  OPERATIVE: 'Sala Operativa',
  ANALYST: 'Analisi & Report',
  CUSTOM: 'Personalizzato',
};

const PRESET_TEMPLATES: Record<Exclude<DashboardPresetId, 'CUSTOM'>, DashboardWidgetConfig[]> = {
  DEFAULT: [
    { id: 'GLOBAL_PORTFOLIO', span: 'FULL', visible: true },
    { id: 'ALERTS', span: 'FULL', visible: true },
    { id: 'KPI_STRIP', span: 'FULL', visible: true },
    { id: 'BENCHMARKS', span: 'FULL', visible: true },
    { id: 'STRATEGY', span: 'FULL', visible: true },
    { id: 'RISK_RULES', span: 'HALF', visible: true },
    { id: 'OPERATORS_REPORTS', span: 'HALF', visible: true },
    { id: 'PERFORMANCE_CHARTS', span: 'FULL', visible: true },
    { id: 'OPEN_POSITIONS', span: 'HALF', visible: true },
    { id: 'RECENT_TRANSACTIONS', span: 'HALF', visible: true },
    { id: 'NEWS_EVENTS', span: 'FULL', visible: true },
  ],
  OPERATIVE: [
    { id: 'GLOBAL_PORTFOLIO', span: 'FULL', visible: true },
    { id: 'KPI_STRIP', span: 'FULL', visible: true },
    { id: 'ALERTS', span: 'HALF', visible: true },
    { id: 'STRATEGY', span: 'HALF', visible: true },
    { id: 'OPEN_POSITIONS', span: 'HALF', visible: true },
    { id: 'RECENT_TRANSACTIONS', span: 'HALF', visible: true },
    { id: 'RISK_RULES', span: 'HALF', visible: true },
    { id: 'OPERATORS_REPORTS', span: 'HALF', visible: true },
    { id: 'BENCHMARKS', span: 'FULL', visible: true },
    { id: 'PERFORMANCE_CHARTS', span: 'FULL', visible: true },
    { id: 'NEWS_EVENTS', span: 'FULL', visible: true },
  ],
  ANALYST: [
    { id: 'GLOBAL_PORTFOLIO', span: 'FULL', visible: true },
    { id: 'BENCHMARKS', span: 'FULL', visible: true },
    { id: 'PERFORMANCE_CHARTS', span: 'FULL', visible: true },
    { id: 'OPERATORS_REPORTS', span: 'HALF', visible: true },
    { id: 'NEWS_EVENTS', span: 'HALF', visible: true },
    { id: 'STRATEGY', span: 'FULL', visible: true },
    { id: 'KPI_STRIP', span: 'FULL', visible: true },
    { id: 'OPEN_POSITIONS', span: 'HALF', visible: true },
    { id: 'RISK_RULES', span: 'HALF', visible: true },
    { id: 'ALERTS', span: 'HALF', visible: true },
    { id: 'RECENT_TRANSACTIONS', span: 'HALF', visible: true },
  ],
};

export function getDashboardPresetWidgets(
  preset: Exclude<DashboardPresetId, 'CUSTOM'>
): DashboardWidgetConfig[] {
  return PRESET_TEMPLATES[preset].map((w) => ({ ...w }));
}

export function sanitizeDashboardWidgets(
  input: Array<{ id?: unknown; span?: unknown; visible?: unknown }> | null | undefined
): DashboardWidgetConfig[] {
  if (!Array.isArray(input) || input.length === 0) {
    return getDashboardPresetWidgets('DEFAULT');
  }

  const seen = new Set<DashboardWidgetId>();
  const cleaned: DashboardWidgetConfig[] = [];

  for (const raw of input) {
    const id = typeof raw?.id === 'string' ? (raw.id as DashboardWidgetId) : null;
    if (!id || !VALID_WIDGET_IDS.has(id) || seen.has(id)) continue;
    seen.add(id);

    const span: DashboardWidgetSpan =
      raw?.span === 'HALF' || raw?.span === 'FULL'
        ? raw.span
        : DASHBOARD_WIDGET_MAP[id].defaultSpan;

    const visible = typeof raw?.visible === 'boolean' ? raw.visible : true;
    cleaned.push({ id, span, visible });
    if (cleaned.length >= 16) break;
  }

  for (const def of DASHBOARD_WIDGET_CATALOG) {
    if (!seen.has(def.id) && cleaned.length < 16) {
      const missingWidget: DashboardWidgetConfig = {
        id: def.id,
        span: def.defaultSpan,
        visible: true,
      };
      if (def.id === 'GLOBAL_PORTFOLIO') {
        cleaned.unshift(missingWidget);
      } else {
        cleaned.push(missingWidget);
      }
    }
  }

  return cleaned;
}

export function reorderWidgetsById(
  widgets: DashboardWidgetConfig[],
  draggedId: DashboardWidgetId,
  targetId: DashboardWidgetId
): DashboardWidgetConfig[] {
  if (draggedId === targetId) return widgets;
  const fromIdx = widgets.findIndex((w) => w.id === draggedId);
  const toIdx = widgets.findIndex((w) => w.id === targetId);
  if (fromIdx === -1 || toIdx === -1) return widgets;

  const next = [...widgets];
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);
  return next;
}

export function moveVisibleWidgetStep(
  widgets: DashboardWidgetConfig[],
  widgetId: DashboardWidgetId,
  direction: -1 | 1
): DashboardWidgetConfig[] {
  const visibleIds = widgets.filter((w) => w.visible).map((w) => w.id);
  const visibleIdx = visibleIds.indexOf(widgetId);
  const targetVisibleIdx = visibleIdx + direction;
  if (visibleIdx === -1 || targetVisibleIdx < 0 || targetVisibleIdx >= visibleIds.length) {
    return widgets;
  }
  const targetId = visibleIds[targetVisibleIdx];
  return reorderWidgetsById(widgets, widgetId, targetId);
}
