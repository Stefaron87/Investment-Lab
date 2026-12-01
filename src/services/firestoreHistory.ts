import {
  collection,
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
import {
  CurrencyCode,
  HistoricalBar,
  MarketHistorySeries,
  VALIDATION_LIMITS,
} from '../types/portfolio';

const MAX_STORED_BARS = 500;

function sanitizeBars(bars: HistoricalBar[]): HistoricalBar[] {
  const byDate = new Map<string, number>();
  for (const bar of bars) {
    if (!bar || typeof bar.date !== 'string' || typeof bar.close !== 'number') continue;
    const d = bar.date.trim();
    if (!VALIDATION_LIMITS.DATE_REGEX.test(d)) continue;
    if (!Number.isFinite(bar.close) || bar.close < 0 || bar.close > 100000000) continue;
    byDate.set(d, bar.close);
  }
  return Array.from(byDate.entries())
    .sort(([dA], [dB]) => dA.localeCompare(dB))
    .map(([date, close]) => ({ date, close }))
    .slice(-MAX_STORED_BARS);
}

export function subscribeMarketHistory(
  userId: string,
  onData: (series: MarketHistorySeries[]) => void
): Unsubscribe {
  const path = `users/${userId}/marketHistory`;
  const q = query(
    collection(db, 'users', userId, 'marketHistory'),
    where('ownerId', '==', userId)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: MarketHistorySeries[] = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<MarketHistorySeries, 'id'>),
        id: d.id,
      }));
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function upsertMarketHistorySeries(
  userId: string,
  input: {
    symbolKey: string;
    currency: CurrencyCode;
    startDate: string;
    endDate: string;
    provider: string;
    fetchedAtIso: string;
    fetchedAtMs: number;
    bars: HistoricalBar[];
  }
): Promise<void> {
  const cleanSymbol = input.symbolKey.trim().toUpperCase().slice(0, 40);
  const docId = toSymbolDocId(cleanSymbol);
  const path = `users/${userId}/marketHistory/${docId}`;
  const ref = doc(db, 'users', userId, 'marketHistory', docId);

  try {
    const existingSnap = await getDoc(ref);
    let mergedBars = sanitizeBars(input.bars);
    let startDate = input.startDate;
    let endDate = input.endDate;

    if (existingSnap.exists()) {
      const existingData = existingSnap.data() as MarketHistorySeries;
      mergedBars = sanitizeBars([...(existingData.bars || []), ...mergedBars]);
      if (existingData.startDate && existingData.startDate < startDate) {
        startDate = existingData.startDate;
      }
      if (existingData.endDate && existingData.endDate > endDate) {
        endDate = existingData.endDate;
      }
    }

    if (mergedBars.length > 0) {
      const firstBarDate = mergedBars[0].date;
      const lastBarDate = mergedBars[mergedBars.length - 1].date;
      if (firstBarDate < startDate || !existingSnap.exists()) {
        // Keep requested coverage startDate if bars start shortly after (e.g. weekend/holiday)
        startDate = startDate <= firstBarDate ? startDate : firstBarDate;
      }
      if (lastBarDate > endDate) {
        endDate = lastBarDate;
      }
    }

    const payload = {
      symbolKey: cleanSymbol,
      currency: input.currency,
      startDate,
      endDate,
      provider: input.provider.slice(0, 30) || 'YAHOO',
      fetchedAtIso: input.fetchedAtIso.slice(0, 40),
      fetchedAtMs: Math.max(0, Number(input.fetchedAtMs) || Date.now()),
      bars: mergedBars,
    };

    if (existingSnap.exists()) {
      await updateDoc(ref, {
        currency: payload.currency,
        startDate: payload.startDate,
        endDate: payload.endDate,
        provider: payload.provider,
        fetchedAtIso: payload.fetchedAtIso,
        fetchedAtMs: payload.fetchedAtMs,
        bars: payload.bars,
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
