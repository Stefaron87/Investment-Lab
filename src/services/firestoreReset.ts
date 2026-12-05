import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { getDefaultCryptoSettings } from '../lib/cryptoEngine';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { getDefaultPortfolioSettings, getTodayIsoDate } from '../lib/portfolioEngine';
import { CryptoPortfolioSettings } from '../types/crypto';
import { PortfolioSettings } from '../types/portfolio';
import { updateMarketConfigState } from './firestoreCatalog';
import { ensureDefaultCryptoSetup, updateCryptoSettings } from './firestoreCrypto';
import { ensureDefaultPortfolioSettings, updatePortfolioSettings } from './firestorePortfolio';
import { syncPortfolioRegistryMetadata } from './firestorePortfolios';

export type ResetTargetScope = 'titoli' | 'crypto' | 'both';

export interface UnifiedResetOptions {
  userId: string;
  target: ResetTargetScope;
  newTitoliCapital?: number;
  newTitoliStartDate?: string;
  newCryptoCapital?: number;
  newCryptoStartDate?: string;
  includeCacheOnly?: boolean;
}

async function deleteCollectionForOwner(
  userId: string,
  subcollection: string
): Promise<number> {
  const path = `users/${userId}/${subcollection}`;
  try {
    const q = query(
      collection(db, 'users', userId, subcollection),
      where('ownerId', '==', userId)
    );
    const snap = await getDocs(q);
    if (snap.empty) return 0;

    let deleted = 0;
    const docs = snap.docs;
    for (let i = 0; i < docs.length; i += 400) {
      const chunk = docs.slice(i, i + 400);
      const batch = writeBatch(db);
      for (const d of chunk) {
        batch.delete(d.ref);
        deleted += 1;
      }
      await batch.commit();
    }
    return deleted;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

async function deleteReportsForPortfolio(
  userId: string,
  targetPortfolio: 'titoli' | 'crypto'
): Promise<number> {
  const path = `users/${userId}/portfolioReports`;
  try {
    const q = query(
      collection(db, 'users', userId, 'portfolioReports'),
      where('ownerId', '==', userId)
    );
    const snap = await getDocs(q);
    if (snap.empty) return 0;

    const matchingDocs = snap.docs.filter((d) => {
      const pid = (d.data() as { portfolioId?: string }).portfolioId || 'titoli';
      return pid === targetPortfolio;
    });
    if (matchingDocs.length === 0) return 0;

    let deleted = 0;
    for (let i = 0; i < matchingDocs.length; i += 400) {
      const chunk = matchingDocs.slice(i, i + 400);
      const batch = writeBatch(db);
      for (const d of chunk) {
        batch.delete(d.ref);
        deleted += 1;
      }
      await batch.commit();
    }
    return deleted;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function resetExperimentPortfolios(
  options: UnifiedResetOptions
): Promise<{ deletedDocs: number }> {
  const {
    userId,
    target,
    newTitoliCapital,
    newTitoliStartDate,
    newCryptoCapital,
    newCryptoStartDate,
    includeCacheOnly = false,
  } = options;

  let deletedDocs = 0;
  const today = getTodayIsoDate();

  // 1. Reset Titoli compartment (preserves catalog, commissions, risk rules & account)
  if (target === 'titoli' || target === 'both') {
    const titoliOperationalCollections = [
      'transactions',
      'positionRefs',
      'alerts',
      'strategySuggestions',
      'savedBacktests',
      'dashboardPrefs',
    ];
    for (const col of titoliOperationalCollections) {
      deletedDocs += await deleteCollectionForOwner(userId, col);
    }
    deletedDocs += await deleteReportsForPortfolio(userId, 'titoli');

    const defaultTitoli = getDefaultPortfolioSettings(userId);
    const settingsRef = doc(db, 'users', userId, 'settings', 'portfolio');
    const settingsSnap = await getDoc(settingsRef);
    const existingSettings = settingsSnap.exists()
      ? (settingsSnap.data() as PortfolioSettings)
      : defaultTitoli;

    const targetCap =
      typeof newTitoliCapital === 'number' && Number.isFinite(newTitoliCapital) && newTitoliCapital >= 0
        ? newTitoliCapital
        : existingSettings.initialCapital;
    const targetStart = newTitoliStartDate || today;

    if (settingsSnap.exists()) {
      const { ownerId: _o, createdAt: _c, updatedAt: _u, ...preserved } = existingSettings;
      await updatePortfolioSettings(userId, {
        ...preserved,
        initialCapital: targetCap,
        startDate: targetStart,
      });
    } else {
      await ensureDefaultPortfolioSettings(userId);
      const { ownerId: _o, createdAt: _c, updatedAt: _u, ...rest } = defaultTitoli;
      await updatePortfolioSettings(userId, {
        ...rest,
        initialCapital: targetCap,
        startDate: targetStart,
      });
    }

    await syncPortfolioRegistryMetadata({
      userId,
      portfolioId: 'titoli',
      initialCapital: targetCap,
      startDate: targetStart,
    }).catch(() => {});

    const strategyMetaRef = doc(db, 'users', userId, 'strategyMeta', 'current');
    try {
      const strategyMetaSnap = await getDoc(strategyMetaRef);
      if (strategyMetaSnap.exists()) {
        const prevMeta = strategyMetaSnap.data() as { riskProfile?: string };
        const nowMs = Date.now();
        await updateDoc(strategyMetaRef, {
          portfolioId: 'titoli',
          riskProfile: prevMeta.riskProfile || 'BILANCIATO',
          portfolioValueEur: targetCap,
          totalPnlPct: 0,
          cashPct: 100,
          sp500Price: 0,
          regimeLabel: '',
          activeAlertsCount: 0,
          highNewsCount: 0,
          topSuggestionKeys: [],
          snapshotAtIso: new Date(nowMs).toISOString(),
          snapshotAtMs: nowMs,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${userId}/strategyMeta/current`);
    }

    if (includeCacheOnly) {
      const cacheCollections = [
        'marketQuotes',
        'marketHistory',
        'marketFundamentals',
        'marketNews',
        'marketEvents',
        'operatorHoldings',
      ];
      for (const col of cacheCollections) {
        deletedDocs += await deleteCollectionForOwner(userId, col);
      }

      const marketConfigRef = doc(db, 'users', userId, 'marketMeta', 'config');
      const marketConfigSnap = await getDoc(marketConfigRef);
      if (marketConfigSnap.exists()) {
        await updateMarketConfigState(userId, {
          lastRefreshAtMs: 0,
          lastRefreshIso: '',
          lastRefreshStatus: 'IDLE',
          lastRefreshMessage: '',
          rotationCursor: 0,
        });
      }
    }
  }

  // 2. Reset Crypto compartment (preserves cryptoCatalog, tradingFeePct, risk rules & account)
  if (target === 'crypto' || target === 'both') {
    for (const col of ['cryptoTransactions', 'cryptoStrategySuggestions']) {
      deletedDocs += await deleteCollectionForOwner(userId, col);
    }
    deletedDocs += await deleteReportsForPortfolio(userId, 'crypto');

    const defaultCrypto = getDefaultCryptoSettings(userId);
    const cryptoSettingsRef = doc(db, 'users', userId, 'cryptoSettings', 'main');
    const cryptoSettingsSnap = await getDoc(cryptoSettingsRef);
    const existingCrypto = cryptoSettingsSnap.exists()
      ? (cryptoSettingsSnap.data() as CryptoPortfolioSettings)
      : defaultCrypto;

    const targetCryptoCap =
      typeof newCryptoCapital === 'number' && Number.isFinite(newCryptoCapital) && newCryptoCapital >= 0
        ? newCryptoCapital
        : existingCrypto.initialCapital;
    const targetCryptoStart = newCryptoStartDate || today;

    if (cryptoSettingsSnap.exists()) {
      const { ownerId: _o, createdAt: _c, updatedAt: _u, ...preserved } = existingCrypto;
      await updateCryptoSettings(userId, {
        ...preserved,
        initialCapital: targetCryptoCap,
        startDate: targetCryptoStart,
      });
    } else {
      await ensureDefaultCryptoSetup(userId);
      const { ownerId: _o, createdAt: _c, updatedAt: _u, ...rest } = defaultCrypto;
      await updateCryptoSettings(userId, {
        ...rest,
        initialCapital: targetCryptoCap,
        startDate: targetCryptoStart,
      });
    }

    await syncPortfolioRegistryMetadata({
      userId,
      portfolioId: 'crypto',
      initialCapital: targetCryptoCap,
      startDate: targetCryptoStart,
    }).catch(() => {});

    if (includeCacheOnly) {
      for (const col of ['cryptoQuotes', 'cryptoHistory', 'cryptoNews']) {
        deletedDocs += await deleteCollectionForOwner(userId, col);
      }
    }
  }

  return { deletedDocs };
}

export async function resetAllExperimentData(options: {
  userId: string;
  includeCatalogAndCache: boolean;
}): Promise<{ deletedDocs: number }> {
  return resetExperimentPortfolios({
    userId: options.userId,
    target: 'titoli',
    includeCacheOnly: options.includeCatalogAndCache,
  });
}
