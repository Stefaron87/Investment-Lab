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
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  StrategyDecisionStatus,
  StrategyMetaRecord,
  StrategyRiskProfile,
  StrategySuggestionDraft,
  StrategySuggestionRecord,
  VALIDATION_LIMITS,
} from '../types/portfolio';

function sanitizeIdPart(raw: string): string {
  return (raw || '').replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 100);
}

export function subscribeStrategySuggestions(
  userId: string,
  onData: (items: StrategySuggestionRecord[]) => void
): Unsubscribe {
  const path = `users/${userId}/strategySuggestions`;
  const q = query(
    collection(db, 'users', userId, 'strategySuggestions'),
    where('ownerId', '==', userId)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: StrategySuggestionRecord[] = snapshot.docs
        .map((d) => ({
          ...(d.data() as Omit<StrategySuggestionRecord, 'id'>),
          id: d.id,
        }))
        .sort((a, b) => (b.decidedAtMs || b.createdAtMs) - (a.decidedAtMs || a.createdAtMs));
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeStrategyMeta(
  userId: string,
  onData: (meta: StrategyMetaRecord | null) => void
): Unsubscribe {
  const path = `users/${userId}/strategyMeta/current`;
  const ref = doc(db, 'users', userId, 'strategyMeta', 'current');
  return onSnapshot(
    ref,
    (snapshot) => {
      if (!snapshot.exists()) {
        onData(null);
        return;
      }
      onData({
        ...(snapshot.data() as Omit<StrategyMetaRecord, 'id'>),
        id: snapshot.id,
      });
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export async function saveStrategySuggestionDecision(params: {
  userId: string;
  draft: StrategySuggestionDraft;
  status: StrategyDecisionStatus;
  decisionNote?: string;
  linkedTransactionId?: string;
}): Promise<void> {
  const { userId, draft, status, decisionNote = '', linkedTransactionId = '' } = params;
  const safeKey = sanitizeIdPart(draft.suggestionKey);
  if (!safeKey) {
    throw new Error('Chiave suggerimento non valida.');
  }

  const path = `users/${userId}/strategySuggestions/${safeKey}`;
  const ref = doc(db, 'users', userId, 'strategySuggestions', safeKey);
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  const ticker = draft.ticker.trim().toUpperCase().slice(0, VALIDATION_LIMITS.MAX_TICKER_LENGTH);
  const isin = draft.isin.trim().toUpperCase().slice(0, VALIDATION_LIMITS.MAX_ISIN_LENGTH);
  const safeLinkedId = linkedTransactionId.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128);

  const mutableFields = {
    action: draft.action,
    productName: draft.productName.trim().slice(0, 140) || ticker,
    isin: VALIDATION_LIMITS.ISIN_REGEX.test(isin) ? isin : '',
    assetType: draft.assetType,
    currency: draft.currency,
    suggestedPrice: Math.max(0, Number(draft.suggestedPrice) || 0),
    suggestedFxRateToEur: Math.min(1000, Math.max(0.0001, Number(draft.suggestedFxRateToEur) || 1)),
    suggestedQuantity: Math.max(0.0001, Number(draft.suggestedQuantity) || 1),
    suggestedAmountEur: Math.max(0, Number(draft.suggestedAmountEur) || 0),
    compositeScore: Math.max(0, Math.min(100, Number(draft.compositeScore) || 50)),
    confidence: draft.confidence,
    rationale: draft.rationale.trim().slice(0, 700) || 'Segnale strategico multi-fattore.',
    riskNote: draft.riskNote.trim().slice(0, 400),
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
        portfolioId: 'titoli',
        ...mutableFields,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: userId,
        portfolioId: 'titoli',
        suggestionKey: safeKey,
        ticker,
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

export async function resetStrategySuggestionStatus(
  userId: string,
  record: StrategySuggestionRecord
): Promise<void> {
  const path = `users/${userId}/strategySuggestions/${record.id}`;
  const ref = doc(db, 'users', userId, 'strategySuggestions', record.id);
  try {
    await updateDoc(ref, {
      portfolioId: 'titoli',
      action: record.action,
      productName: record.productName,
      isin: record.isin,
      assetType: record.assetType,
      currency: record.currency,
      suggestedPrice: record.suggestedPrice,
      suggestedFxRateToEur: record.suggestedFxRateToEur,
      suggestedQuantity: record.suggestedQuantity,
      suggestedAmountEur: record.suggestedAmountEur,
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

export async function upsertStrategyMeta(params: {
  userId: string;
  riskProfile: StrategyRiskProfile;
  portfolioValueEur: number;
  totalPnlPct: number;
  cashPct: number;
  sp500Price: number;
  regimeLabel: string;
  activeAlertsCount: number;
  highNewsCount: number;
  topSuggestionKeys: string[];
}): Promise<void> {
  const {
    userId,
    riskProfile,
    portfolioValueEur,
    totalPnlPct,
    cashPct,
    sp500Price,
    regimeLabel,
    activeAlertsCount,
    highNewsCount,
    topSuggestionKeys,
  } = params;

  const path = `users/${userId}/strategyMeta/current`;
  const ref = doc(db, 'users', userId, 'strategyMeta', 'current');
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  const sanitizedKeys = topSuggestionKeys
    .map((k) => sanitizeIdPart(k))
    .filter((k) => k.length >= 1)
    .slice(0, 12);

  const payload = {
    riskProfile,
    portfolioValueEur: Math.max(0, Math.min(100000000, Number(portfolioValueEur) || 0)),
    totalPnlPct: Math.max(-100, Math.min(100000, Number(totalPnlPct) || 0)),
    cashPct: Math.max(-100, Math.min(100, Number(cashPct) || 0)),
    sp500Price: Math.max(0, Math.min(1000000, Number(sp500Price) || 0)),
    regimeLabel: (regimeLabel || '').trim().slice(0, 30),
    activeAlertsCount: Math.max(0, Math.min(1000, Math.round(activeAlertsCount) || 0)),
    highNewsCount: Math.max(0, Math.min(1000, Math.round(highNewsCount) || 0)),
    topSuggestionKeys: sanitizedKeys,
    snapshotAtIso: nowIso,
    snapshotAtMs: nowMs,
  };

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        portfolioId: 'titoli',
        ...payload,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: userId,
        portfolioId: 'titoli',
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
