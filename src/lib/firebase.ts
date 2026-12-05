import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  browserSessionPersistence,
  getAuth,
  GoogleAuthProvider,
  indexedDBLocalPersistence,
  initializeAuth,
  inMemoryPersistence,
  type Auth,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

export const AUTHORIZED_OWNER_EMAIL = 'ronco.stefano@gmail.com';
export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
export const FIREBASE_API_KEY = firebaseConfig.apiKey;

const LOG_FILTER_FLAG = '__investmentLabFirestoreLogFilterInstalled';
const ORIGINAL_CONSOLE_ERROR_KEY = '__investmentLabOriginalConsoleError';

function getOriginalConsoleError(): (...args: unknown[]) => void {
  const globalObj = globalThis as Record<string, unknown>;
  const existing = globalObj[ORIGINAL_CONSOLE_ERROR_KEY];
  if (typeof existing === 'function') {
    return existing as (...args: unknown[]) => void;
  }
  return console.error.bind(console);
}

function stringifyLogArgs(args: unknown[]): string {
  return args
    .map((arg) => {
      if (typeof arg === 'string') return arg;
      if (arg instanceof Error) return arg.message;
      try {
        return String(arg);
      } catch {
        return '';
      }
    })
    .join(' ');
}

function isTransientFirestoreFirstAttemptError(args: unknown[]): boolean {
  if (args.length === 0) return false;
  const first = args[0];
  if (typeof first !== 'string' || !first.includes('@firebase/firestore')) {
    return false;
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }
  const combined = stringifyLogArgs(args);
  return (
    combined.includes('Could not reach Cloud Firestore backend.') &&
    combined.includes('Connection failed 1 times.') &&
    combined.includes('[code=unavailable]: The operation could not be completed')
  );
}

let recoveryVerificationScheduled = false;

function scheduleRecoveryVerification(): void {
  if (recoveryVerificationScheduled || typeof window === 'undefined') return;
  recoveryVerificationScheduled = true;
  window.setTimeout(async () => {
    recoveryVerificationScheduled = false;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    try {
      const probe = await probeFirestoreRestEndpoint();
      if (probe === 'CONFIG_ERROR') {
        getOriginalConsoleError()('Please check your Firebase configuration.');
        return;
      }
      if (probe === 'UNREACHABLE') {
        return;
      }
      await getDocFromServer(doc(db, 'test', 'connection'));
    } catch (error) {
      if (
        error instanceof Error &&
        error.message.includes('the client is offline')
      ) {
        getOriginalConsoleError()('Please check your Firebase configuration.');
      }
    }
  }, 4000);
}

function installFirebaseLogFilter(): void {
  if (typeof window === 'undefined') return;
  const globalObj = globalThis as Record<string, unknown>;
  if (globalObj[LOG_FILTER_FLAG]) return;

  const originalError = console.error.bind(console);
  globalObj[ORIGINAL_CONSOLE_ERROR_KEY] = originalError;
  globalObj[LOG_FILTER_FLAG] = true;

  console.error = (...args: unknown[]) => {
    if (isTransientFirestoreFirstAttemptError(args)) {
      console.warn(...args);
      scheduleRecoveryVerification();
      return;
    }
    originalError(...args);
  };
}

installFirebaseLogFilter();

function isSafariWebKitBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isIOS =
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isSafari = /^((?!chrome|chromium|crios|fxios|edgios|edg|opr|android).)*safari/i.test(
    ua
  );
  return isIOS || isSafari;
}

const app = initializeApp(firebaseConfig);

