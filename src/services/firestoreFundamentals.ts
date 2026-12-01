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
  FundamentalSectorWeight,
  FundamentalTopHolding,
  MarketFundamental,
} from '../types/portfolio';

function clampNullable(
  val: number | null | undefined,
  min: number,
  max: number
): number | null {
  if (typeof val !== 'number' || !Number.isFinite(val)) return null;
  if (val < min || val > max) return null;
  return val;
}

function sanitizeHoldings(items: FundamentalTopHolding[]): FundamentalTopHolding[] {
  return items
    .filter(
      (h) =>
        h &&
        typeof h.name === 'string' &&
        h.name.trim().length > 0 &&
        typeof h.weightPct === 'number' &&
        Number.isFinite(h.weightPct) &&
        h.weightPct >= 0 &&
        h.weightPct <= 100
    )
    .slice(0, 15)
    .map((h) => ({
      symbol: (h.symbol || '').trim().slice(0, 24),
      name: h.name.trim().slice(0, 120),
      weightPct: Number(h.weightPct.toFixed(2)),
    }));
}

function sanitizeSectorWeights(
  items: FundamentalSectorWeight[]
): FundamentalSectorWeight[] {
  return items
    .filter(
      (s) =>
        s &&
        typeof s.sector === 'string' &&
        s.sector.trim().length > 0 &&
        typeof s.weightPct === 'number' &&
        Number.isFinite(s.weightPct) &&
        s.weightPct >= 0 &&
        s.weightPct <= 100
    )
    .slice(0, 15)
    .map((s) => ({
      sector: s.sector.trim().slice(0, 60),
      weightPct: Number(s.weightPct.toFixed(2)),
    }));
}

export function subscribeMarketFundamentals(
  userId: string,
  onData: (items: MarketFundamental[]) => void
): Unsubscribe {
  const path = `users/${userId}/marketFundamentals`;
  const q = query(
    collection(db, 'users', userId, 'marketFundamentals'),
    where('ownerId', '==', userId)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: MarketFundamental[] = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<MarketFundamental, 'id'>),
        id: d.id,
      }));
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function upsertMarketFundamentalsBatch(
  userId: string,
  items: Array<Omit<MarketFundamental, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>>
): Promise<void> {
  if (items.length === 0) return;
  const path = `users/${userId}/marketFundamentals`;

  try {
    for (const item of items) {
      const cleanSymbol = item.symbolKey.trim().toUpperCase().slice(0, 40);
      const docId = toSymbolDocId(cleanSymbol);
      const ref = doc(db, 'users', userId, 'marketFundamentals', docId);
      const snap = await getDoc(ref);

      const payload = {
        symbolKey: cleanSymbol,
        assetType: item.assetType,
        currency: item.currency,
        provider: (item.provider || 'YAHOO').slice(0, 30),
        fetchedAtIso: (item.fetchedAtIso || '').slice(0, 40),
        fetchedAtMs: Math.max(0, Number(item.fetchedAtMs) || Date.now()),
        peTrailing: clampNullable(item.peTrailing, -10000, 100000),
        peForward: clampNullable(item.peForward, -10000, 100000),
        pbRatio: clampNullable(item.pbRatio, -1000, 10000),
        roePct: clampNullable(item.roePct, -10000, 100000),
        profitMarginPct: clampNullable(item.profitMarginPct, -1000, 1000),
        operatingMarginPct: clampNullable(item.operatingMarginPct, -1000, 1000),
        debtToEbitda: clampNullable(item.debtToEbitda, -1000, 10000),
        revenueGrowthPct: clampNullable(item.revenueGrowthPct, -1000, 100000),
        earningsGrowthPct: clampNullable(item.earningsGrowthPct, -1000, 100000),
        dividendYieldPct: clampNullable(item.dividendYieldPct, 0, 100),
        marketCap: clampNullable(item.marketCap, 0, 100000000000000),
        nextEarningsDate: (item.nextEarningsDate || '').trim().slice(0, 20),
        sector: (item.sector || '').trim().slice(0, 80),
        industry: (item.industry || '').trim().slice(0, 80),
        country: (item.country || '').trim().slice(0, 60),
        fundFamily: (item.fundFamily || '').trim().slice(0, 100),
        fundCategory: (item.fundCategory || '').trim().slice(0, 100),
        terPct: clampNullable(item.terPct, 0, 15),
        totalAssets: clampNullable(item.totalAssets, 0, 100000000000000),
        topHoldings: sanitizeHoldings(item.topHoldings || []),
        sectorWeights: sanitizeSectorWeights(item.sectorWeights || []),
        errorMessage: (item.errorMessage || '').trim().slice(0, 300),
      };

      if (snap.exists()) {
        await updateDoc(ref, {
          assetType: payload.assetType,
          currency: payload.currency,
          provider: payload.provider,
          fetchedAtIso: payload.fetchedAtIso,
          fetchedAtMs: payload.fetchedAtMs,
          peTrailing: payload.peTrailing,
          peForward: payload.peForward,
          pbRatio: payload.pbRatio,
          roePct: payload.roePct,
          profitMarginPct: payload.profitMarginPct,
          operatingMarginPct: payload.operatingMarginPct,
          debtToEbitda: payload.debtToEbitda,
          revenueGrowthPct: payload.revenueGrowthPct,
          earningsGrowthPct: payload.earningsGrowthPct,
          dividendYieldPct: payload.dividendYieldPct,
          marketCap: payload.marketCap,
          nextEarningsDate: payload.nextEarningsDate,
          sector: payload.sector,
          industry: payload.industry,
          country: payload.country,
          fundFamily: payload.fundFamily,
          fundCategory: payload.fundCategory,
          terPct: payload.terPct,
          totalAssets: payload.totalAssets,
          topHoldings: payload.topHoldings,
          sectorWeights: payload.sectorWeights,
          errorMessage: payload.errorMessage,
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
