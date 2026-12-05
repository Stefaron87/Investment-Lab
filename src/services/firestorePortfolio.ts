import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  Unsubscribe,
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  OperationType,
  toSymbolDocId,
} from '../lib/firebase';
import { getDefaultPortfolioSettings } from '../lib/portfolioEngine';
import {
  CurrencyCode,
  PortfolioSettings,
  PositionReference,
  Transaction,
  TransactionInput,
  VALIDATION_LIMITS,
} from '../types/portfolio';

function sanitizeTransactionInput(input: TransactionInput): TransactionInput {
  const productName = input.productName
    .trim()
    .slice(0, VALIDATION_LIMITS.MAX_PRODUCT_NAME_LENGTH);
  const ticker = input.ticker
    .trim()
    .toUpperCase()
    .slice(0, VALIDATION_LIMITS.MAX_TICKER_LENGTH);
  const isin = input.isin
    .trim()
    .toUpperCase()
    .slice(0, VALIDATION_LIMITS.MAX_ISIN_LENGTH);
  const note = input.note.trim().slice(0, VALIDATION_LIMITS.MAX_NOTE_LENGTH);
  const suggestionId = input.suggestionId
    .trim()
    .slice(0, VALIDATION_LIMITS.MAX_SUGGESTION_ID_LENGTH);

  if (!productName) {
    throw new Error('Il nome del prodotto è obbligatorio.');
  }
  if (!VALIDATION_LIMITS.TICKER_REGEX.test(ticker)) {
    throw new Error(
      'Ticker non valido (usa 1-24 caratteri alfanumerici, punti, trattini o ^).'
    );
  }
  if (!VALIDATION_LIMITS.ISIN_REGEX.test(isin)) {
    throw new Error(
      'ISIN non valido (formato atteso: 12 caratteri, es. IE00B4L5Y983, oppure vuoto).'
    );
  }
  if (!VALIDATION_LIMITS.DATE_REGEX.test(input.date)) {
    throw new Error('Data non valida (formato atteso AAAA-MM-GG).');
  }
  if (!Number.isFinite(input.quantity) || input.quantity <= 0) {
    throw new Error('La quantità deve essere maggiore di zero.');
  }
  if (!Number.isFinite(input.price) || input.price < 0) {
    throw new Error('Il prezzo non può essere negativo.');
  }
  if (!Number.isFinite(input.commission) || input.commission < 0) {
    throw new Error('Le commissioni non possono essere negative.');
  }
  if (!Number.isFinite(input.fxRateToEur) || input.fxRateToEur <= 0) {
    throw new Error('Il tasso di cambio verso EUR deve essere maggiore di zero.');
  }

  return {
    type: input.type,
    productName,
    ticker,
    isin,
    assetType: input.assetType,
    currency: input.currency,
    fxRateToEur: Number(input.fxRateToEur),
    date: input.date,
    quantity: Number(input.quantity),
    price: Number(input.price),
    commission: Number(input.commission),
    note,
    source: input.source,
    suggestionId,
  };
}

function getCapitalMigrationKey(userId: string): string {
  return `il_migrated_100k_v1_${userId}`;
}

function readCapitalMigratedFlag(userId: string): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage?.getItem(getCapitalMigrationKey(userId)) === '1';
  } catch {
    return false;
  }
}

function writeCapitalMigratedFlag(userId: string): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage?.setItem(getCapitalMigrationKey(userId), '1');
    }
  } catch {
    // Ignore storage access errors in restricted webviews
  }
}

