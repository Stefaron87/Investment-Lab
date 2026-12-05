import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  where,
  Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  BacktestConfig,
  BacktestResult,
  SavedBacktestRecord,
} from '../types/portfolio';

export function subscribeSavedBacktests(
  userId: string,
  onData: (items: SavedBacktestRecord[]) => void
): Unsubscribe {
  const path = `users/${userId}/savedBacktests`;
  const q = query(
    collection(db, 'users', userId, 'savedBacktests'),
    where('ownerId', '==', userId)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: SavedBacktestRecord[] = snapshot.docs
        .map((d) => ({
          ...(d.data() as Omit<SavedBacktestRecord, 'id'>),
          id: d.id,
        }))
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function saveBacktestRun(params: {
  userId: string;
  name: string;
  config: BacktestConfig;
  result: BacktestResult;
}): Promise<string> {
  const { userId, name, config, result } = params;
  const path = `users/${userId}/savedBacktests`;
  const cleanName = name.trim().slice(0, 120);
  if (!cleanName) {
    throw new Error('Inserisci un nome per salvare la simulazione di backtest.');
  }
  if (!result.canRun || !result.startDate || !result.endDate) {
    throw new Error('Esegui prima un backtest valido prima di salvarlo.');
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  const clampNum = (v: number, min: number, max: number) =>
    Math.min(max, Math.max(min, Number.isFinite(v) ? v : 0));

  try {
    const ref = await addDoc(collection(db, 'users', userId, 'savedBacktests'), {
      ownerId: userId,
      portfolioId: 'titoli',
      name: cleanName,
      strategyMode: config.strategyMode,
      horizon: config.horizon,
      rebalanceFrequency: config.rebalanceFrequency,
      initialCapital: clampNum(config.initialCapital, 100, 100000000),
      minCashPct: clampNum(config.minCashPct, 0, 100),
      stopLossPct: clampNum(config.stopLossPct, 0, 100),
      allocationsSummary: result.allocationsSummary.trim().slice(0, 400) || '-',
      startDate: result.startDate,
      endDate: result.endDate,
      finalValueEur: clampNum(result.finalValueEur, 0, 1000000000),
      totalReturnPct: clampNum(result.totalReturnPct, -100, 100000),
      grossReturnPct: clampNum(result.grossReturnPct, -100, 100000),
      sp500ReturnPct:
        result.sp500ReturnPct !== null
          ? clampNum(result.sp500ReturnPct, -100, 100000)
          : null,
      totalCommissionsEur: clampNum(result.totalCommissionsEur, 0, 10000000),
      tradesCount: Math.round(clampNum(result.tradesCount, 0, 5000)),
      maxDrawdownPct: clampNum(result.maxDrawdownPct, -100, 0),
      volatilityPct: clampNum(result.volatilityPct, 0, 1000),
      sharpeRatio:
        result.sharpeRatio !== null ? clampNum(result.sharpeRatio, -50, 50) : null,
      createdAtIso: nowIso,
      createdAtMs: nowMs,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
    return '';
  }
}

export async function deleteSavedBacktestRun(
  userId: string,
  backtestId: string
): Promise<void> {
  const path = `users/${userId}/savedBacktests/${backtestId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'savedBacktests', backtestId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
