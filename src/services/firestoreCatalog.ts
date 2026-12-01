import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  Unsubscribe,
} from 'firebase/firestore';
import { INITIAL_CATALOG_PRODUCTS } from '../data/initialCatalog';
import {
  db,
  handleFirestoreError,
  OperationType,
  toSymbolDocId,
} from '../lib/firebase';
import {
  CatalogProduct,
  CatalogProductInput,
  DataQuality,
  FinecoAvailability,
  MarketConfig,
  MarketProviderPreference,
  MarketQuote,
  VALIDATION_LIMITS,
} from '../types/portfolio';

function sanitizeCatalogInput(input: CatalogProductInput): CatalogProductInput {
  const ticker = input.ticker
    .trim()
    .toUpperCase()
    .slice(0, VALIDATION_LIMITS.MAX_TICKER_LENGTH);
  const isin = input.isin
    .trim()
    .toUpperCase()
    .slice(0, VALIDATION_LIMITS.MAX_ISIN_LENGTH);
  const name = input.name
    .trim()
    .slice(0, VALIDATION_LIMITS.MAX_CATALOG_NAME_LENGTH);

  if (!name) {
    throw new Error('Il nome del prodotto è obbligatorio.');
  }
  if (!VALIDATION_LIMITS.TICKER_REGEX.test(ticker)) {
    throw new Error('Ticker non valido.');
  }
  if (!VALIDATION_LIMITS.ISIN_REGEX.test(isin)) {
    throw new Error('ISIN non valido (12 caratteri alfanumerici oppure vuoto).');
  }

  return {
    isin,
    name,
    ticker,
    assetType: input.assetType,
    currency: input.currency,
    exchange: input.exchange.trim().slice(0, 60),
    terPct: Number.isFinite(input.terPct)
      ? Math.max(-1, Math.min(15, Number(input.terPct)))
      : -1,
    finecoAvailable: input.finecoAvailable,
    active: Boolean(input.active),
    inWatchlist: Boolean(input.inWatchlist),
    isBenchmark: Boolean(input.isBenchmark),
    broadDiversified: Boolean(input.broadDiversified),
    sector: input.sector.trim().slice(0, 60),
    geography: input.geography.trim().slice(0, 60),
    dataQuality: input.dataQuality,
    verificationNote: input.verificationNote.trim().slice(0, 300),
    lastCheckedAtMs: Math.max(0, Number(input.lastCheckedAtMs) || 0),
  };
}

