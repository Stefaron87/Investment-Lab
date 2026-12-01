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
import { getTodayIsoDate } from '../lib/portfolioEngine';
import { MarketEventItem, MarketNewsItem } from '../types/portfolio';

function hashToSafeId(prefix: string, seed: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < seed.length; i++) {
    const ch = seed.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const part1 = (h1 >>> 0).toString(36);
  const part2 = (h2 >>> 0).toString(36);
  return `${prefix}_${part1}_${part2}`;
}

function sanitizeHttpUrl(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed || trimmed.length > 500 || /\s/.test(trimmed)) return '';
  if (/^https?:\/\/[^\s]+$/.test(trimmed)) return trimmed;
  return '';
}

function sanitizeIsoDate(raw: string): string {
  const trimmed = (raw || '').trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : getTodayIsoDate();
}

export function subscribeMarketNews(
  userId: string,
  onData: (items: MarketNewsItem[]) => void
): Unsubscribe {
  const path = `users/${userId}/marketNews`;
  const q = query(
    collection(db, 'users', userId, 'marketNews'),
    where('ownerId', '==', userId)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: MarketNewsItem[] = snapshot.docs
        .map((d) => ({
          ...(d.data() as Omit<MarketNewsItem, 'id'>),
          id: d.id,
        }))
        .sort((a, b) => {
          const dateDiff = b.publishedDate.localeCompare(a.publishedDate);
          if (dateDiff !== 0) return dateDiff;
          return b.fetchedAtMs - a.fetchedAtMs;
        });
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeMarketEvents(
  userId: string,
  onData: (items: MarketEventItem[]) => void
): Unsubscribe {
  const path = `users/${userId}/marketEvents`;
  const q = query(
    collection(db, 'users', userId, 'marketEvents'),
    where('ownerId', '==', userId)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: MarketEventItem[] = snapshot.docs
        .map((d) => ({
          ...(d.data() as Omit<MarketEventItem, 'id'>),
          id: d.id,
        }))
        .sort((a, b) => a.eventDate.localeCompare(b.eventDate));
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function upsertMarketNewsBatch(
  userId: string,
  items: Array<Omit<MarketNewsItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>>
): Promise<void> {
  if (items.length === 0) return;
  const path = `users/${userId}/marketNews`;

  try {
    for (const item of items) {
      const title = (item.title || '').trim().slice(0, 200);
      const summary = (item.summary || '').trim().slice(0, 900);
      if (!title || !summary) continue;

      const publishedDate = sanitizeIsoDate(item.publishedDate);
      const normalizedSeed = `${publishedDate}|${title.toLowerCase().replace(/\s+/g, ' ')}`;
      const docId = hashToSafeId('news', normalizedSeed);
      const ref = doc(db, 'users', userId, 'marketNews', docId);
      const snap = await getDoc(ref);

      const relatedTickers = (item.relatedTickers || [])
        .map((t) => t.trim().toUpperCase().slice(0, 24))
        .filter((t) => /^[A-Za-z0-9.\-_:\^]{1,24}$/.test(t))
        .slice(0, 10);

      const relatedSectors = (item.relatedSectors || [])
        .map((s) => s.trim().slice(0, 60))
        .filter((s) => s.length >= 1)
        .slice(0, 6);

      const payload = {
        title,
        summary,
        interpretation: (item.interpretation || '').trim().slice(0, 700),
        category: item.category,
        impactLevel: item.impactLevel,
        sentiment: item.sentiment,
        publishedDate,
        sourceName: (item.sourceName || 'Fonte Web').trim().slice(0, 80) || 'Fonte Web',
        sourceUrl: sanitizeHttpUrl(item.sourceUrl),
        relatedTickers,
        relatedSectors,
        provider: item.provider,
        fetchedAtIso: (item.fetchedAtIso || '').slice(0, 40),
        fetchedAtMs: Math.max(0, Number(item.fetchedAtMs) || Date.now()),
      };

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
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function upsertMarketEventsBatch(
  userId: string,
  items: Array<Omit<MarketEventItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>>
): Promise<void> {
  if (items.length === 0) return;
  const path = `users/${userId}/marketEvents`;

  try {
    for (const item of items) {
      const title = (item.title || '').trim().slice(0, 180);
      if (!title) continue;

      const eventDate = sanitizeIsoDate(item.eventDate);
      const tickerClean = (item.ticker || '').trim().toUpperCase().slice(0, 24);
      const ticker = /^[A-Za-z0-9.\-_:\^]{1,24}$/.test(tickerClean) ? tickerClean : '';

      const normalizedSeed = `${eventDate}|${ticker}|${title.toLowerCase().replace(/\s+/g, ' ')}`;
      const docId = hashToSafeId('evt', normalizedSeed);
      const ref = doc(db, 'users', userId, 'marketEvents', docId);
      const snap = await getDoc(ref);

      const payload = {
        title,
        eventDate,
        eventType: item.eventType,
        importance: item.importance,
        region: (item.region || 'Globale').trim().slice(0, 40) || 'Globale',
        ticker,
        description: (item.description || '').trim().slice(0, 500),
        sourceName: (item.sourceName || '').trim().slice(0, 80),
        sourceUrl: sanitizeHttpUrl(item.sourceUrl),
        provider: item.provider,
        fetchedAtIso: (item.fetchedAtIso || '').slice(0, 40),
        fetchedAtMs: Math.max(0, Number(item.fetchedAtMs) || Date.now()),
      };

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
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
