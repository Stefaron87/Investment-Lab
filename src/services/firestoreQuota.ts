import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  Unsubscribe,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { getTodayIsoDate } from '../lib/portfolioEngine';
import { DEFAULT_GEMINI_DAILY_LIMIT, GeminiQuotaRecord } from '../types/crypto';

export function getRemainingGeminiCalls(quota: GeminiQuotaRecord | null): number {
  if (!quota) return DEFAULT_GEMINI_DAILY_LIMIT;
  const today = getTodayIsoDate();
  if (quota.dateIso !== today) {
    return Math.max(1, quota.dailyLimit || DEFAULT_GEMINI_DAILY_LIMIT);
  }
  return Math.max(0, (quota.dailyLimit || DEFAULT_GEMINI_DAILY_LIMIT) - (quota.usedCalls || 0));
}

export async function ensureGeminiQuotaDaily(userId: string): Promise<GeminiQuotaRecord> {
  const path = `users/${userId}/geminiQuota/daily`;
  const ref = doc(db, 'users', userId, 'geminiQuota', 'daily');
  const today = getTodayIsoDate();

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const initial: Omit<GeminiQuotaRecord, 'id' | 'createdAt' | 'updatedAt'> = {
        ownerId: userId,
        dateIso: today,
        dailyLimit: DEFAULT_GEMINI_DAILY_LIMIT,
        usedCalls: 0,
        titoliCalls: 0,
        cryptoCalls: 0,
        assistantCalls: 0,
        lastCallIso: '',
        lastPortfolio: 'none',
      };
      await setDoc(ref, {
        ...initial,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return { id: 'daily', ...initial };
    }

    const data = snap.data() as GeminiQuotaRecord;
    if (data.dateIso !== today) {
      const resetFields = {
        dateIso: today,
        dailyLimit: Math.max(1, Math.min(500, data.dailyLimit || DEFAULT_GEMINI_DAILY_LIMIT)),
        usedCalls: 0,
        titoliCalls: 0,
        cryptoCalls: 0,
        assistantCalls: 0,
        lastCallIso: '',
        lastPortfolio: 'none' as const,
      };
      await updateDoc(ref, {
        ...resetFields,
        updatedAt: serverTimestamp(),
      });
      return {
        ...data,
        id: 'daily',
        ...resetFields,
      };
    }

    return { ...data, id: 'daily' };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeGeminiQuota(
  userId: string,
  onData: (quota: GeminiQuotaRecord | null) => void
): Unsubscribe {
  const path = `users/${userId}/geminiQuota/daily`;
  return onSnapshot(
    doc(db, 'users', userId, 'geminiQuota', 'daily'),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
      } else {
        onData({ ...(snap.data() as GeminiQuotaRecord), id: snap.id });
      }
    },
    (error) => handleFirestoreError(error, OperationType.GET, path)
  );
}

export async function recordGeminiQuotaCall(
  userId: string,
  portfolio: 'titoli' | 'crypto' | 'assistant',
  callsDelta = 1
): Promise<GeminiQuotaRecord | null> {
  const delta = Math.max(0, Math.round(callsDelta));
  if (delta <= 0) return null;

  const path = `users/${userId}/geminiQuota/daily`;
  const ref = doc(db, 'users', userId, 'geminiQuota', 'daily');
  const today = getTodayIsoDate();
  const nowIso = new Date().toISOString().slice(0, 40);

  try {
    const current = await ensureGeminiQuotaDaily(userId);
    const nextUsed = Math.min(1000, (current.usedCalls || 0) + delta);
    const nextTitoli =
      portfolio === 'titoli'
        ? Math.min(1000, (current.titoliCalls || 0) + delta)
        : current.titoliCalls || 0;
    const nextCrypto =
      portfolio === 'crypto'
        ? Math.min(1000, (current.cryptoCalls || 0) + delta)
        : current.cryptoCalls || 0;
    const nextAssistant =
      portfolio === 'assistant'
        ? Math.min(1000, (current.assistantCalls || 0) + delta)
        : current.assistantCalls || 0;

    await updateDoc(ref, {
      dateIso: today,
      dailyLimit: Math.max(1, Math.min(500, current.dailyLimit || DEFAULT_GEMINI_DAILY_LIMIT)),
      usedCalls: nextUsed,
      titoliCalls: nextTitoli,
      cryptoCalls: nextCrypto,
      assistantCalls: nextAssistant,
      lastCallIso: nowIso,
      lastPortfolio: portfolio,
      updatedAt: serverTimestamp(),
    });

    return {
      ...current,
      dateIso: today,
      usedCalls: nextUsed,
      titoliCalls: nextTitoli,
      cryptoCalls: nextCrypto,
      assistantCalls: nextAssistant,
      lastCallIso: nowIso,
      lastPortfolio: portfolio,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
    return null;
  }
}

export async function updateGeminiDailyLimit(
  userId: string,
  dailyLimit: number
): Promise<void> {
  const safeLimit = Math.max(1, Math.min(500, Math.round(dailyLimit)));
  const path = `users/${userId}/geminiQuota/daily`;
  const ref = doc(db, 'users', userId, 'geminiQuota', 'daily');
  try {
    const current = await ensureGeminiQuotaDaily(userId);
    await updateDoc(ref, {
      dateIso: current.dateIso,
      dailyLimit: safeLimit,
      usedCalls: current.usedCalls,
      titoliCalls: current.titoliCalls,
      cryptoCalls: current.cryptoCalls,
      assistantCalls: current.assistantCalls,
      lastCallIso: current.lastCallIso,
      lastPortfolio: current.lastPortfolio,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
