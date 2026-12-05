import {
  collection,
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
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { getDefaultCryptoSettings } from '../lib/cryptoEngine';
import { getDefaultPortfolioSettings, getTodayIsoDate } from '../lib/portfolioEngine';
import { CryptoPortfolioSettings } from '../types/crypto';
import {
  PORTFOLIO_DESCRIPTORS,
  PortfolioId,
  PortfolioMigrationCollectionCount,
  PortfolioMigrationSummary,
  PortfolioRegistryRecord,
  PortfolioSettings,
  VALIDATION_LIMITS,
} from '../types/portfolio';

const TITOLI_MIGRATION_SOURCES: Array<{
  kind: 'doc' | 'collection';
  collection: string;
  docId?: string;
  label: string;
}> = [
  { kind: 'doc', collection: 'settings', docId: 'portfolio', label: 'Impostazioni & Regole Rischio' },
  { kind: 'collection', collection: 'transactions', label: 'Operazioni registrate' },
  { kind: 'collection', collection: 'positionRefs', label: 'Prezzi di riferimento' },
  { kind: 'collection', collection: 'strategySuggestions', label: 'Suggerimenti strategia (storico)' },
  { kind: 'doc', collection: 'strategyMeta', docId: 'current', label: 'Profilo & snapshot strategia' },
  { kind: 'collection', collection: 'alerts', label: 'Allarmi di portafoglio' },
  { kind: 'collection', collection: 'savedBacktests', label: 'Backtest salvati' },
  { kind: 'collection', collection: 'portfolioReports', label: 'Report archiviati' },
];

function safeIsoDate(raw: string | undefined): string {
  return raw && VALIDATION_LIMITS.DATE_REGEX.test(raw) ? raw : getTodayIsoDate();
}

export function subscribePortfoliosRegistry(
  userId: string,
  onData: (records: Partial<Record<PortfolioId, PortfolioRegistryRecord>>) => void
): Unsubscribe {
  const path = `users/${userId}/portfolios`;
  const q = query(collection(db, 'users', userId, 'portfolios'), where('ownerId', '==', userId));
  return onSnapshot(
    q,
    (snapshot) => {
      const next: Partial<Record<PortfolioId, PortfolioRegistryRecord>> = {};
      for (const d of snapshot.docs) {
        const data = d.data() as Omit<PortfolioRegistryRecord, 'id'>;
        if (d.id === 'titoli' || d.id === 'crypto') {
          next[d.id] = { ...data, id: d.id };
        }
      }
      onData(next);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function syncAndMigrateMultiPortfolios(userId: string): Promise<{
  summary: PortfolioMigrationSummary;
}> {
  const counts: PortfolioMigrationCollectionCount[] = [];
  let totalExistingDocs = 0;
  let totalNewlyTagged = 0;
  let totalAlreadyTagged = 0;

  let titoliSettingsData: Partial<PortfolioSettings> | null = null;

  for (const spec of TITOLI_MIGRATION_SOURCES) {
    if (spec.kind === 'doc' && spec.docId) {
      const path = `users/${userId}/${spec.collection}/${spec.docId}`;
      const ref = doc(db, 'users', userId, spec.collection, spec.docId);
      try {
        const snap = await getDoc(ref);
        if (!snap.exists()) {
          counts.push({
            label: spec.label,
            collection: spec.collection,
            totalDocs: 0,
            newlyTagged: 0,
            alreadyTagged: 0,
          });
          continue;
        }
        const raw = snap.data() as Record<string, unknown>;
        if (spec.collection === 'settings') {
          titoliSettingsData = raw as Partial<PortfolioSettings>;
        }
        const already = raw.portfolioId === 'titoli';
        if (!already) {
          await updateDoc(ref, {
            portfolioId: 'titoli',
            updatedAt: serverTimestamp(),
          });
        }
        counts.push({
          label: spec.label,
          collection: spec.collection,
          totalDocs: 1,
          newlyTagged: already ? 0 : 1,
          alreadyTagged: already ? 1 : 0,
        });
        totalExistingDocs += 1;
        totalNewlyTagged += already ? 0 : 1;
        totalAlreadyTagged += already ? 1 : 0;
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    } else {
      const path = `users/${userId}/${spec.collection}`;
      try {
        const snap = await getDocs(
          query(collection(db, 'users', userId, spec.collection), where('ownerId', '==', userId))
        );
        const untaggedRefs = snap.docs.filter((d) => {
          const raw = d.data() as Record<string, unknown>;
          return raw.portfolioId !== 'titoli';
        });

        for (let i = 0; i < untaggedRefs.length; i += 350) {
          const chunk = untaggedRefs.slice(i, i + 350);
          const batch = writeBatch(db);
          for (const d of chunk) {
            batch.update(d.ref, {
              portfolioId: 'titoli',
              updatedAt: serverTimestamp(),
            });
          }
          await batch.commit();
        }

        const totalDocs = snap.size;
        const newlyTagged = untaggedRefs.length;
        const alreadyTagged = Math.max(0, totalDocs - newlyTagged);

        counts.push({
          label: spec.label,
          collection: spec.collection,
          totalDocs,
          newlyTagged,
          alreadyTagged,
        });
        totalExistingDocs += totalDocs;
        totalNewlyTagged += newlyTagged;
        totalAlreadyTagged += alreadyTagged;
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    }
  }

  // Ensure existing crypto settings & transactions carry portfolioId: 'crypto'
  let cryptoSettingsData: Partial<CryptoPortfolioSettings> | null = null;
  const cryptoSettingsPath = `users/${userId}/cryptoSettings/main`;
  const cryptoSettingsRef = doc(db, 'users', userId, 'cryptoSettings', 'main');
  try {
    const csSnap = await getDoc(cryptoSettingsRef);
    if (csSnap.exists()) {
      const raw = csSnap.data() as Partial<CryptoPortfolioSettings>;
      cryptoSettingsData = raw;
      if (raw.portfolioId !== 'crypto') {
        await updateDoc(cryptoSettingsRef, {
          portfolioId: 'crypto',
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, cryptoSettingsPath);
  }

  const cryptoTxPath = `users/${userId}/cryptoTransactions`;
  try {
    const cryptoTxSnap = await getDocs(
      query(collection(db, 'users', userId, 'cryptoTransactions'), where('ownerId', '==', userId))
    );
    const untaggedCryptoTxs = cryptoTxSnap.docs.filter((d) => {
      const raw = d.data() as Record<string, unknown>;
      return raw.portfolioId !== 'crypto';
    });
    for (let i = 0; i < untaggedCryptoTxs.length; i += 350) {
      const chunk = untaggedCryptoTxs.slice(i, i + 350);
      const batch = writeBatch(db);
      for (const d of chunk) {
        batch.update(d.ref, {
          portfolioId: 'crypto',
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, cryptoTxPath);
  }

  const defaultTitoli = getDefaultPortfolioSettings(userId);
  const defaultCrypto = getDefaultCryptoSettings(userId);
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  // Upsert canonical Titoli portfolio registry doc preserving verifiable migration audit
  const titoliRegPath = `users/${userId}/portfolios/titoli`;
  const titoliRegRef = doc(db, 'users', userId, 'portfolios', 'titoli');
  let finalSummary: PortfolioMigrationSummary = {
    completedAtIso: nowIso,
    completedAtMs: nowMs,
    totalExistingDocs,
    totalNewlyTagged,
    totalAlreadyTagged,
    dataLostCount: 0,
    collections: counts,
  };

  try {
    const existingReg = await getDoc(titoliRegRef);
    const titoliCap = Number.isFinite(Number(titoliSettingsData?.initialCapital))
      ? Number(titoliSettingsData?.initialCapital)
      : defaultTitoli.initialCapital;
    const titoliStart = safeIsoDate(titoliSettingsData?.startDate || defaultTitoli.startDate);

    if (existingReg.exists()) {
      const prev = existingReg.data() as Partial<PortfolioRegistryRecord>;
      const prevSum = prev.migrationSummary;
      if (prevSum && totalNewlyTagged === 0) {
        // Keep timestamp and cumulative migrated counts from initial run while refreshing live totals
        const prevMap = new Map(prevSum.collections.map((c) => [c.collection, c]));
        finalSummary = {
          completedAtIso: prevSum.completedAtIso || nowIso,
          completedAtMs: prevSum.completedAtMs || nowMs,
          totalExistingDocs,
          totalNewlyTagged: prevSum.totalNewlyTagged,
          totalAlreadyTagged: totalExistingDocs,
          dataLostCount: 0,
          collections: counts.map((c) => ({
            ...c,
            newlyTagged: prevMap.get(c.collection)?.newlyTagged ?? c.newlyTagged,
          })),
        };
      }
      await updateDoc(titoliRegRef, {
        name: PORTFOLIO_DESCRIPTORS.titoli.name,
        initialCapital: titoliCap,
        startDate: titoliStart,
        accentTheme: 'slate',
        status: 'ACTIVE',
        migrationSummary: finalSummary,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(titoliRegRef, {
        ownerId: userId,
        portfolioId: 'titoli',
        name: PORTFOLIO_DESCRIPTORS.titoli.name,
        baseCurrency: 'EUR',
        initialCapital: titoliCap,
        startDate: titoliStart,
        accentTheme: 'slate',
        status: 'ACTIVE',
        migrationSummary: finalSummary,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, titoliRegPath);
  }

  // Upsert canonical Crypto portfolio registry doc (starts at 100.000 EUR, completely isolated)
  const cryptoRegPath = `users/${userId}/portfolios/crypto`;
  const cryptoRegRef = doc(db, 'users', userId, 'portfolios', 'crypto');
  try {
    const existingCryptoReg = await getDoc(cryptoRegRef);
    const cryptoCap = Number.isFinite(Number(cryptoSettingsData?.initialCapital))
      ? Number(cryptoSettingsData?.initialCapital)
      : defaultCrypto.initialCapital;
    const cryptoStart = safeIsoDate(cryptoSettingsData?.startDate || defaultCrypto.startDate);

    if (existingCryptoReg.exists()) {
      await updateDoc(cryptoRegRef, {
        name: PORTFOLIO_DESCRIPTORS.crypto.name,
        initialCapital: cryptoCap,
        startDate: cryptoStart,
        accentTheme: 'amber',
        status: 'ACTIVE',
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(cryptoRegRef, {
        ownerId: userId,
        portfolioId: 'crypto',
        name: PORTFOLIO_DESCRIPTORS.crypto.name,
        baseCurrency: 'EUR',
        initialCapital: cryptoCap,
        startDate: cryptoStart,
        accentTheme: 'amber',
        status: 'ACTIVE',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, cryptoRegPath);
  }

  return { summary: finalSummary };
}

export async function syncPortfolioRegistryMetadata(params: {
  userId: string;
  portfolioId: PortfolioId;
  initialCapital: number;
  startDate: string;
}): Promise<void> {
  const { userId, portfolioId, initialCapital, startDate } = params;
  const path = `users/${userId}/portfolios/${portfolioId}`;
  const ref = doc(db, 'users', userId, 'portfolios', portfolioId);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        initialCapital: Number(initialCapital),
        startDate: safeIsoDate(startDate),
        updatedAt: serverTimestamp(),
      });
    } else {
      const desc = PORTFOLIO_DESCRIPTORS[portfolioId];
      await setDoc(ref, {
        ownerId: userId,
        portfolioId,
        name: desc.name,
        baseCurrency: 'EUR',
        initialCapital: Number(initialCapital),
        startDate: safeIsoDate(startDate),
        accentTheme: desc.accentTheme,
        status: 'ACTIVE',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