export async function ensureDefaultPortfolioSettings(
  userId: string
): Promise<void> {
  const path = `users/${userId}/settings/portfolio`;
  const ref = doc(db, 'users', userId, 'settings', 'portfolio');
  try {
    const snap = await getDoc(ref);
    const alreadyMigrated = readCapitalMigratedFlag(userId);

    if (!snap.exists()) {
      const defaults = getDefaultPortfolioSettings(userId);
      await setDoc(ref, {
        ...defaults,
        portfolioId: 'titoli',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existing = snap.data() as Partial<PortfolioSettings>;
      const patch: Record<string, unknown> = {};
      if (existing.initialCapital === 50000 && !alreadyMigrated) {
        patch.initialCapital = 100000;
      }
      if (existing.portfolioId !== 'titoli') {
        patch.portfolioId = 'titoli';
      }
      if (Object.keys(patch).length > 0) {
        await updateDoc(ref, {
          ...patch,
          updatedAt: serverTimestamp(),
        });
      }
    }

    writeCapitalMigratedFlag(userId);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribePortfolioSettings(
  userId: string,
  onData: (settings: PortfolioSettings | null) => void
): Unsubscribe {
  const path = `users/${userId}/settings/portfolio`;
  const ref = doc(db, 'users', userId, 'settings', 'portfolio');
  return onSnapshot(
    ref,
    (snapshot) => {
      if (snapshot.exists()) {
        onData(snapshot.data() as PortfolioSettings);
      } else {
        onData(null);
      }
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export async function updatePortfolioSettings(
  userId: string,
  updates: Omit<PortfolioSettings, 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<void> {
  const path = `users/${userId}/settings/portfolio`;
  const ref = doc(db, 'users', userId, 'settings', 'portfolio');

  if (!VALIDATION_LIMITS.DATE_REGEX.test(updates.startDate)) {
    throw new Error('Data di partenza non valida.');
  }
  if (!Number.isFinite(updates.initialCapital) || updates.initialCapital < 0) {
    throw new Error('Il capitale iniziale deve essere >= 0.');
  }

  try {
    await updateDoc(ref, {
      portfolioId: 'titoli',
      initialCapital: Number(updates.initialCapital),
      startDate: updates.startDate,
      commissionStock: Number(updates.commissionStock),
      commissionEtf: Number(updates.commissionEtf),
      commissionBond: Number(updates.commissionBond),
      commissionFund: Number(updates.commissionFund),
      maxSingleStockPct: Number(updates.maxSingleStockPct),
      maxSectorPct: Number(updates.maxSectorPct),
      minCashPct: Number(updates.minCashPct),
      defaultStopLossPct: Number(updates.defaultStopLossPct),
      minPositions: Math.max(1, Math.round(Number(updates.minPositions))),
      maxBroadEtfPct: Number(updates.maxBroadEtfPct),
      updatedAt: serverTimestamp(),
    });
    writeCapitalMigratedFlag(userId);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeTransactions(
  userId: string,
  onData: (transactions: Transaction[]) => void
): Unsubscribe {
  const path = `users/${userId}/transactions`;
  const q = query(
    collection(db, 'users', userId, 'transactions'),
    where('ownerId', '==', userId)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: Transaction[] = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<Transaction, 'id'>),
        id: d.id,
      }));
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function createTransaction(
  userId: string,
  rawInput: TransactionInput
): Promise<string> {
  const clean = sanitizeTransactionInput(rawInput);
  const colRef = collection(db, 'users', userId, 'transactions');
  const newDocRef = doc(colRef);
  const path = `users/${userId}/transactions/${newDocRef.id}`;

  try {
    await setDoc(newDocRef, {
      ownerId: userId,
      portfolioId: 'titoli',
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return newDocRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateTransaction(
  userId: string,
  transactionId: string,
  rawInput: TransactionInput
): Promise<void> {
  const clean = sanitizeTransactionInput(rawInput);
  const path = `users/${userId}/transactions/${transactionId}`;
  const docRef = doc(db, 'users', userId, 'transactions', transactionId);

  try {
    await updateDoc(docRef, {
      type: clean.type,
      productName: clean.productName,
      ticker: clean.ticker,
      isin: clean.isin,
      assetType: clean.assetType,
      currency: clean.currency,
      fxRateToEur: clean.fxRateToEur,
      date: clean.date,
      quantity: clean.quantity,
      price: clean.price,
      commission: clean.commission,
      note: clean.note,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTransaction(
  userId: string,
  transactionId: string
): Promise<void> {
  const path = `users/${userId}/transactions/${transactionId}`;
  const docRef = doc(db, 'users', userId, 'transactions', transactionId);

  try {
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribePositionReferences(
  userId: string,
  onData: (refs: PositionReference[]) => void
): Unsubscribe {
  const path = `users/${userId}/positionRefs`;
  const q = query(
    collection(db, 'users', userId, 'positionRefs'),
    where('ownerId', '==', userId)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: PositionReference[] = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<PositionReference, 'id'>),
        id: d.id,
      }));
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function upsertPositionReference(
  userId: string,
  params: {
    symbolKey: string;
    referencePrice: number;
    currency: CurrencyCode;
    fxRateToEur: number;
    priceDate: string;
  }
): Promise<void> {
  const symbolKey = params.symbolKey.trim().toUpperCase().slice(0, 40);
  if (!symbolKey || !/^[A-Za-z0-9.\-_:\^]{1,40}$/.test(symbolKey)) {
    throw new Error('Simbolo non valido.');
  }
  if (!Number.isFinite(params.referencePrice) || params.referencePrice <= 0) {
    throw new Error('Il prezzo di riferimento deve essere maggiore di zero.');
  }
  if (!Number.isFinite(params.fxRateToEur) || params.fxRateToEur <= 0) {
    throw new Error('Il tasso di cambio verso EUR deve essere maggiore di zero.');
  }
  if (!VALIDATION_LIMITS.DATE_REGEX.test(params.priceDate)) {
    throw new Error('Data non valida.');
  }

  const refId = toSymbolDocId(symbolKey);
  const path = `users/${userId}/positionRefs/${refId}`;
  const docRef = doc(db, 'users', userId, 'positionRefs', refId);

  try {
    const existing = await getDoc(docRef);
    if (existing.exists()) {
      await updateDoc(docRef, {
        portfolioId: 'titoli',
        referencePrice: Number(params.referencePrice),
        currency: params.currency,
        fxRateToEur: Number(params.fxRateToEur),
        priceDate: params.priceDate,
        source: 'MANUAL',
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(docRef, {
        ownerId: userId,
        portfolioId: 'titoli',
        symbolKey,
        referencePrice: Number(params.referencePrice),
        currency: params.currency,
        fxRateToEur: Number(params.fxRateToEur),
        priceDate: params.priceDate,
        source: 'MANUAL',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
