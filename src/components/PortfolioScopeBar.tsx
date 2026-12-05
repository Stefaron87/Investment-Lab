import React from 'react';
import { Briefcase, Coins, Globe2 } from 'lucide-react';
import { formatEur } from '../lib/portfolioEngine';
import { WorkspaceScope } from '../types/portfolio';

interface PortfolioScopeBarProps {
  scope: WorkspaceScope;
  onSelectScope: (scope: WorkspaceScope) => void;
  titoliValueEur: number;
  cryptoValueEur: number;
  globalValueEur: number;
}

export const PortfolioScopeBar: React.FC<PortfolioScopeBarProps> = ({
  scope,
  onSelectScope,
  titoliValueEur,
  cryptoValueEur,
  globalValueEur,
}) => {
  const items: Array<{
    id: WorkspaceScope;
    label: string;
    valueEur: number;
    icon: React.ComponentType<{ className?: string }>;
    activeClass: string;
    iconClass: string;
  }> = [
    {
      id: 'global',
      label: 'Dashboard globale',
      valueEur: globalValueEur,
      icon: Globe2,
      activeClass: 'bg-teal-700 text-white shadow-sm',
      iconClass: 'text-teal-700',
    },
    {
      id: 'titoli',
      label: 'Titoli',
      valueEur: titoliValueEur,
      icon: Briefcase,
      activeClass: 'bg-indigo-700 text-white shadow-sm',
      iconClass: 'text-indigo-700',
    },
    {
      id: 'crypto',
      label: 'Crypto',
      valueEur: cryptoValueEur,
      icon: Coins,
      activeClass: 'bg-amber-600 text-white shadow-sm',
      iconClass: 'text-amber-600',
    },
  ];

  return (
    <div
      role="region"
      aria-label="Selettore portafogli separati"
      className="bg-white border-b border-slate-200 px-3 sm:px-6 lg:px-8 py-2 w-full max-w-full overflow-x-clip"
    >
      <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
        <div
          role="tablist"
          aria-label="Ambito portafoglio"
          className="grid grid-cols-3 sm:inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-full sm:w-auto min-w-0"
        >
          {items.map((item) => {
            const Icon = item.icon;
            const active = scope === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onSelectScope(item.id)}
                className={`flex items-center justify-center sm:justify-start gap-1.5 px-2.5 sm:px-3.5 py-2 text-xs font-semibold rounded-md transition-colors min-h-[40px] min-w-0 ${
                  active
                    ? item.activeClass
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                }`}
              >
                <Icon
                  className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-white' : item.iconClass}`}
                />
                <span className="truncate">{item.label}</span>
                <span
                  className={`hidden md:inline font-mono tabular-nums text-[11px] font-medium ml-0.5 shrink-0 ${
                    active ? 'text-white/90' : 'text-slate-500'
                  }`}
                >
                  {formatEur(item.valueEur)}
                </span>
              </button>
            );
          })}
        </div>

        <p className="hidden xl:block text-[11px] text-slate-500 whitespace-nowrap shrink-0">
          Conti virtuali separati (<span className="font-mono">titoli</span> ·{' '}
          <span className="font-mono">crypto</span>) — nessun trasferimento incrociato
        </p>
      </div>
    </div>
  );
};
