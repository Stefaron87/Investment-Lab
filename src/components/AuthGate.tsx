import React, { useCallback, useEffect, useState } from 'react';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  getRedirectResult,
  inMemoryPersistence,
  setPersistence,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  User,
} from 'firebase/auth';
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  Lock,
  LogIn,
  LogOut,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import {
  auth,
  AUTHORIZED_OWNER_EMAIL,
  checkCurrentDomainAuthorized,
  FIREBASE_PROJECT_ID,
  googleProvider,
} from '../lib/firebase';
import { useTheme } from '../lib/theme';

interface AuthGateProps {
  user: User | null;
  authLoading: boolean;
}

function getAuthEnvironment() {
  if (typeof window === 'undefined') {
    return { isInIframe: false, isStandaloneIOS: false, hostname: '' };
  }
  let isInIframe = false;
  try {
    isInIframe = window.self !== window.top;
  } catch {
    isInIframe = true;
  }
  const ua = window.navigator.userAgent || '';
  const isIOS = /iPhone|iPad|iPod/i.test(ua);
  const isStandalone =
    Boolean((window.navigator as { standalone?: boolean }).standalone) ||
    window.matchMedia?.('(display-mode: standalone)').matches;

  return {
    isInIframe,
    isStandaloneIOS: isIOS && isStandalone,
    hostname: window.location.hostname || '',
  };
}

const REDIRECT_PENDING_STORAGE_KEY = 'il_auth_redirect_pending_at';
const REDIRECT_PENDING_TTL_MS = 2 * 60 * 1000;

function readRedirectPendingFlag(): boolean {
  try {
    const raw = window.localStorage.getItem(REDIRECT_PENDING_STORAGE_KEY);
    if (!raw) return false;
    const ts = Number(raw);
    return Number.isFinite(ts) && Date.now() - ts < REDIRECT_PENDING_TTL_MS;
  } catch {
    return false;
  }
}

