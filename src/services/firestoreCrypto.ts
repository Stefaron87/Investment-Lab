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
  Unsubscribe,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { INITIAL_CRYPTO_CATALOG } from '../data/initialCryptoCatalog';
import {
  getDefaultCryptoSettings,
  normalizeCryptoBaseCode,
  normalizeCryptoSymbol,
} from '../lib/cryptoEngine';
import { db, handleFirestoreError, OperationType, toSymbolDocId } from '../lib/firebase';
import { getTodayIsoDate } from '../lib/portfolioEngine';
import {
  CryptoAsset,
  CryptoAssetInput,
  CryptoHistorySeries,
  CryptoMarketPulse,
  CryptoNewsItem,
  CryptoNewsMetaConfig,
  CryptoPortfolioSettings,
  CryptoQuote,
  CryptoRssSourceConfig,
  CryptoRssSourceStatus,
  CryptoStrategyDecisionStatus,
  CryptoStrategySuggestion,
  CryptoStrategySuggestionRecord,
  CryptoTransaction,
  CryptoTransactionInput,
  DEFAULT_CRYPTO_RSS_SOURCES,
} from '../types/crypto';

export function buildDefaultCryptoNewsMeta(userId: string): CryptoNewsMetaConfig {
  return {
    ownerId: userId,
    lastSyncAtIso: '',
    lastSyncAtMs: 0,
    previousOpenedAtIso: '',
    previousOpenedAtMs: 0,
    lastNewItemsCount: 0,
    sources: DEFAULT_CRYPTO_RSS_SOURCES.map((s) => ({ ...s })),
    sourceStatuses: [],
  };
}