export async function seedInitialCatalogIfEmpty(userId: string): Promise<void> {
  const path = `users/${userId}/catalog`;
  try {
    const q = query(collection(db, 'users', userId, 'catalog'), where('ownerId', '==', userId));
    const existingSnap = await getDocs(q);
    if (!existingSnap.empty) return;

    const batch = writeBatch(db);
    for (const item of INITIAL_CATALOG_PRODUCTS) {
      const clean = sanitizeCatalogInput(item);
      const docId = toSymbolDocId(clean.ticker);
      const docRef = doc(db, 'users', userId, 'catalog', docId);
      batch.set(docRef, {
        ownerId: userId,
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function ensureDefaultMarketConfig(userId: string): Promise<void> {
  const path = `users/${userId}/marketMeta/config`;
  const ref = doc(db, 'users', userId, 'marketMeta', 'config');
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: userId,
        preferredProvider: 'AUTO',
        lastRefreshAtMs: 0,
        lastRefreshIso: '',
        lastRefreshStatus: 'IDLE',
        lastRefreshMessage: '',
        rotationCursor: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeCatalog(
  userId: string,
  onData: (products: CatalogProduct[]) => void
): Unsubscribe {
  const path = `users/${userId}/catalog`;
  const q = query(collection(db, 'users', userId, 'catalog'), where('ownerId', '==', userId));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: CatalogProduct[] = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<CatalogProduct, 'id'>),
        id: d.id,
      }));
      items.sort((a, b) => a.name.localeCompare(b.name));
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeMarketQuotes(
  userId: string,
  onData: (quotes: MarketQuote[]) => void
): Unsubscribe {
  const path = `users/${userId}/marketQuotes`;
  const q = query(
    collection(db, 'users', userId, 'marketQuotes'),
    where('ownerId', '==', userId)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: MarketQuote[] = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<MarketQuote, 'id'>),
        id: d.id,
      }));
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeMarketConfig(
  userId: string,
  onData: (config: MarketConfig | null) => void
): Unsubscribe {
  const path = `users/${userId}/marketMeta/config`;
  const ref = doc(db, 'users', userId, 'marketMeta', 'config');
  return onSnapshot(
    ref,
    (snapshot) => {
      if (snapshot.exists()) {
        onData(snapshot.data() as MarketConfig);
      } else {
        onData(null);
      }
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export async function upsertCatalogProduct(
  userId: string,
  rawInput: CatalogProductInput
): Promise<string> {
  const clean = sanitizeCatalogInput(rawInput);
  const docId = toSymbolDocId(clean.ticker);
  const path = `users/${userId}/catalog/${docId}`;
  const ref = doc(db, 'users', userId, 'catalog', docId);

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        ...clean,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: userId,
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return docId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateCatalogProductFlags(
  userId: string,
  productId: string,
  patch: Partial<{
    active: boolean;
    inWatchlist: boolean;
    finecoAvailable: FinecoAvailability;
    dataQuality: DataQuality;
    verificationNote: string;
    lastCheckedAtMs: number;
    terPct: number;
  }>
): Promise<void> {
  const path = `users/${userId}/catalog/${productId}`;
  const ref = doc(db, 'users', userId, 'catalog', productId);
  try {
    await updateDoc(ref, {
      ...patch,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCatalogProduct(
  userId: string,
  productId: string
): Promise<void> {
  const path = `users/${userId}/catalog/${productId}`;
  const ref = doc(db, 'users', userId, 'catalog', productId);
  try {
    await deleteDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveMarketQuotesBatch(
  userId: string,
  quotes: Array<Omit<MarketQuote, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>>
): Promise<void> {
  if (quotes.length === 0) return;
  const path = `users/${userId}/marketQuotes`;
  try {
    for (const q of quotes) {
      const docId = toSymbolDocId(q.symbolKey);
      const ref = doc(db, 'users', userId, 'marketQuotes', docId);
      const snap = await getDoc(ref);
      const payload = {
        symbolKey: q.symbolKey.slice(0, 40),
        price: Number(q.price),
        previousClose: Number(q.previousClose),
        changePct: Number(q.changePct),
        currency: q.currency,
        priceEur: Number(q.priceEur),
        fxRateToEur: Number(q.fxRateToEur),
        marketState: q.marketState.slice(0, 30),
        isDelayed: Boolean(q.isDelayed),
        priceDate: q.priceDate,
        fetchedAtIso: q.fetchedAtIso.slice(0, 40),
        fetchedAtMs: Number(q.fetchedAtMs),
        provider: q.provider.slice(0, 30),
        exchangeName: q.exchangeName.slice(0, 60),
        errorMessage: q.errorMessage.slice(0, 300),
      };

      if (snap.exists()) {
        await updateDoc(ref, {
          ...payload,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          ownerId: userId,
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateMarketConfigState(
  userId: string,
  patch: Partial<{
    preferredProvider: MarketProviderPreference;
    lastRefreshAtMs: number;
    lastRefreshIso: string;
    lastRefreshStatus: 'IDLE' | 'OK' | 'PARTIAL' | 'ERROR';
    lastRefreshMessage: string;
    rotationCursor: number;
  }>
): Promise<void> {
  const path = `users/${userId}/marketMeta/config`;
  const ref = doc(db, 'users', userId, 'marketMeta', 'config');
  try {
    await updateDoc(ref, {
      ...patch,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