function setRedirectPendingFlag(active: boolean) {
  try {
    if (active) {
      window.localStorage.setItem(REDIRECT_PENDING_STORAGE_KEY, String(Date.now()));
    } else {
      window.localStorage.removeItem(REDIRECT_PENDING_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export const AuthGate: React.FC<AuthGateProps> = ({ user, authLoading }) => {
  const { isDark, toggleTheme } = useTheme();
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [showStandaloneFallback, setShowStandaloneFallback] = useState(false);
  const [domainStatus, setDomainStatus] = useState<{
    checked: boolean;
    authorized: boolean;
    hostname: string;
  }>({
    checked: false,
    authorized: true,
    hostname: typeof window !== 'undefined' ? window.location.hostname : '',
  });
  const [checkingDomain, setCheckingDomain] = useState(false);
  const [copiedDomain, setCopiedDomain] = useState(false);

  const authEnv = getAuthEnvironment();

  const verifyDomain = useCallback(async () => {
    setCheckingDomain(true);
    try {
      const result = await checkCurrentDomainAuthorized();
      setDomainStatus(result);
    } finally {
      setCheckingDomain(false);
    }
  }, []);

  useEffect(() => {
    void verifyDomain();

    let cancelled = false;
    const wasRedirectPending = readRedirectPendingFlag();
    getRedirectResult(auth, browserPopupRedirectResolver)
      .then((cred) => {
        if (cancelled) return;
        setRedirectPendingFlag(false);
        if (!cred && wasRedirectPending && !auth.currentUser) {
          setShowStandaloneFallback(true);
          setAuthError(
            'iOS Schermata Home ha isolato i cookie/sessione durante il redirect di ritorno da Google. Usa il pulsante "Accedi con Google" qui sotto (modalità finestra) oppure disattiva temporaneamente "Impedisci tracking cross-site" in Impostazioni → Safari.'
          );
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setRedirectPendingFlag(false);
        const code = (err as { code?: string })?.code || '';
        const msg = err instanceof Error ? err.message : 'Accesso non riuscito.';
        if (code === 'auth/unauthorized-domain') {
          setDomainStatus((prev) => ({ ...prev, checked: true, authorized: false }));
        } else if (
          code === 'auth/missing-initial-state' ||
          msg.toLowerCase().includes('missing initial state')
        ) {
          setShowStandaloneFallback(true);
          setAuthError(
            'La sessione di redirect è stata isolata da iOS in modalità Schermata Home. Riprova con il pulsante "Accedi con Google" (finestra popup) o apri prima da Safari.'
          );
        } else if (code) {
          setAuthError(`Errore di autenticazione: ${msg}`);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [verifyDomain]);

  const handleCopyDomain = async () => {
    if (!domainStatus.hostname) return;
    try {
      await navigator.clipboard.writeText(domainStatus.hostname);
      setCopiedDomain(true);
      window.setTimeout(() => setCopiedDomain(false), 2000);
    } catch {
      // Clipboard API non disponibile in alcuni contesti
    }
  };

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setAuthError(null);
    setRedirectPendingFlag(false);
    const { isStandaloneIOS } = getAuthEnvironment();

    try {
      try {
        await setPersistence(auth, browserLocalPersistence);
      } catch {
        // Mantiene la catena di persistenza configurata su initializeAuth
      }
      await signInWithPopup(auth, googleProvider, browserPopupRedirectResolver);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      const msg = err instanceof Error ? err.message : 'Accesso non riuscito.';

      if (code === 'auth/internal-error' || msg.includes('DB_TIMEOUT')) {
        try {
          try {
            await setPersistence(auth, browserLocalPersistence);
          } catch {
            await setPersistence(auth, inMemoryPersistence);
          }
          await signInWithPopup(auth, googleProvider, browserPopupRedirectResolver);
          return;
        } catch (retryErr) {
          const retryCode = (retryErr as { code?: string })?.code || '';
          const retryMsg =
            retryErr instanceof Error ? retryErr.message : 'Accesso non riuscito.';
          if (retryCode === 'auth/unauthorized-domain') {
            setDomainStatus((prev) => ({ ...prev, checked: true, authorized: false }));
            setAuthError(
              `Dominio non autorizzato su Firebase (${domainStatus.hostname}). Aggiungilo nei domini autorizzati di Firebase Console.`
            );
          } else {
            if (isStandaloneIOS) setShowStandaloneFallback(true);
            setAuthError(`Errore di autenticazione: ${retryMsg}`);
          }
          return;
        }
      }

      if (code === 'auth/unauthorized-domain' || msg.includes('unauthorized-domain')) {
        setDomainStatus((prev) => ({ ...prev, checked: true, authorized: false }));
        setAuthError(
          `Il dominio "${domainStatus.hostname}" non è autorizzato su Firebase Authentication: per questo il popup Google/Firebase mostra "The requested action is invalid".`
        );
      } else if (code === 'auth/popup-closed-by-user' || msg.includes('popup-closed-by-user')) {
        if (isStandaloneIOS) {
          setShowStandaloneFallback(true);
          setAuthError(
            'Finestra di accesso chiusa prima del completamento. Su iPhone/iPad in Schermata Home assicurati di completare il login nella finestra popup o prova le opzioni alternative sotto.'
          );
        } else {
          setAuthError('Accesso annullato: la finestra di login è stata chiusa.');
        }
      } else if (code === 'auth/cancelled-popup-request') {
        setAuthError('Richiesta di accesso interrotta: riprova cliccando "Accedi con Google".');
      } else if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment' ||
        msg.includes('popup-blocked')
      ) {
        if (isStandaloneIOS) {
          setShowStandaloneFallback(true);
          setAuthError(
            'iOS Schermata Home ha bloccato la finestra popup di Google. Consenti i popup nelle impostazioni di Safari oppure usa l’accesso alternativo qui sotto.'
          );
        } else {
          setAuthError(
            'Il browser ha bloccato il popup di accesso Google. Consenti i popup per questo sito e riprova.'
          );
        }
      } else if (code === 'auth/web-storage-unsupported') {
        if (isStandaloneIOS) setShowStandaloneFallback(true);
        setAuthError(
          'Il browser sta bloccando lo storage o i cookie necessari per il login. Disattiva il blocco cookie di terze parti o apri il sito direttamente in Safari.'
        );
      } else {
        if (isStandaloneIOS) setShowStandaloneFallback(true);
        setAuthError(`Errore di autenticazione: ${msg}`);
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleRedirectFallback = async () => {
    setSigningIn(true);
    setAuthError(null);
    setRedirectPendingFlag(true);
    try {
      await signInWithRedirect(auth, googleProvider, browserPopupRedirectResolver);
    } catch (err) {
      setRedirectPendingFlag(false);
      const msg = err instanceof Error ? err.message : 'Redirect non riuscito.';
      setAuthError(`Errore redirect: ${msg}`);
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  if (authLoading) {
    return (
      <div className="ipad-standalone-shell min-h-screen md:min-h-0 md:h-full md:overflow-y-auto bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-8 space-y-4">
          <div className="h-5 w-36 bg-slate-200 rounded animate-pulse" />
          <div className="h-4 w-64 bg-slate-100 rounded animate-pulse" />
          <div className="h-10 w-full bg-slate-200 rounded-lg animate-pulse" />
        </div>
      </div>
    );
  }

  // Signed in, but not the authorized owner account
  if (user && (user.email !== AUTHORIZED_OWNER_EMAIL || !user.emailVerified)) {
    return (
      <div className="ipad-standalone-shell min-h-screen md:min-h-0 md:h-full md:overflow-y-auto bg-slate-50 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-5">
          <div className="flex items-center gap-3 text-red-700">
            <Lock className="w-5 h-5 shrink-0" />
            <h1 className="text-xl font-semibold text-slate-900">Accesso riservato</h1>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">
            L'account connesso (<span className="font-mono text-slate-900">{user.email}</span>) non
            è autorizzato ad accedere a questo portafoglio virtuale. Le regole di sicurezza di
            Firestore consentono l'accesso esclusivamente a{' '}
            <span className="font-mono text-slate-900">{AUTHORIZED_OWNER_EMAIL}</span>.
          </p>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors min-h-[44px]"
          >
            <LogOut className="w-4 h-4" />
            <span>Disconnetti e cambia account</span>
          </button>
        </div>
      </div>
    );
  }

  const firebaseAuthSettingsUrl = `https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/authentication/settings`;
  const showUnauthorizedDomainWarning = domainStatus.checked && !domainStatus.authorized;

  return (
    <div className="ipad-standalone-shell min-h-screen md:min-h-0 md:h-full md:overflow-y-auto bg-slate-50 flex flex-col justify-between p-4 sm:p-8">
      <header className="max-w-5xl w-full mx-auto flex items-center justify-between py-2">
        <div className="flex items-center gap-2.5">
          <img
            src="/assets/aistudio/IMG_0117_58f8571d.jpeg"
            alt="Investment Lab"
            className="w-8 h-8 rounded-lg object-cover shrink-0 border border-slate-200"
          />
          <span className="text-lg font-semibold tracking-tight text-slate-900 whitespace-nowrap">
            Investment Lab
          </span>
        </div>
        <div className="flex items-center gap-2.5">
          <span className="text-xs text-slate-500">Paper Trading · EUR</span>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? 'Passa a tema chiaro' : 'Passa a tema scuro'}
            title={isDark ? 'Passa a tema chiaro' : 'Passa a tema scuro'}
            className="inline-flex items-center justify-center w-9 h-9 text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      <main className="max-w-md w-full mx-auto my-auto py-8">
        <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
          <div className="space-y-2">
            <p className="text-xs font-medium text-teal-700">Accesso privato</p>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 text-balance">
              Il tuo laboratorio di portafoglio virtuale
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Gestisci il capitale virtuale da 100.000 €, registra manualmente le operazioni e
              monitora posizioni, prezzi medi e regole di rischio in euro.
            </p>
          </div>

          <div className="border-t border-slate-100 pt-5 space-y-3 text-xs text-slate-600">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
              <span>
                Dati protetti su Firebase Firestore con accesso esclusivo al tuo account Google (
                <span className="font-mono text-slate-800">{AUTHORIZED_OWNER_EMAIL}</span>).
              </span>
            </div>
          </div>

          {showUnauthorizedDomainWarning && (
            <div
              role="alert"
              className="p-3.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-950 space-y-2.5"
            >
              <div className="flex items-start gap-2 font-medium">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <span>Dominio non ancora autorizzato su Firebase Authentication</span>
              </div>
              <p className="text-amber-900 leading-relaxed">
                Questo indirizzo web non è presente nei <strong>Domini autorizzati</strong> di
                Firebase, quindi Google blocca l'accesso mostrando{' '}
                <span className="font-mono">"The requested action is invalid."</span>
              </p>
              <div className="flex items-center justify-between gap-2 bg-white border border-amber-200 rounded px-2.5 py-1.5">
                <span className="font-mono text-[11px] text-slate-900 truncate">
                  {domainStatus.hostname}
                </span>
                <button
                  type="button"
                  onClick={handleCopyDomain}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-700 hover:text-teal-800 shrink-0"
                >
                  {copiedDomain ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Copiato</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copia</span>
                    </>
                  )}
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-3 pt-0.5">
                <a
                  href={firebaseAuthSettingsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-teal-800 underline hover:text-teal-900"
                >
                  <span>Apri Firebase Console</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
                <button
                  type="button"
                  onClick={() => void verifyDomain()}
                  disabled={checkingDomain}
                  className="inline-flex items-center gap-1 font-medium text-amber-900 hover:underline disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 ${checkingDomain ? 'animate-spin' : ''}`} />
                  <span>Ricontrolla</span>
                </button>
              </div>
            </div>
          )}

          {authError && (
            <div
              role="alert"
              className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800"
            >
              {authError}
            </div>
          )}

          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={signingIn}
            className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-3 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors min-h-[44px]"
          >
            <LogIn className="w-4 h-4" />
            <span>{signingIn ? 'Accesso in corso...' : 'Accedi con Google'}</span>
          </button>

          {(authEnv.isStandaloneIOS || showStandaloneFallback) && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-[11px] text-slate-600 space-y-2">
              <p className="leading-relaxed">
                Modalità App Home iPhone/iPad: il login apre la finestra popup di Google senza
                perdere la sessione. Se iOS blocca il popup:
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleRedirectFallback}
                  disabled={signingIn}
                  className="font-medium text-teal-700 hover:underline disabled:opacity-50"
                >
                  Prova accesso alternativo (redirect)
                </button>
              </div>
            </div>
          )}
        </div>
      </main>

      <footer className="max-w-5xl w-full mx-auto text-center text-xs text-slate-500 py-2">
        Strumento a scopo educativo e di simulazione, non è consulenza finanziaria. Nessun
        rendimento è garantito.
      </footer>
    </div>
  );
};