function buildCryptoAssetCreatePayload(userId: string, item: CryptoAssetInput) {
  return {
    ownerId: userId,
    symbol: normalizeCryptoSymbol(item.symbol),
    baseCode: normalizeCryptoBaseCode(item.baseCode),
    coingeckoId: item.coingeckoId.trim().toLowerCase().slice(0, 80),
    name: item.name.trim().slice(0, 120),
    category: item.category,
    riskTier: item.riskTier,
    riskLevel: item.riskLevel || 'ALTO',
    active: Boolean(item.active),
    inWatchlist: Boolean(item.inWatchlist),
    note: item.note.trim().slice(0, 400),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

export async function syncMissingInitialCryptoCatalog(
  userId: string,
  existingAssets?: Array<Pick<CryptoAsset, 'id' | 'symbol' | 'baseCode'>>
): Promise<number> {
  const catalogPath = `users/${userId}/cryptoCatalog`;
  try {
    let existingIdSet: Set<string>;
    let existingBaseSet: Set<string>;

    if (existingAssets) {
      existingIdSet = new Set(existingAssets.map((a) => a.id));
      existingBaseSet = new Set(existingAssets.map((a) => normalizeCryptoBaseCode(a.baseCode)));
    } else {
      const snap = await getDocs(
        query(collection(db, 'users', userId, 'cryptoCatalog'), where('ownerId', '==', userId))
      );
      existingIdSet = new Set(snap.docs.map((d) => d.id));
      existingBaseSet = new Set(
        snap.docs.map((d) => normalizeCryptoBaseCode(String(d.data().baseCode || d.data().symbol || '')))
      );
    }

    const missing = INITIAL_CRYPTO_CATALOG.filter((item) => {
      const docId = toSymbolDocId(item.symbol);
      const base = normalizeCryptoBaseCode(item.baseCode);
      return !existingIdSet.has(docId) && !existingBaseSet.has(base);
    });
    if (missing.length === 0) return 0;

    let added = 0;
    for (let i = 0; i < missing.length; i += 350) {
      const chunk = missing.slice(i, i + 350);
      const batch = writeBatch(db);
      for (const item of chunk) {
        const assetId = toSymbolDocId(item.symbol);
        const ref = doc(db, 'users', userId, 'cryptoCatalog', assetId);
        batch.set(ref, buildCryptoAssetCreatePayload(userId, item));
        added++;
      }
      await batch.commit();
    }
    return added;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, catalogPath);
    return 0;
  }
}

export async function ensureDefaultCryptoSetup(userId: string): Promise<void> {
  const settingsPath = `users/${userId}/cryptoSettings/main`;
  const settingsRef = doc(db, 'users', userId, 'cryptoSettings', 'main');
  try {
    const snap = await getDoc(settingsRef);
    if (!snap.exists()) {
      const defaults = getDefaultCryptoSettings(userId);
      await setDoc(settingsRef, {
        ...defaults,
        portfolioId: 'crypto',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existing = snap.data() as Partial<CryptoPortfolioSettings>;
      const updates: Record<string, unknown> = {};
      if (existing.portfolioId !== 'crypto') {
        updates.portfolioId = 'crypto';
      }
      if (existing.tradingFeePct === 0.15) {
        const txCheck = await getDocs(
          query(
            collection(db, 'users', userId, 'cryptoTransactions'),
            where('ownerId', '==', userId)
          )
        );
        if (txCheck.empty) {
          updates.tradingFeePct = 0.4;
        }
      }
      if (Object.keys(updates).length > 0) {
        updates.updatedAt = serverTimestamp();
        await updateDoc(settingsRef, updates);
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, settingsPath);
  }

  const catalogPath = `users/${userId}/cryptoCatalog`;
  try {
    const q = query(
      collection(db, 'users', userId, 'cryptoCatalog'),
      where('ownerId', '==', userId)
    );
    const snap = await getDocs(q);
    if (snap.empty) {
      for (let i = 0; i < INITIAL_CRYPTO_CATALOG.length; i += 350) {
        const chunk = INITIAL_CRYPTO_CATALOG.slice(i, i + 350);
        const batch = writeBatch(db);
        for (const item of chunk) {
          const assetId = toSymbolDocId(item.symbol);
          const ref = doc(db, 'users', userId, 'cryptoCatalog', assetId);
          batch.set(ref, buildCryptoAssetCreatePayload(userId, item));
        }
        await batch.commit();
      }
    } else {
      const existingById = new Map(snap.docs.map((d) => [d.id, d]));
      const existingBaseSet = new Set(
        snap.docs.map((d) => normalizeCryptoBaseCode(String(d.data().baseCode || d.data().symbol || '')))
      );

      // 1) Insert any missing INITIAL_CRYPTO_CATALOG coins cleanly in isolated chunked batches
      const missingInitial = INITIAL_CRYPTO_CATALOG.filter((item) => {
        const docId = toSymbolDocId(item.symbol);
        const base = normalizeCryptoBaseCode(item.baseCode);
        return !existingById.has(docId) && !existingBaseSet.has(base);
      });

      if (missingInitial.length > 0) {
        for (let i = 0; i < missingInitial.length; i += 350) {
          const chunk = missingInitial.slice(i, i + 350);
          const batch = writeBatch(db);
          for (const item of chunk) {
            const assetId = toSymbolDocId(item.symbol);
            const ref = doc(db, 'users', userId, 'cryptoCatalog', assetId);
            batch.set(ref, buildCryptoAssetCreatePayload(userId, item));
          }
          await batch.commit();
        }
      }

      // 2) Independently normalize legacy fields so a legacy doc can never abort inserting new coins
      const initialById = new Map(
        INITIAL_CRYPTO_CATALOG.map((item) => [toSymbolDocId(item.symbol), item])
      );
      const pendingRepairs: Array<{
        ref: (typeof snap.docs)[number]['ref'];
        payload: Record<string, unknown>;
      }> = [];

      for (const existingDoc of snap.docs) {
        const data = existingDoc.data() as Partial<CryptoAsset>;
        const initMatch = initialById.get(existingDoc.id);
        const isLegacyCategory =
          data.category === 'LAYER1' ||
          data.category === 'LAYER2' ||
          data.category === 'DEFI' ||
          data.category === 'AI_DATA';
        if (!data.riskLevel || isLegacyCategory || (!data.coingeckoId && initMatch?.coingeckoId)) {
          const fallbackRisk =
            data.riskLevel ||
            initMatch?.riskLevel ||
            (data.category === 'STABLECOIN'
              ? 'BASSO'
              : data.riskTier === 'HIGH_BETA'
                ? 'MOLTO_ALTO'
                : 'ALTO');
          const nextCat = isLegacyCategory
            ? initMatch?.category || 'INFRA'
            : data.category || initMatch?.category || 'ALT';
          pendingRepairs.push({
            ref: existingDoc.ref,
            payload: {
              coingeckoId: (data.coingeckoId || initMatch?.coingeckoId || '')
                .trim()
                .toLowerCase()
                .slice(0, 80),
              category: nextCat,
              riskLevel: fallbackRisk,
              updatedAt: serverTimestamp(),
            },
          });
        }
      }

      if (pendingRepairs.length > 0) {
        try {
          for (let i = 0; i < pendingRepairs.length; i += 350) {
            const batch = writeBatch(db);
            for (const r of pendingRepairs.slice(i, i + 350)) {
              batch.update(r.ref, r.payload);
            }
            await batch.commit();
          }
        } catch {
          // Best-effort fallback one-by-one so one malformed legacy doc never crashes initialization
          for (const r of pendingRepairs) {
            await updateDoc(r.ref, r.payload).catch(() => {});
          }
        }
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, catalogPath);
  }
}

export function subscribeCryptoSettings(
  userId: string,
  onData: (settings: CryptoPortfolioSettings | null) => void
): Unsubscribe {
  const path = `users/${userId}/cryptoSettings/main`;
  return onSnapshot(
    doc(db, 'users', userId, 'cryptoSettings', 'main'),
    (snap) => onData(snap.exists() ? (snap.data() as CryptoPortfolioSettings) : null),
    (error) => handleFirestoreError(error, OperationType.GET, path)
  );
}

export async function updateCryptoSettings(
  userId: string,
  updates: Omit<CryptoPortfolioSettings, 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<void> {
  const path = `users/${userId}/cryptoSettings/main`;
  const ref = doc(db, 'users', userId, 'cryptoSettings', 'main');
  try {
    await updateDoc(ref, {
      portfolioId: 'crypto',
      initialCapital: Number(updates.initialCapital),
      startDate: updates.startDate,
      tradingFeePct: Number(updates.tradingFeePct),
      maxSingleAssetPct: Number(updates.maxSingleAssetPct),
      minBtcEthCorePct: Number(updates.minBtcEthCorePct),
      minStableCashPct: Number(updates.minStableCashPct),
      defaultStopLossPct: Number(updates.defaultStopLossPct),
      defaultTakeProfitPct: Number(updates.defaultTakeProfitPct),
      minPositions: Math.max(1, Math.round(Number(updates.minPositions))),
      riskProfile: updates.riskProfile,
      preferredProvider: updates.preferredProvider || 'AUTO',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeCryptoCatalog(
  userId: string,
  onData: (assets: CryptoAsset[]) => void
): Unsubscribe {
  const path = `users/${userId}/cryptoCatalog`;
  const q = query(
    collection(db, 'users', userId, 'cryptoCatalog'),
    where('ownerId', '==', userId)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ ...(d.data() as Omit<CryptoAsset, 'id'>), id: d.id }))
        .sort((a, b) => a.symbol.localeCompare(b.symbol));
      onData(items);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function upsertCryptoCatalogAsset(
  userId: string,
  input: CryptoAssetInput
): Promise<void> {
  const symbol = normalizeCryptoSymbol(input.symbol);
  const baseCode = normalizeCryptoBaseCode(input.baseCode || symbol);
  if (!symbol || !/^[A-Za-z0-9.\-_]{1,24}$/.test(symbol)) {
    throw new Error('Simbolo crypto non valido.');
  }
  const assetId = toSymbolDocId(symbol);
  const path = `users/${userId}/cryptoCatalog/${assetId}`;
  const ref = doc(db, 'users', userId, 'cryptoCatalog', assetId);
  const fallbackRisk =
    input.riskLevel ||
    (input.category === 'STABLECOIN'
      ? 'BASSO'
      : input.riskTier === 'HIGH_BETA'
        ? 'MOLTO_ALTO'
        : 'ALTO');
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        coingeckoId: input.coingeckoId.trim().toLowerCase().slice(0, 80),
        name: input.name.trim().slice(0, 120),
        category: input.category,
        riskTier: input.riskTier,
        riskLevel: fallbackRisk,
        active: Boolean(input.active),
        inWatchlist: Boolean(input.inWatchlist),
        note: input.note.trim().slice(0, 400),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: userId,
        symbol,
        baseCode,
        coingeckoId: input.coingeckoId.trim().toLowerCase().slice(0, 80),
        name: input.name.trim().slice(0, 120),
        category: input.category,
        riskTier: input.riskTier,
        riskLevel: fallbackRisk,
        active: Boolean(input.active),
        inWatchlist: Boolean(input.inWatchlist),
        note: input.note.trim().slice(0, 400),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateCryptoCatalogFlags(
  userId: string,
  assetId: string,
  updates: Partial<Pick<CryptoAsset, 'active' | 'inWatchlist' | 'category' | 'riskLevel' | 'riskTier'>>
): Promise<void> {
  const path = `users/${userId}/cryptoCatalog/${assetId}`;
  const ref = doc(db, 'users', userId, 'cryptoCatalog', assetId);
  try {
    await updateDoc(ref, {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function activateAllCryptoCatalogAssets(
  userId: string,
  assets: CryptoAsset[]
): Promise<number> {
  const path = `users/${userId}/cryptoCatalog`;
  const inactive = assets.filter((a) => !a.active);
  if (inactive.length === 0) return 0;

  let updated = 0;
  try {
    for (let i = 0; i < inactive.length; i += 350) {
      const chunk = inactive.slice(i, i + 350);
      const batch = writeBatch(db);
      for (const item of chunk) {
        const ref = doc(db, 'users', userId, 'cryptoCatalog', item.id);
        batch.update(ref, {
          active: true,
          updatedAt: serverTimestamp(),
        });
        updated++;
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
  return updated;
}

export async function upsertCryptoCatalogBatch(
  userId: string,
  inputs: CryptoAssetInput[],
  existingIds?: Set<string>
): Promise<number> {
  const path = `users/${userId}/cryptoCatalog`;
  const validItems = inputs.filter((input) => {
    const sym = normalizeCryptoSymbol(input.symbol);
    return Boolean(sym && /^[A-Za-z0-9.\-_]{1,24}$/.test(sym));
  });
  if (validItems.length === 0) return 0;

  let existingSet = existingIds;
  if (!existingSet) {
    try {
      const snap = await getDocs(
        query(collection(db, 'users', userId, 'cryptoCatalog'), where('ownerId', '==', userId))
      );
      existingSet = new Set(snap.docs.map((d) => d.id));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
      return 0;
    }
  }

  let createdCount = 0;
  try {
    for (let i = 0; i < validItems.length; i += 400) {
      const chunk = validItems.slice(i, i + 400);
      const batch = writeBatch(db);
      let ops = 0;
      for (const input of chunk) {
        const symbol = normalizeCryptoSymbol(input.symbol);
        const baseCode = normalizeCryptoBaseCode(input.baseCode || symbol);
        const assetId = toSymbolDocId(symbol);
        const ref = doc(db, 'users', userId, 'cryptoCatalog', assetId);
        const fallbackRisk =
          input.riskLevel ||
          (input.category === 'STABLECOIN'
            ? 'BASSO'
            : input.riskTier === 'HIGH_BETA'
              ? 'MOLTO_ALTO'
              : 'ALTO');

        if (existingSet.has(assetId)) {
          batch.update(ref, {
            coingeckoId: input.coingeckoId.trim().toLowerCase().slice(0, 80),
            name: input.name.trim().slice(0, 120),
            category: input.category,
            riskTier: input.riskTier,
            riskLevel: fallbackRisk,
            active: Boolean(input.active),
            inWatchlist: Boolean(input.inWatchlist),
            note: input.note.trim().slice(0, 400),
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(ref, {
            ownerId: userId,
            symbol,
            baseCode,
            coingeckoId: input.coingeckoId.trim().toLowerCase().slice(0, 80),
            name: input.name.trim().slice(0, 120),
            category: input.category,
            riskTier: input.riskTier,
            riskLevel: fallbackRisk,
            active: Boolean(input.active),
            inWatchlist: Boolean(input.inWatchlist),
            note: input.note.trim().slice(0, 400),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          createdCount++;
          existingSet.add(assetId);
        }
        ops++;
      }
      if (ops > 0) {
        await batch.commit();
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
  return createdCount;
}

export async function deleteCryptoCatalogAsset(userId: string, assetId: string): Promise<void> {
  const path = `users/${userId}/cryptoCatalog/${assetId}`;
  const ref = doc(db, 'users', userId, 'cryptoCatalog', assetId);
  try {
    await deleteDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeCryptoTransactions(
  userId: string,
  onData: (txs: CryptoTransaction[]) => void
): Unsubscribe {
  const path = `users/${userId}/cryptoTransactions`;
  const q = query(
    collection(db, 'users', userId, 'cryptoTransactions'),
    where('ownerId', '==', userId)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ ...(d.data() as Omit<CryptoTransaction, 'id'>), id: d.id })));
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function createCryptoTransaction(
  userId: string,
  input: CryptoTransactionInput
): Promise<string> {
  const colRef = collection(db, 'users', userId, 'cryptoTransactions');
  const newRef = doc(colRef);
  const path = `users/${userId}/cryptoTransactions/${newRef.id}`;
  try {
    await setDoc(newRef, {
      ownerId: userId,
      portfolioId: 'crypto',
      type: input.type,
      symbol: normalizeCryptoSymbol(input.symbol).slice(0, 24),
      baseCode: normalizeCryptoBaseCode(input.baseCode || input.symbol).slice(0, 16),
      assetName: input.assetName.trim().slice(0, 120),
      category: input.category,
      currency: input.currency,
      fxRateToEur: Number(input.fxRateToEur),
      date: input.date,
      quantity: Number(input.quantity),
      price: Number(input.price),
      feeEur: Number(input.feeEur),
      note: input.note.trim().slice(0, 500),
      source: input.source,
      suggestionId: input.suggestionId.trim().slice(0, 128),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return newRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCryptoTransaction(
  userId: string,
  txId: string,
  input: CryptoTransactionInput
): Promise<void> {
  const path = `users/${userId}/cryptoTransactions/${txId}`;
  const ref = doc(db, 'users', userId, 'cryptoTransactions', txId);
  try {
    await updateDoc(ref, {
      type: input.type,
      symbol: normalizeCryptoSymbol(input.symbol).slice(0, 24),
      baseCode: normalizeCryptoBaseCode(input.baseCode || input.symbol).slice(0, 16),
      assetName: input.assetName.trim().slice(0, 120),
      category: input.category,
      currency: input.currency,
      fxRateToEur: Number(input.fxRateToEur),
      date: input.date,
      quantity: Number(input.quantity),
      price: Number(input.price),
      feeEur: Number(input.feeEur),
      note: input.note.trim().slice(0, 500),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCryptoTransaction(userId: string, txId: string): Promise<void> {
  const path = `users/${userId}/cryptoTransactions/${txId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'cryptoTransactions', txId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeCryptoQuotes(
  userId: string,
  onData: (quotes: CryptoQuote[]) => void
): Unsubscribe {
  const path = `users/${userId}/cryptoQuotes`;
  const q = query(
    collection(db, 'users', userId, 'cryptoQuotes'),
    where('ownerId', '==', userId)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ ...(d.data() as Omit<CryptoQuote, 'id'>), id: d.id })));
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function saveCryptoQuotesBatch(
  userId: string,
  items: Array<Omit<CryptoQuote, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>>
): Promise<void> {
  if (items.length === 0) return;
  const path = `users/${userId}/cryptoQuotes`;
  try {
    for (const item of items) {
      const id = toSymbolDocId(item.symbolKey);
      const ref = doc(db, 'users', userId, 'cryptoQuotes', id);
      const snap = await getDoc(ref);
      const clampPct = (v: number | null | undefined, maxVal: number): number | null =>
        typeof v === 'number' && Number.isFinite(v)
          ? Math.max(-100, Math.min(maxVal, v))
          : null;
      const clampSupply = (v: number | null | undefined): number | null =>
        typeof v === 'number' && Number.isFinite(v) && v >= 0
          ? Math.min(100000000000000000, v)
          : null;

      const sharedFields = {
        baseCode: item.baseCode.slice(0, 16),
        priceEur: Math.max(0, Math.min(100000000, item.priceEur)),
        priceUsd: Math.max(0, Math.min(100000000, item.priceUsd)),
        change24hPct: Math.max(-100, Math.min(100000, item.change24hPct)),
        change7dPct: Math.max(-100, Math.min(100000, item.change7dPct)),
        change30dPct: clampPct(item.change30dPct, 1000000),
        change1yPct: clampPct(item.change1yPct, 10000000),
        marketCapEur: Math.max(0, Math.min(100000000000000, item.marketCapEur)),
        volume24hEur: Math.max(0, Math.min(100000000000000, item.volume24hEur)),
        athEur: Math.max(0, Math.min(100000000, item.athEur)),
        athChangePct: Math.max(-100, Math.min(10000, item.athChangePct)),
        circulatingSupply: clampSupply(item.circulatingSupply),
        maxSupply: clampSupply(item.maxSupply),
        provider: item.provider.slice(0, 40),
        fetchedAtIso: item.fetchedAtIso.slice(0, 40),
        fetchedAtMs: item.fetchedAtMs,
      };
      if (snap.exists()) {
        await updateDoc(ref, {
          ...sharedFields,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          ownerId: userId,
          symbolKey: item.symbolKey.slice(0, 24),
          ...sharedFields,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeCryptoHistory(
  userId: string,
  onData: (series: CryptoHistorySeries[]) => void
): Unsubscribe {
  const path = `users/${userId}/cryptoHistory`;
  const q = query(
    collection(db, 'users', userId, 'cryptoHistory'),
    where('ownerId', '==', userId)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => ({ ...(d.data() as Omit<CryptoHistorySeries, 'id'>), id: d.id }))
      );
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function upsertCryptoHistorySeries(
  userId: string,
  series: Omit<CryptoHistorySeries, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<void> {
  const docId = toSymbolDocId(series.symbolKey);
  const path = `users/${userId}/cryptoHistory/${docId}`;
  const ref = doc(db, 'users', userId, 'cryptoHistory', docId);
  const trimmedBars = series.bars.slice(-365);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        currency: 'EUR',
        startDate: series.startDate,
        endDate: series.endDate,
        provider: series.provider.slice(0, 40),
        fetchedAtIso: series.fetchedAtIso.slice(0, 40),
        fetchedAtMs: series.fetchedAtMs,
        bars: trimmedBars,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: userId,
        symbolKey: series.symbolKey.slice(0, 24),
        currency: 'EUR',
        startDate: series.startDate,
        endDate: series.endDate,
        provider: series.provider.slice(0, 40),
        fetchedAtIso: series.fetchedAtIso.slice(0, 40),
        fetchedAtMs: series.fetchedAtMs,
        bars: trimmedBars,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeCryptoMarketPulse(
  userId: string,
  onData: (pulse: CryptoMarketPulse | null) => void
): Unsubscribe {
  const path = `users/${userId}/cryptoMarketPulse/current`;
  return onSnapshot(
    doc(db, 'users', userId, 'cryptoMarketPulse', 'current'),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
      } else {
        onData({ ...(snap.data() as Omit<CryptoMarketPulse, 'id'>), id: snap.id });
      }
    },
    (error) => handleFirestoreError(error, OperationType.GET, path)
  );
}

export async function upsertCryptoMarketPulse(
  userId: string,
  pulse: Omit<CryptoMarketPulse, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<void> {
  const path = `users/${userId}/cryptoMarketPulse/current`;
  const ref = doc(db, 'users', userId, 'cryptoMarketPulse', 'current');
  const clampCorr = (v: number | null | undefined): number | null =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : null;
  const payload = {
    fearGreedValue: Math.max(0, Math.min(100, Number(pulse.fearGreedValue) || 50)),
    fearGreedLabel: pulse.fearGreedLabel.slice(0, 40),
    btcDominancePct: Math.max(0, Math.min(100, Number(pulse.btcDominancePct) || 0)),
    ethDominancePct: Math.max(0, Math.min(100, Number(pulse.ethDominancePct) || 0)),
    totalMarketCapEur: Math.max(0, Math.min(100000000000000, Number(pulse.totalMarketCapEur) || 0)),
    marketCapChange24hPct: Math.max(-100, Math.min(10000, Number(pulse.marketCapChange24hPct) || 0)),
    corrSp50030d: clampCorr(pulse.corrSp50030d),
    corrNasdaq30d: clampCorr(pulse.corrNasdaq30d),
    btcHashRateEhS:
      typeof pulse.btcHashRateEhS === 'number' && Number.isFinite(pulse.btcHashRateEhS) && pulse.btcHashRateEhS >= 0
        ? Math.min(100000, pulse.btcHashRateEhS)
        : null,
    btcActiveAddresses24h:
      typeof pulse.btcActiveAddresses24h === 'number' &&
      Number.isFinite(pulse.btcActiveAddresses24h) &&
      pulse.btcActiveAddresses24h >= 0
        ? Math.min(100000000, Math.round(pulse.btcActiveAddresses24h))
        : null,
    exchangeFlowsStatus: (pulse.exchangeFlowsStatus || 'Non disponibile (API gratuita senza dati exchange flow)').slice(0, 120),
    providerStatuses: (pulse.providerStatuses || []).slice(0, 8).map((p) => ({
      provider: (p.provider || 'Sconosciuto').slice(0, 40),
      status: p.status,
      detail: (p.detail || '').slice(0, 160),
    })),
    cycleRegime: pulse.cycleRegime,
    summary: pulse.summary.slice(0, 600),
    drivers: pulse.drivers.slice(0, 8).map((d) => d.slice(0, 240)),
    provider: pulse.provider.slice(0, 60),
    updatedAtIso: pulse.updatedAtIso.slice(0, 40),
    updatedAtMs: Number(pulse.updatedAtMs),
  };
  try {
    const snap = await getDoc(ref);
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
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeCryptoNews(
  userId: string,
  onData: (items: CryptoNewsItem[]) => void
): Unsubscribe {
  const path = `users/${userId}/cryptoNews`;
  const q = query(
    collection(db, 'users', userId, 'cryptoNews'),
    where('ownerId', '==', userId)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ ...(d.data() as Omit<CryptoNewsItem, 'id'>), id: d.id }))
        .sort((a, b) => b.publishedDate.localeCompare(a.publishedDate) || b.fetchedAtMs - a.fetchedAtMs);
      onData(items);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

function newsHashId(
  item: Pick<CryptoNewsItem, 'title' | 'publishedDate' | 'contentHash'>
): string {
  if (item.contentHash && /^[a-zA-Z0-9_\-]{6,64}$/.test(item.contentHash)) {
    return item.contentHash;
  }
  const raw = `${item.publishedDate}_${item.title}`
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 48);
  return `cn_${raw || Date.now()}`;
}

export async function upsertCryptoNewsBatch(
  userId: string,
  items: Array<Omit<CryptoNewsItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>>
): Promise<number> {
  if (items.length === 0) return 0;
  const path = `users/${userId}/cryptoNews`;
  let newInserted = 0;
  try {
    for (const item of items.slice(0, 18)) {
      const id = newsHashId(item);
      const ref = doc(db, 'users', userId, 'cryptoNews', id);
      const snap = await getDoc(ref);
      const safeAssets = (item.relatedAssets || [])
        .map((a) => a.trim().toUpperCase().slice(0, 16))
        .filter(Boolean)
        .slice(0, 8);
      const safeHash =
        item.contentHash && /^[a-zA-Z0-9_\-]{0,64}$/.test(item.contentHash)
          ? item.contentHash
          : id.slice(0, 64);

      const cleanPayload = {
        contentHash: safeHash,
        title: (item.title || 'Notizia crypto').trim().slice(0, 200),
        summary: (item.summary || item.title || 'Aggiornamento mercato cripto.').trim().slice(0, 550),
        interpretation: (item.interpretation || '').trim().slice(0, 360),
        portfolioImpactNote: (item.portfolioImpactNote || '').trim().slice(0, 360),
        category: item.category,
        topicTag: item.topicTag || 'MERCATO',
        impactLevel: item.impactLevel,
        sentiment: item.sentiment,
        horizon: item.horizon || 'BREVE',
        sourceReliability: item.sourceReliability || 'MEDIA',
        newsType: item.newsType || 'FATTO',
        isUnconfirmed: Boolean(item.isUnconfirmed),
        publishedDate: /^\d{4}-\d{2}-\d{2}$/.test(item.publishedDate)
          ? item.publishedDate
          : getTodayIsoDate(),
        publishedAtMs:
          typeof item.publishedAtMs === 'number' && Number.isFinite(item.publishedAtMs) && item.publishedAtMs >= 0
            ? Math.round(item.publishedAtMs)
            : item.fetchedAtMs,
        sourceName: (item.sourceName || 'RSS Crypto').trim().slice(0, 80),
        sourceUrl: /^https?:\/\/[^\s]+$/.test(item.sourceUrl || '')
          ? item.sourceUrl.slice(0, 500)
          : '',
        relatedAssets: safeAssets,
        provider: item.provider || 'RSS',
        fetchedAtIso: item.fetchedAtIso.slice(0, 40),
        fetchedAtMs: Math.max(0, Math.round(item.fetchedAtMs)),
      };
      if (snap.exists()) {
        await updateDoc(ref, { ...cleanPayload, updatedAt: serverTimestamp() });
      } else {
        newInserted += 1;
        await setDoc(ref, {
          ownerId: userId,
          ...cleanPayload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }
    return newInserted;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
    return newInserted;
  }
}

function sanitizeRssSourcesList(sources: CryptoRssSourceConfig[]): CryptoRssSourceConfig[] {
  return sources.slice(0, 25).map((s) => ({
    id: (s.id || 'custom').replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 64) || 'custom',
    name: (s.name || 'Feed RSS').trim().slice(0, 80) || 'Feed RSS',
    url: s.url.trim().slice(0, 300),
    kind: s.kind,
    defaultReliability: s.defaultReliability,
    enabled: Boolean(s.enabled),
    custom: Boolean(s.custom),
  }));
}

function sanitizeRssStatusesList(statuses: CryptoRssSourceStatus[]): CryptoRssSourceStatus[] {
  return statuses.slice(0, 25).map((s) => ({
    sourceId: (s.sourceId || 'custom').replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 64) || 'custom',
    sourceName: (s.sourceName || 'Feed RSS').trim().slice(0, 80) || 'Feed RSS',
    url: (s.url || '').trim().slice(0, 300),
    kind: s.kind,
    enabled: Boolean(s.enabled),
    status: s.status,
    itemsFetched: Math.max(0, Math.min(500, Math.round(s.itemsFetched || 0))),
    lastAttemptIso: (s.lastAttemptIso || '').slice(0, 40),
    lastSuccessIso: (s.lastSuccessIso || '').slice(0, 40),
    detail: (s.detail || '').slice(0, 160),
  }));
}

export async function ensureDefaultCryptoNewsMeta(
  userId: string
): Promise<CryptoNewsMetaConfig> {
  const path = `users/${userId}/cryptoNewsMeta/config`;
  const ref = doc(db, 'users', userId, 'cryptoNewsMeta', 'config');
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const defaults = buildDefaultCryptoNewsMeta(userId);
      await setDoc(ref, {
        ...defaults,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return { ...defaults, id: 'config' };
    }
    const existing = snap.data() as CryptoNewsMetaConfig;
    return {
      ...buildDefaultCryptoNewsMeta(userId),
      ...existing,
      id: 'config',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeCryptoNewsMeta(
  userId: string,
  onData: (meta: CryptoNewsMetaConfig | null) => void
): Unsubscribe {
  const path = `users/${userId}/cryptoNewsMeta/config`;
  return onSnapshot(
    doc(db, 'users', userId, 'cryptoNewsMeta', 'config'),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
      } else {
        onData({ ...(snap.data() as CryptoNewsMetaConfig), id: snap.id });
      }
    },
    (error) => handleFirestoreError(error, OperationType.GET, path)
  );
}

export async function upsertCryptoNewsMeta(
  userId: string,
  updates: Partial<Omit<CryptoNewsMetaConfig, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>>
): Promise<void> {
  const path = `users/${userId}/cryptoNewsMeta/config`;
  const ref = doc(db, 'users', userId, 'cryptoNewsMeta', 'config');
  try {
    const current = await ensureDefaultCryptoNewsMeta(userId);
    const merged = {
      lastSyncAtIso: (updates.lastSyncAtIso ?? current.lastSyncAtIso ?? '').slice(0, 40),
      lastSyncAtMs: Math.max(0, Math.round(updates.lastSyncAtMs ?? current.lastSyncAtMs ?? 0)),
      previousOpenedAtIso: (updates.previousOpenedAtIso ?? current.previousOpenedAtIso ?? '').slice(0, 40),
      previousOpenedAtMs: Math.max(0, Math.round(updates.previousOpenedAtMs ?? current.previousOpenedAtMs ?? 0)),
      lastNewItemsCount: Math.max(
        0,
        Math.min(10000, Math.round(updates.lastNewItemsCount ?? current.lastNewItemsCount ?? 0))
      ),
      sources: sanitizeRssSourcesList(updates.sources ?? current.sources ?? DEFAULT_CRYPTO_RSS_SOURCES),
      sourceStatuses: sanitizeRssStatusesList(updates.sourceStatuses ?? current.sourceStatuses ?? []),
    };
    await updateDoc(ref, {
      ...merged,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeCryptoStrategySuggestions(
  userId: string,
  onData: (items: CryptoStrategySuggestionRecord[]) => void
): Unsubscribe {
  const path = `users/${userId}/cryptoStrategySuggestions`;
  const q = query(
    collection(db, 'users', userId, 'cryptoStrategySuggestions'),
    where('ownerId', '==', userId)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({
          ...(d.data() as Omit<CryptoStrategySuggestionRecord, 'id'>),
          id: d.id,
        }))
        .sort((a, b) => (b.decidedAtMs || b.createdAtMs) - (a.decidedAtMs || a.createdAtMs));
      onData(items);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function saveCryptoStrategySuggestionDecision(params: {
  userId: string;
  suggestion: CryptoStrategySuggestion;
  status: CryptoStrategyDecisionStatus;
  decisionNote?: string;
  linkedTransactionId?: string;
}): Promise<void> {
  const { userId, suggestion, status, decisionNote = '', linkedTransactionId = '' } = params;
  const safeKey = (suggestion.suggestionKey || '').replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 100);
  if (!safeKey) {
    throw new Error('Chiave suggerimento cripto non valida.');
  }

  const path = `users/${userId}/cryptoStrategySuggestions/${safeKey}`;
  const ref = doc(db, 'users', userId, 'cryptoStrategySuggestions', safeKey);
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const safeSymbol = normalizeCryptoSymbol(suggestion.symbol).slice(0, 24);
  const safeBaseCode = normalizeCryptoBaseCode(suggestion.baseCode || safeSymbol).slice(0, 16);
  const safeLinkedId = linkedTransactionId.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128);

  const mutableFields = {
    portfolioId: 'crypto' as const,
    action: suggestion.action,
    assetName: suggestion.assetName.trim().slice(0, 120) || safeBaseCode,
    category: suggestion.category,
    suggestedPriceEur: Math.max(0, Math.min(100000000, Number(suggestion.suggestedPriceEur) || 0)),
    suggestedQuantity: Math.max(1e-8, Math.min(100000000000, Number(suggestion.suggestedQuantity) || 0.0001)),
    suggestedAmountEur: Math.max(0, Math.min(100000000, Number(suggestion.suggestedAmountEur) || 0)),
    estimatedFeeEur: Math.max(0, Math.min(1000000, Number(suggestion.estimatedFeeEur) || 0)),
    compositeScore: Math.max(0, Math.min(100, Number(suggestion.compositeScore) || 50)),
    confidence: suggestion.confidence,
    rationale: suggestion.rationale.trim().slice(0, 700) || 'Segnale strategico cripto.',
    riskNote: suggestion.riskNote.trim().slice(0, 400),
    status,
    decisionNote: decisionNote.trim().slice(0, 300),
    decidedAtIso: status === 'PENDING' ? '' : nowIso,
    decidedAtMs: status === 'PENDING' ? 0 : nowMs,
    linkedTransactionId: status === 'APPLIED' ? safeLinkedId : '',
  };

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        ...mutableFields,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: userId,
        suggestionKey: safeKey,
        symbol: safeSymbol,
        baseCode: safeBaseCode,
        ...mutableFields,
        createdAtIso: nowIso,
        createdAtMs: nowMs,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function resetCryptoStrategySuggestionStatus(
  userId: string,
  record: CryptoStrategySuggestionRecord
): Promise<void> {
  const path = `users/${userId}/cryptoStrategySuggestions/${record.id}`;
  const ref = doc(db, 'users', userId, 'cryptoStrategySuggestions', record.id);
  try {
    await updateDoc(ref, {
      portfolioId: 'crypto',
      action: record.action,
      assetName: record.assetName,
      category: record.category,
      suggestedPriceEur: record.suggestedPriceEur,
      suggestedQuantity: record.suggestedQuantity,
      suggestedAmountEur: record.suggestedAmountEur,
      estimatedFeeEur: record.estimatedFeeEur,
      compositeScore: record.compositeScore,
      confidence: record.confidence,
      rationale: record.rationale,
      riskNote: record.riskNote,
      status: 'PENDING',
      decisionNote: '',
      decidedAtIso: '',
      decidedAtMs: 0,
      linkedTransactionId: '',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function resetCryptoPortfolioData(
  userId: string,
  includeCache: boolean
): Promise<void> {
  for (const col of ['cryptoTransactions', 'cryptoStrategySuggestions']) {
    const path = `users/${userId}/${col}`;
    try {
      const snap = await getDocs(
        query(collection(db, 'users', userId, col), where('ownerId', '==', userId))
      );
      if (!snap.empty) {
        const batch = writeBatch(db);
        for (const d of snap.docs) batch.delete(d.ref);
        await batch.commit();
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  }

  const defaults = getDefaultCryptoSettings(userId);
  const { ownerId: _o, createdAt: _c, updatedAt: _u, ...rest } = defaults;
  rest.startDate = getTodayIsoDate();
  await updateCryptoSettings(userId, rest);

  if (includeCache) {
    for (const col of ['cryptoQuotes', 'cryptoHistory', 'cryptoNews']) {
      try {
        const snap = await getDocs(
          query(collection(db, 'users', userId, col), where('ownerId', '==', userId))
        );
        if (!snap.empty) {
          const batch = writeBatch(db);
          for (const d of snap.docs) batch.delete(d.ref);
          await batch.commit();
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `users/${userId}/${col}`);
      }
    }
  }
}
