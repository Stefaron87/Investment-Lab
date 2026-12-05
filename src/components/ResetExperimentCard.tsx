import React, { useEffect, useState } from 'react';
import { AlertTriangle, Check, Download, RotateCcw, Trash2 } from 'lucide-react';
import { formatEur, getTodayIsoDate } from '../lib/portfolioEngine';
import { ResetTargetScope, UnifiedResetOptions } from '../services/firestoreReset';
import { CryptoPortfolioSettings } from '../types/crypto';
import { PortfolioSettings } from '../types/portfolio';

interface ResetExperimentCardProps {
  defaultScope: ResetTargetScope;
  titoliSettings: PortfolioSettings;
  cryptoSettings: CryptoPortfolioSettings;
  onDownloadBackup: (target: ResetTargetScope) => void;
  onConfirmReset: (options: Omit<UnifiedResetOptions, 'userId'>) => Promise<void>;
}

const SCOPE_OPTIONS: Array<{ id: ResetTargetScope; label: string }> = [
  { id: 'titoli', label: 'Solo Titoli' },
  { id: 'crypto', label: 'Solo Crypto' },
  { id: 'both', label: 'Entrambi' },
];

export const ResetExperimentCard: React.FC<ResetExperimentCardProps> = ({
  defaultScope,
  titoliSettings,
  cryptoSettings,
  onDownloadBackup,
  onConfirmReset,
}) => {
  const [target, setTarget] = useState<ResetTargetScope>(defaultScope);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [titoliCap, setTitoliCap] = useState(String(titoliSettings.initialCapital));
  const [titoliStart, setTitoliStart] = useState(getTodayIsoDate());
  const [cryptoCap, setCryptoCap] = useState(String(cryptoSettings.initialCapital));
  const [cryptoStart, setCryptoStart] = useState(getTodayIsoDate());
  const [includeCacheOnly, setIncludeCacheOnly] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [backupDownloaded, setBackupDownloaded] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setTitoliCap(String(titoliSettings.initialCapital));
  }, [titoliSettings.initialCapital]);

  useEffect(() => {
    setCryptoCap(String(cryptoSettings.initialCapital));
  }, [cryptoSettings.initialCapital]);

  const includesTitoli = target === 'titoli' || target === 'both';
  const includesCrypto = target === 'crypto' || target === 'both';
  const confirmationValid = confirmText.trim().toUpperCase() === 'AZZERA';

  const handleOpenPanel = () => {
    setTitoliCap(String(titoliSettings.initialCapital));
    setTitoliStart(getTodayIsoDate());
    setCryptoCap(String(cryptoSettings.initialCapital));
    setCryptoStart(getTodayIsoDate());
    setConfirmText('');
    setIncludeCacheOnly(false);
    setBackupDownloaded(false);
    setErrorMsg(null);
    setSuccessMsg(null);
    setConfirmOpen(true);
  };

  const handleBackup = () => {
    onDownloadBackup(target);
    setBackupDownloaded(true);
  };

  const handleExecuteReset = async () => {
    if (resetting || !confirmationValid) return;

    const parsedTitoliCap = parseFloat(titoliCap.replace(',', '.'));
    const parsedCryptoCap = parseFloat(cryptoCap.replace(',', '.'));

    if (includesTitoli && (!Number.isFinite(parsedTitoliCap) || parsedTitoliCap < 0)) {
      setErrorMsg('Inserisci un capitale iniziale Titoli valido (maggiore o uguale a 0).');
      return;
    }
    if (includesCrypto && (!Number.isFinite(parsedCryptoCap) || parsedCryptoCap < 0)) {
      setErrorMsg('Inserisci un capitale iniziale Crypto valido (maggiore o uguale a 0).');
      return;
    }

    setResetting(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      await onConfirmReset({
        target,
        newTitoliCapital: includesTitoli ? parsedTitoliCap : undefined,
        newTitoliStartDate: includesTitoli ? titoliStart || getTodayIsoDate() : undefined,
        newCryptoCapital: includesCrypto ? parsedCryptoCap : undefined,
        newCryptoStartDate: includesCrypto ? cryptoStart || getTodayIsoDate() : undefined,
        includeCacheOnly,
      });

      setConfirmOpen(false);
      setConfirmText('');
      const scopeLabel =
        target === 'both'
          ? 'Portafogli Titoli e Crypto'
          : target === 'crypto'
            ? 'Portafoglio Crypto'
            : 'Portafoglio Titoli';
      setSuccessMsg(
        `${scopeLabel} azzerato con successo. Cataloghi, commissioni, regole di rischio e account Google sono stati mantenuti.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Errore durante l’azzeramento dei dati.'
      );
    } finally {
      setResetting(false);
    }
  };

  return (
    <section className="bg-white border border-red-200 rounded-xl p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-red-700">
            <RotateCcw className="w-4 h-4 shrink-0" />
            <h2 className="text-sm font-semibold text-slate-900">
              Azzera e ricomincia l&rsquo;esperimento
            </h2>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Scegli se azzerare solo il comparto <strong>Titoli</strong>, solo{' '}
            <strong>Crypto</strong> oppure <strong>Entrambi</strong>, scegliendo nuovo capitale
            iniziale e nuova data di inizio. Cataloghi prodotti, commissioni/spread, regole di
            rischio e account Google vengono sempre preservati.
          </p>
        </div>
      </div>

      {/* Selettore comparto */}
      <div className="grid grid-cols-3 gap-2 p-1 bg-slate-100 rounded-lg">
        {SCOPE_OPTIONS.map((opt) => {
          const active = target === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              disabled={resetting}
              onClick={() => {
                setTarget(opt.id);
                setErrorMsg(null);
              }}
              className={`py-2 px-2 text-xs font-medium rounded-md transition-colors ${
                active
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {!confirmOpen && (
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <button
            type="button"
            onClick={handleBackup}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors min-h-[40px]"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Scarica backup JSON</span>
          </button>

          <button
            type="button"
            onClick={handleOpenPanel}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 transition-colors min-h-[40px]"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Configura azzeramento</span>
          </button>
        </div>
      )}

      {backupDownloaded && !confirmOpen && (
        <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 flex items-center gap-2">
          <Check className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>Backup JSON esportato sul dispositivo.</span>
        </div>
      )}

      {successMsg && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800 flex items-start gap-2">
          <Check className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{successMsg}</span>
        </div>
      )}

      {confirmOpen && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-lg space-y-4">
          <div className="flex items-start gap-2 text-xs text-red-900">
            <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold">
                Conferma azzeramento:{' '}
                {target === 'both'
                  ? 'Titoli + Crypto'
                  : target === 'crypto'
                    ? 'Solo portafoglio Crypto'
                    : 'Solo portafoglio Titoli'}
              </p>
              <p className="text-red-800">
                Verranno eliminate operazioni e decisioni/report operativi del comparto selezionato.
                L&rsquo;altro comparto, i cataloghi, le impostazioni e l&rsquo;account restano intatti.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 p-3 bg-white border border-red-200 rounded-lg">
            <span className="text-xs text-slate-700">
              Consigliato prima di procedere: salva una copia locale dei dati.
            </span>
            <button
              type="button"
              onClick={handleBackup}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{backupDownloaded ? 'Backup scaricato (riscarica)' : 'Scarica backup JSON'}</span>
            </button>
          </div>

          {includesTitoli && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="min-w-0 w-full">
                <label className="block text-slate-800 font-medium mb-1">
                  Nuovo capitale Titoli (EUR · attuale {formatEur(titoliSettings.initialCapital)})
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={titoliCap}
                  onChange={(e) => setTitoliCap(e.target.value)}
                  className="w-full min-w-0 max-w-full box-border h-[42px] px-3 text-base sm:text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg"
                />
              </div>
              <div className="min-w-0 w-full">
                <label className="block text-slate-800 font-medium mb-1">
                  Nuova data inizio Titoli
                </label>
                <input
                  type="date"
                  value={titoliStart}
                  onChange={(e) => setTitoliStart(e.target.value)}
                  className="block w-full min-w-0 max-w-full box-border appearance-none h-[42px] px-3 text-base sm:text-sm font-mono bg-white border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          )}

          {includesCrypto && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="min-w-0 w-full">
                <label className="block text-slate-800 font-medium mb-1">
                  Nuovo capitale Crypto (EUR · attuale {formatEur(cryptoSettings.initialCapital)})
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={cryptoCap}
                  onChange={(e) => setCryptoCap(e.target.value)}
                  className="w-full min-w-0 max-w-full box-border h-[42px] px-3 text-base sm:text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg"
                />
              </div>
              <div className="min-w-0 w-full">
                <label className="block text-slate-800 font-medium mb-1">
                  Nuova data inizio Crypto
                </label>
                <input
                  type="date"
                  value={cryptoStart}
                  onChange={(e) => setCryptoStart(e.target.value)}
                  className="block w-full min-w-0 max-w-full box-border appearance-none h-[42px] px-3 text-base sm:text-sm font-mono bg-white border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          )}

          <label className="flex items-start gap-2 text-xs text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={includeCacheOnly}
              onChange={(e) => setIncludeCacheOnly(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-red-600 focus:ring-red-500"
            />
            <span>
              Svuota anche cache quotazioni, storici e notizie del comparto scelto (mantiene sempre
              catalogo, impostazioni e account)
            </span>
          </label>

          <div className="min-w-0 w-full">
            <label className="block text-xs font-medium text-red-900 mb-1">
              Conferma scritta: digita <span className="font-mono font-bold">AZZERA</span> per
              abilitare il pulsante
            </label>
            <input
              type="text"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder="Scrivi AZZERA"
              autoComplete="off"
              className="w-full min-w-0 max-w-full box-border h-[42px] px-3 text-base sm:text-sm font-mono bg-white border border-red-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600"
            />
          </div>

          {errorMsg && (
            <div className="p-2.5 bg-white border border-red-300 rounded text-xs text-red-800">
              {errorMsg}
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={resetting}
              onClick={() => {
                setConfirmOpen(false);
                setConfirmText('');
                setErrorMsg(null);
              }}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 min-h-[40px]"
            >
              Annulla
            </button>
            <button
              type="button"
              disabled={resetting || !confirmationValid}
              onClick={handleExecuteReset}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-50 min-h-[40px]"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{resetting ? 'Azzeramento in corso...' : 'Conferma azzeramento'}</span>
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
