import React, { useState } from 'react';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  inMemoryPersistence,
  setPersistence,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import { Lock, LogIn, LogOut, ShieldCheck } from 'lucide-react';
import { auth, AUTHORIZED_OWNER_EMAIL, googleProvider } from '../lib/firebase';

interface AuthGateProps {
  user: User | null;
  authLoading: boolean;
}

export const AuthGate: React.FC<AuthGateProps> = ({ user, authLoading }) => {
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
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
          const retryMsg =
            retryErr instanceof Error ? retryErr.message : 'Accesso non riuscito.';
          setAuthError(`Errore di autenticazione: ${retryMsg}`);
          return;
        }
      }

      if (code === 'auth/popup-closed-by-user' || msg.includes('popup-closed-by-user')) {
        setAuthError('Accesso annullato: la finestra di login è stata chiusa.');
      } else if (code === 'auth/popup-blocked' || msg.includes('popup-blocked')) {
        setAuthError(
          'Il browser ha bloccato il popup di accesso Google. Consenti i popup per questo sito e riprova.'
        );
      } else {
        setAuthError(`Errore di autenticazione: ${msg}`);
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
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
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 sm:p-6">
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

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between p-4 sm:p-8">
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
        <span className="text-xs text-slate-500">Paper Trading · EUR</span>
      </header>

      <main className="max-w-md w-full mx-auto my-auto py-8">
        <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
          <div className="space-y-2">
            <p className="text-xs font-medium text-teal-700">Accesso privato</p>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 text-balance">
              Il tuo laboratorio di portafoglio virtuale
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Gestisci il capitale virtuale da 50.000 €, registra manualmente le operazioni e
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
        </div>
      </main>

      <footer className="max-w-5xl w-full mx-auto text-center text-xs text-slate-500 py-2">
        Strumento a scopo educativo e di simulazione, non è consulenza finanziaria. Nessun
        rendimento è garantito.
      </footer>
    </div>
  );
};
