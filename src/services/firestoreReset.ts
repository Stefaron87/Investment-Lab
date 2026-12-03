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
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { getDefaultPortfolioSettings, getTodayIsoDate } from '../lib/portfolioEngine';
import { seedInitialCatalogIfEmpty, updateMarketConfigState } from './firestoreCatalog';
import { ensureDefaultPortfolioSettings, updatePortfolioSettings } from './firestorePortfolio';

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

export interface ResetExperimentOptions {
  userId: string;
  includeCatalogAndCache: boolean;
}

export async function resetAllExperimentData(
  options: ResetExperimentOptions
): Promise<{ deletedDocs: number }> {
  const { userId, includeCatalogAndCache } = options;
  let deletedDocs = 0;

  // 1. Elimina tutte le raccolte operative e storiche dell'esperimento
  const coreCollections = [
    'transactions',
    'positionRefs',
    'alerts',
    'strategySuggestions',
    'savedBacktests',
    'portfolioReports',
    'dashboardPrefs',
  ];

  for (const col of coreCollections) {
    deletedDocs += await deleteCollectionForOwner(userId, col);
  }

  // 2. Ripristina impostazioni conto (100.000 €, data odierna, regole di default)
  const defaults = getDefaultPortfolioSettings(userId);
  const { ownerId: _o, createdAt: _c, updatedAt: _u, ...defaultUpdates } = defaults;
  defaultUpdates.startDate = getTodayIsoDate();

  const settingsRef = doc(db, 'users', userId, 'settings', 'portfolio');
  const settingsSnap = await getDoc(settingsRef);
  if (settingsSnap.exists()) {
    await updatePortfolioSettings(userId, defaultUpdates);
  } else {
    await ensureDefaultPortfolioSettings(userId);
  }

  // 3. Azzera lo snapshot baseline della strategia (allow delete: false nelle rules)
  const strategyMetaRef = doc(db, 'users', userId, 'strategyMeta', 'current');
  try {
    const strategyMetaSnap = await getDoc(strategyMetaRef);
    if (strategyMetaSnap.exists()) {
      const nowMs = Date.now();
      await updateDoc(strategyMetaRef, {
        riskProfile: 'BILANCIATO',
        portfolioValueEur: defaults.initialCapital,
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

  // 4. Opzionale: cancella anche cache mercato, notizie, operatori e ripristina catalogo iniziale
  if (includeCatalogAndCache) {
    const cacheCollections = [
      'marketQuotes',
      'marketHistory',
      'marketFundamentals',
      'marketNews',
      'marketEvents',
      'operatorHoldings',
      'catalog',
    ];

    for (const col of cacheCollections) {
      deletedDocs += await deleteCollectionForOwner(userId, col);
    }

    await seedInitialCatalogIfEmpty(userId);

    const marketConfigRef = doc(db, 'users', userId, 'marketMeta', 'config');
    const marketConfigSnap = await getDoc(marketConfigRef);
    if (marketConfigSnap.exists()) {
      await updateMarketConfigState(userId, {
        preferredProvider: 'AUTO',
        lastRefreshAtMs: 0,
        lastRefreshIso: '',
        lastRefreshStatus: 'IDLE',
        lastRefreshMessage: '',
        rotationCursor: 0,
      });
    }

    const macroRef = doc(db, 'users', userId, 'macroContext', 'current');
    try {
      const macroSnap = await getDoc(macroRef);
      if (macroSnap.exists()) {
        await updateDoc(macroRef, {
          regimeLabel: 'INCERTO',
          regimeSummary: '',
          ecbStance: '',
          fedStance: '',
          inflationOutlook: '',
          geopoliticalRisk: 'MODERATO',
          geopoliticalSummary: '',
          equityOutlook: '',
          bondOutlook: '',
          fxCommoditiesOutlook: '',
          keyDrivers: [],
          indicators: [],
          sources: [],
          provider: 'MARKET_ONLY',
          fetchedAtIso: '',
          fetchedAtMs: 0,
          warning: '',
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${userId}/macroContext/current`);
    }
  }

  return { deletedDocs };
}
