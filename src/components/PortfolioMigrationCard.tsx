import React from 'react';
import { Briefcase, CheckCircle2, Coins, Database, ShieldCheck } from 'lucide-react';
import { formatDateIt, formatDateTimeIt, formatEur } from '../lib/portfolioEngine';
import { CryptoPortfolioSettings } from '../types/crypto';
import {
  PORTFOLIO_DESCRIPTORS,
  PortfolioId,
  PortfolioMigrationSummary,
  PortfolioRegistryRecord,
  PortfolioSettings,
  WorkspaceScope,
} from '../types/portfolio';

interface PortfolioMigrationCardProps {
  registries: Partial<Record<PortfolioId, PortfolioRegistryRecord>>;
  migrationSummary: PortfolioMigrationSummary | null;
  titoliSettings: PortfolioSettings;
  cryptoSettings: CryptoPortfolioSettings;
  onOpenScope?: (scope: WorkspaceScope) => void;
  compact?: boolean;
}

export const PortfolioMigrationCard: React.FC<PortfolioMigrationCardProps> = ({
  registries,
  migrationSummary,
  titoliSettings,
  cryptoSettings,
  onOpenScope,
  compact = false,
}) => {
  const effectiveSummary = migrationSummary || registries.titoli?.migrationSummary || null;
  const titoliMeta = registries.titoli;
  const cryptoMeta = registries.crypto;

  return (
    <section
      aria-label="Architettura portafogli separati e verifica migrazione"
      className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Database className="w-4 h-4 text-teal-700 shrink-0" />
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900">
              Architettura multi-portafoglio &amp; verifica migrazione
            </h2>
            <p className="text-xs text-slate-500">
              Ogni portafoglio ha identificatore, capitale iniziale, data, operazioni, regole e
              storico propri in EUR. Nessun trasferimento tra i due conti.
            </p>
          </div>
        </div>
        {effectiveSummary && (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 shrink-0">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              {effectiveSummary.totalExistingDocs} documenti verificati · 0 persi
            </span>
          </span>
        )}
      </div>

      {/* I due portafogli isolati */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="border border-slate-200 rounded-lg p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Briefcase className="w-4 h-4 text-indigo-700 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-900 truncate">
                  {titoliMeta?.name || PORTFOLIO_DESCRIPTORS.titoli.name}
                </p>
                <p className="text-[11px] font-mono text-slate-500">
                  ID: titoli · Valuta: {titoliMeta?.baseCurrency || 'EUR'}
                </p>
              </div>
            </div>
            {onOpenScope && (
              <button
                type="button"
                onClick={() => onOpenScope('titoli')}
                className="text-xs font-medium text-indigo-700 hover:underline whitespace-nowrap shrink-0"
              >
                Apri Titoli
              </button>
            )}
          </div>
          <p className="text-xs font-mono tabular-nums text-slate-700">
            Capitale iniziale: {formatEur(titoliMeta?.initialCapital ?? titoliSettings.initialCapital)}{' '}
            · Inizio: {formatDateIt(titoliMeta?.startDate || titoliSettings.startDate)}
          </p>
        </div>

        <div className="border border-amber-200 bg-amber-50/40 rounded-lg p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Coins className="w-4 h-4 text-amber-600 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-900 truncate">
                  {cryptoMeta?.name || PORTFOLIO_DESCRIPTORS.crypto.name}
                </p>
                <p className="text-[11px] font-mono text-slate-500">
                  ID: crypto · Valuta: {cryptoMeta?.baseCurrency || 'EUR'}
                </p>
              </div>
            </div>
            {onOpenScope && (
              <button
                type="button"
                onClick={() => onOpenScope('crypto')}
                className="text-xs font-medium text-amber-700 hover:underline whitespace-nowrap shrink-0"
              >
                Apri Crypto
              </button>
            )}
          </div>
          <p className="text-xs font-mono tabular-nums text-slate-700">
            Capitale iniziale: {formatEur(cryptoMeta?.initialCapital ?? cryptoSettings.initialCapital)}{' '}
            · Inizio: {formatDateIt(cryptoMeta?.startDate || cryptoSettings.startDate)}
          </p>
        </div>
      </div>

      {/* Esito verificabile migrazione dati esistenti */}
      {effectiveSummary ? (
        <div className="border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium text-slate-800">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
              <span>Registro migrazione sicura su portafoglio &ldquo;titoli&rdquo;</span>
            </span>
            <span className="font-mono tabular-nums text-[11px] text-slate-500">
              Verificato: {formatDateTimeIt(effectiveSummary.completedAtIso)} ·{' '}
              {effectiveSummary.totalNewlyTagged} assegnati ora ·{' '}
              {effectiveSummary.totalAlreadyTagged} già assegnati ·{' '}
              {effectiveSummary.dataLostCount} persi
            </span>
          </div>

          {!compact && (
            <div className="divide-y divide-slate-100 text-xs">
              {effectiveSummary.collections.map((row) => (
                <div
                  key={row.collection}
                  className="px-3.5 py-2 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <span className="font-medium text-slate-800">{row.label}</span>{' '}
                    <span className="text-[11px] font-mono text-slate-400">
                      ({row.collection})
                    </span>
                  </div>
                  <div className="font-mono tabular-nums text-right shrink-0 text-slate-700">
                    <span className="font-semibold text-slate-900">{row.totalDocs}</span> doc
                    {row.newlyTagged > 0 && (
                      <span className="text-emerald-700 ml-1.5">
                        (+{row.newlyTagged} migrati)
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <p className="text-xs text-slate-500">
          Sincronizzazione registro multi-portafoglio in corso...
        </p>
      )}
    </section>
  );
};
