import {
  addDoc,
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
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { normalizeSymbolKey } from '../lib/portfolioEngine';
import {
  MarketOperatorSnapshot,
  OperatorInsiderTradeItem,
  OperatorInstitutionItem,
  PortfolioReportDraft,
  PortfolioReportRecord,
} from '../types/portfolio';

function toDocIdFromSymbol(symbolKey: string): string {
  const safe = normalizeSymbolKey(symbolKey).replace(/[^a-zA-Z0-9_\-]/g, '_');
  return safe.slice(0, 120) || 'SYM';
}

export function subscribeOperatorHoldings(
  userId: string,
  onData: (items: MarketOperatorSnapshot[]) => void
): Unsubscribe {
  const path = `users/${userId}/operatorHoldings`;
  const q = query(
    collection(db, 'users', userId, 'operatorHoldings'),
    where('ownerId', '==', userId)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: MarketOperatorSnapshot[] = snapshot.docs
        .map((d) => ({
          ...(d.data() as Omit<MarketOperatorSnapshot, 'id'>),
          id: d.id,
        }))
        .sort((a, b) => b.fetchedAtMs - a.fetchedAtMs);
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function upsertOperatorHoldingsBatch(
  userId: string,
  items: Array<Omit<MarketOperatorSnapshot, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>>
): Promise<void> {
  const clampNum = (v: number | null, min: number, max: number): number | null => {
    if (v === null || typeof v !== 'number' || !Number.isFinite(v)) return null;
    return Math.min(max, Math.max(min, v));
  };

  for (const item of items) {
    const sym = normalizeSymbolKey(item.symbolKey).slice(0, 40);
    if (!sym) continue;
    const docId = toDocIdFromSymbol(sym);
    const path = `users/${userId}/operatorHoldings/${docId}`;
    const ref = doc(db, 'users', userId, 'operatorHoldings', docId);

    const sanitizedInstitutions: OperatorInstitutionItem[] = (item.topInstitutions || [])
      .slice(0, 12)
      .filter((inst) => inst.organization && inst.organization.trim().length > 0)
      .map((inst) => ({
        organization: inst.organization.trim().slice(0, 120),
        pctHeld: Math.min(100, Math.max(0, Number(inst.pctHeld) || 0)),
        shares: Math.min(1e13, Math.max(0, Math.round(Number(inst.shares) || 0))),
        valueUsd: Math.min(1e15, Math.max(0, Math.round(Number(inst.valueUsd) || 0))),
        reportDate: (inst.reportDate || '').trim().slice(0, 20),
      }));

    const sanitizedInsiders: OperatorInsiderTradeItem[] = (item.recentInsiders || [])
      .slice(0, 12)
      .filter((ins) => ins.filerName && ins.filerName.trim().length > 0)
      .map((ins) => ({
        filerName: ins.filerName.trim().slice(0, 120),
        filerRelation: (ins.filerRelation || '').trim().slice(0, 80),
        transactionType:
          ins.transactionType === 'BUY' || ins.transactionType === 'SELL'
            ? ins.transactionType
            : 'OTHER',
        shares: Math.min(1e13, Math.max(0, Math.round(Number(ins.shares) || 0))),
        valueUsd: Math.min(1e15, Math.max(0, Math.round(Number(ins.valueUsd) || 0))),
        startDate: (ins.startDate || '').trim().slice(0, 20),
        ownership: (ins.ownership || '').trim().slice(0, 20),
      }));

    const mutablePayload = {
      productName: (item.productName || sym).trim().slice(0, 140) || sym,
      coverageStatus: item.coverageStatus,
      coverageNote: (item.coverageNote || '').trim().slice(0, 300),
      provider: (item.provider || 'YAHOO').trim().slice(0, 30) || 'YAHOO',
      institutionsPercentHeld: clampNum(item.institutionsPercentHeld, 0, 100),
      insidersPercentHeld: clampNum(item.insidersPercentHeld, 0, 100),
      floatPercentHeld: clampNum(item.floatPercentHeld, 0, 100),
      institutionsCount: clampNum(item.institutionsCount, 0, 100000),
      netInsiderBuysCount: clampNum(item.netInsiderBuysCount, 0, 10000),
      netInsiderSellsCount: clampNum(item.netInsiderSellsCount, 0, 10000),
      netInsiderShares: clampNum(item.netInsiderShares, -1e12, 1e12),
      insiderPeriod: (item.insiderPeriod || '').trim().slice(0, 40),
      topInstitutions: sanitizedInstitutions,
      recentInsiders: sanitizedInsiders,
      secSearchSummary: (item.secSearchSummary || '').trim().slice(0, 800),
      fetchedAtIso: (item.fetchedAtIso || new Date().toISOString()).slice(0, 40),
      fetchedAtMs: Math.max(0, Number(item.fetchedAtMs) || Date.now()),
    };

    try {
      const snap = await getDoc(ref);
      if (snap.exists()) {
        await updateDoc(ref, {
          ...mutablePayload,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          ownerId: userId,
          symbolKey: sym,
          ...mutablePayload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }
}

export function subscribePortfolioReports(
  userId: string,
  onData: (items: PortfolioReportRecord[]) => void
): Unsubscribe {
  const path = `users/${userId}/portfolioReports`;
  const q = query(
    collection(db, 'users', userId, 'portfolioReports'),
    where('ownerId', '==', userId)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: PortfolioReportRecord[] = snapshot.docs
        .map((d) => ({
          ...(d.data() as Omit<PortfolioReportRecord, 'id'>),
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

export async function savePortfolioReport(params: {
  userId: string;
  draft: PortfolioReportDraft;
}): Promise<string> {
  const { userId, draft } = params;
  const path = `users/${userId}/portfolioReports`;
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  const clampNum = (v: number, min: number, max: number) =>
    Math.min(max, Math.max(min, Number.isFinite(v) ? v : 0));

  const clampNullable = (v: number | null, min: number, max: number) =>
    v !== null && Number.isFinite(v) ? clampNum(v, min, max) : null;

  const highlights = draft.highlights
    .map((h) => h.trim().slice(0, 260))
    .filter((h) => h.length > 0)
    .slice(0, 10);

  const actionItems = draft.actionItems
    .map((a) => a.trim().slice(0, 260))
    .filter((a) => a.length > 0)
    .slice(0, 8);

  try {
    const ref = await addDoc(collection(db, 'users', userId, 'portfolioReports'), {
      ownerId: userId,
      portfolioId: draft.portfolioId === 'crypto' ? 'crypto' : 'titoli',
      title: draft.title.trim().slice(0, 140) || 'Report Portafoglio',
      reportType: draft.reportType,
      verdictStatus: draft.verdictStatus,
      periodStartDate: draft.periodStartDate,
      periodEndDate: draft.periodEndDate,
      elapsedTestDays: Math.round(clampNum(draft.elapsedTestDays, 0, 3650)),
      startingValueEur: clampNum(draft.startingValueEur, 0, 1e9),
      endingValueEur: clampNum(draft.endingValueEur, 0, 1e9),
      netReturnPct: clampNum(draft.netReturnPct, -100, 100000),
      sp500ReturnPct: clampNullable(draft.sp500ReturnPct, -100, 100000),
      eurBenchReturnPct: clampNullable(draft.eurBenchReturnPct, -100, 100000),
      eurBenchmarkTicker:
        draft.eurBenchmarkTicker.trim().slice(0, 24) ||
        (draft.portfolioId === 'crypto' ? 'BTC-EUR' : 'CSSPX.MI'),
      alphaVsSp500Pct: clampNullable(draft.alphaVsSp500Pct, -10000, 100000),
      totalCommissionsEur: clampNum(draft.totalCommissionsEur, 0, 1e7),
      maxDrawdownPct: clampNum(draft.maxDrawdownPct, -100, 0),
      tradesCount: Math.round(clampNum(draft.tradesCount, 0, 10000)),
      openPositionsCount: Math.round(clampNum(draft.openPositionsCount, 0, 500)),
      cashPct: clampNum(draft.cashPct, -100, 100),
      riskChecksPassed: Math.round(clampNum(draft.riskChecksPassed, 0, 50)),
      riskChecksTotal: Math.max(1, Math.round(clampNum(draft.riskChecksTotal, 1, 50))),
      executiveSummary: draft.executiveSummary.trim().slice(0, 1500) || '-',
      highlights,
      actionItems,
      markdownBody: draft.markdownBody.trim().slice(0, 16000) || '-',
      createdAtIso: nowIso.slice(0, 40),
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

export async function deletePortfolioReport(
  userId: string,
  reportId: string
): Promise<void> {
  const path = `users/${userId}/portfolioReports/${reportId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'portfolioReports', reportId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