function createResilientFirestore(): Firestore {
  const settings = isSafariWebKitBrowser()
    ? {
        experimentalForceLongPolling: true,
        ignoreUndefinedProperties: true,
      }
    : {
        experimentalAutoDetectLongPolling: true,
        ignoreUndefinedProperties: true,
      };
  try {
    return initializeFirestore(
      app,
      settings,
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createResilientFirestore();

function matchesAuthorizedDomain(hostname: string, pattern: string): boolean {
  const cleanHost = hostname.trim().toLowerCase();
  const cleanPattern = pattern.trim().toLowerCase();
  if (!cleanHost || !cleanPattern) return false;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(cleanPattern)) {
    return cleanHost === cleanPattern;
  }
  const escaped = cleanPattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`^(.+\\.${escaped}|${escaped})$`, 'i');
  return regex.test(cleanHost);
}

export async function checkCurrentDomainAuthorized(): Promise<{
  checked: boolean;
  authorized: boolean;
  hostname: string;
}> {
  const hostname = typeof window !== 'undefined' ? window.location.hostname : '';
  if (!hostname || !FIREBASE_API_KEY) {
    return { checked: false, authorized: true, hostname };
  }
  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/projects?key=${encodeURIComponent(FIREBASE_API_KEY)}`,
      { method: 'GET' }
    );
    if (!res.ok) {
      return { checked: false, authorized: true, hostname };
    }
    const data = (await res.json()) as { authorizedDomains?: unknown };
    const domains = Array.isArray(data.authorizedDomains)
      ? data.authorizedDomains.filter((d): d is string => typeof d === 'string')
      : [];
    if (domains.length === 0) {
      return { checked: false, authorized: true, hostname };
    }
    const authorized = domains.some((domain) => matchesAuthorizedDomain(hostname, domain));
    return { checked: true, authorized, hostname };
  } catch {
    return { checked: false, authorized: true, hostname };
  }
}

function createResilientAuth(): Auth {
  try {
    return initializeAuth(app, {
      popupRedirectResolver: browserPopupRedirectResolver,
      persistence: [
        browserLocalPersistence,
        indexedDBLocalPersistence,
        browserSessionPersistence,
        inMemoryPersistence,
      ],
    });
  } catch {
    return getAuth(app);
  }
}

export const auth = createResilientAuth();
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function waitForBrowserReady(): Promise<void> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  if (document.readyState === 'loading') {
    await new Promise<void>((resolve) => {
      window.addEventListener('DOMContentLoaded', () => resolve(), { once: true });
    });
  }

  if (document.visibilityState === 'hidden') {
    await new Promise<void>((resolve) => {
      const onVis = () => {
        if (document.visibilityState === 'visible') {
          document.removeEventListener('visibilitychange', onVis);
          resolve();
        }
      };
      document.addEventListener('visibilitychange', onVis);
    });
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    await new Promise<void>((resolve) => {
      window.addEventListener('online', () => resolve(), { once: true });
    });
  }

  // Wait for Firebase Auth session restoration so RemoteStore does not abort
  // an opening Watch stream mid-handshake when credentials resolve
  try {
    await Promise.race([
      auth.authStateReady(),
      new Promise<void>((resolve) => setTimeout(resolve, 3000)),
    ]);
  } catch {
    // Ignore auth readiness timeout
  }

  // Allow suspended iOS PWA / browser network sockets a brief moment to resume
  await new Promise((resolve) => setTimeout(resolve, 250));
}

async function probeFirestoreRestEndpoint(): Promise<'OK' | 'CONFIG_ERROR' | 'UNREACHABLE'> {
  if (typeof fetch !== 'function' || !FIREBASE_PROJECT_ID || !FIREBASE_API_KEY) {
    return 'OK';
  }
  const dbId = encodeURIComponent(firebaseConfig.firestoreDatabaseId || '(default)');
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    FIREBASE_PROJECT_ID
  )}/databases/${dbId}/documents/test/connection?key=${encodeURIComponent(FIREBASE_API_KEY)}`;

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 5000) : null;
  try {
    const resp = await fetch(url, {
      method: 'GET',
      signal: controller?.signal,
    });
    if (resp.status === 400 || resp.status === 404) {
      return 'CONFIG_ERROR';
    }
    return 'OK';
  } catch {
    return 'UNREACHABLE';
  } finally {
    if (timer) clearTimeout(timer);
  }
}

let connectionCheckStarted = false;

export async function testConnection(): Promise<void> {
  if (connectionCheckStarted) return;
  connectionCheckStarted = true;

  await waitForBrowserReady();

  const probe = await probeFirestoreRestEndpoint();
  if (probe === 'CONFIG_ERROR') {
    console.error('Please check your Firebase configuration.');
    return;
  }
  if (probe === 'UNREACHABLE') {
    // Retry once when browser fires online event or after a short settle
    if (typeof window !== 'undefined') {
      window.addEventListener(
        'online',
        () => {
          connectionCheckStarted = false;
          void testConnection();
        },
        { once: true }
      );
    }
    return;
  }

  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes('the client is offline') &&
      (typeof navigator === 'undefined' || navigator.onLine !== false)
    ) {
      // Transient WebChannel drop right after boot: retry once before reporting config error
      await new Promise((resolve) => setTimeout(resolve, 1500));
      try {
        await getDocFromServer(doc(db, 'test', 'connection'));
      } catch (retryError) {
        if (
          retryError instanceof Error &&
          retryError.message.includes('the client is offline')
        ) {
          console.error('Please check your Firebase configuration.');
        }
      }
    }
  }
}

export function toSymbolDocId(symbolKey: string): string {
  const cleaned = symbolKey
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '_')
    .slice(0, 120);
  return cleaned.length > 0 ? cleaned : 'SYMBOL_REF';
}

if (typeof window !== 'undefined') {
  void testConnection();
}
