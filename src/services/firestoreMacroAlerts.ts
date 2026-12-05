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
  DetectedAlertDraft,
  MacroContext,
  PortfolioAlertRecord,
} from '../types/portfolio';

function sanitizeHttpUrl(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed || trimmed.length > 500 || /\s/.test(trimmed)) return '';
  if (/^https?:\/\/[^\s]+$/.test(trimmed)) return trimmed;
  return '';
}

export function subscribeMacroContext(
  userId: string,
  onData: (ctx: MacroContext | null) => void
): Unsubscribe {
  const path = `users/${userId}/macroContext/current`;
  const ref = doc(db, 'users', userId, 'macroContext', 'current');
  return onSnapshot(
    ref,
    (snapshot) => {
      if (!snapshot.exists()) {
        onData(null);
        return;
      }
      onData({
        ...(snapshot.data() as Omit<MacroContext, 'id'>),
        id: snapshot.id,
      });
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export async function upsertMacroContext(
  userId: string,
  input: Omit<MacroContext, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<void> {
  const path = `users/${userId}/macroContext/current`;
  const ref = doc(db, 'users', userId, 'macroContext', 'current');

  try {
    const snap = await getDoc(ref);

    const payload = {
      regimeLabel: input.regimeLabel,
      regimeSummary: (input.regimeSummary || '').trim().slice(0, 700),
      ecbStance: (input.ecbStance || '').trim().slice(0, 500),
      fedStance: (input.fedStance || '').trim().slice(0, 500),
      inflationOutlook: (input.inflationOutlook || '').trim().slice(0, 500),
      geopoliticalRisk: input.geopoliticalRisk,
      geopoliticalSummary: (input.geopoliticalSummary || '').trim().slice(0, 500),
      equityOutlook: (input.equityOutlook || '').trim().slice(0, 500),
      bondOutlook: (input.bondOutlook || '').trim().slice(0, 500),
      fxCommoditiesOutlook: (input.fxCommoditiesOutlook || '').trim().slice(0, 500),
      keyDrivers: (input.keyDrivers || [])
        .map((d) => d.trim().slice(0, 180))
        .filter((d) => d.length >= 1)
        .slice(0, 6),
      indicators: (input.indicators || [])
        .filter((ind) => ind && ind.symbol && ind.label)
        .slice(0, 8)
        .map((ind) => ({
          symbol: ind.symbol.trim().slice(0, 24),
          label: ind.label.trim().slice(0, 60),
          value: Number(ind.value) || 0,
          changePct: Number(ind.changePct) || 0,
          unit: (ind.unit || '').trim().slice(0, 16),
        })),
      sources: (input.sources || [])
        .map((s) => ({
          title: (s.title || '').trim().slice(0, 120),
          url: sanitizeHttpUrl(s.url),
        }))
        .filter((s) => s.title.length >= 1 && s.url.length >= 1)
        .slice(0, 10),
      provider: input.provider,
      fetchedAtIso: (input.fetchedAtIso || '').slice(0, 40),
      fetchedAtMs: Math.max(0, Number(input.fetchedAtMs) || Date.now()),
      warning: (input.warning || '').trim().slice(0, 300),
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
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribePortfolioAlerts(
  userId: string,
  onData: (alerts: PortfolioAlertRecord[]) => void
): Unsubscribe {
  const path = `users/${userId}/alerts`;
  const q = query(
    collection(db, 'users', userId, 'alerts'),
    where('ownerId', '==', userId)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const severityRank: Record<string, number> = {
        CRITICO: 0,
        ATTENZIONE: 1,
        INFO: 2,
      };
      const items: PortfolioAlertRecord[] = snapshot.docs
        .map((d) => ({
          ...(d.data() as Omit<PortfolioAlertRecord, 'id'>),
          id: d.id,
        }))
        .sort((a, b) => {
          if (a.active !== b.active) return a.active ? -1 : 1;
          if (a.acknowledged !== b.acknowledged) return a.acknowledged ? 1 : -1;
          const rankDiff = (severityRank[a.severity] ?? 3) - (severityRank[b.severity] ?? 3);
          if (rankDiff !== 0) return rankDiff;
          return b.firstDetectedAtMs - a.firstDetectedAtMs;
        });
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function syncDetectedAlertsToFirestore(
  userId: string,
  detected: DetectedAlertDraft[],
  existing: PortfolioAlertRecord[]
): Promise<void> {
  const path = `users/${userId}/alerts`;
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  const existingByKey = new Map<string, PortfolioAlertRecord>();
  for (const rec of existing) {
    existingByKey.set(rec.alertKey, rec);
  }

  const detectedKeys = new Set<string>(detected.map((d) => d.alertKey));

  try {
    for (const draft of detected) {
      const safeKey = draft.alertKey.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 100);
      if (!safeKey) continue;
      const ref = doc(db, 'users', userId, 'alerts', safeKey);
      const prev = existingByKey.get(safeKey);

      const tickerClean = (draft.relatedTicker || '').trim().toUpperCase().slice(0, 24);
      const relatedTicker = /^[A-Za-z0-9.\-_:\^]{1,24}$/.test(tickerClean) ? tickerClean : '';

      if (!prev) {
        await setDoc(ref, {
          ownerId: userId,
          portfolioId: 'titoli',
          alertKey: safeKey,
          category: draft.category,
          severity: draft.severity,
          title: draft.title.trim().slice(0, 180) || 'Avviso portafoglio',
          detail: draft.detail.trim().slice(0, 600) || '-',
          relatedTicker,
          sourceDate: (draft.sourceDate || '').slice(0, 20),
          firstDetectedAtIso: nowIso,
          firstDetectedAtMs: nowMs,
          lastSeenAtIso: nowIso,
          lastSeenAtMs: nowMs,
          active: true,
          acknowledged: false,
          acknowledgedAtIso: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        const escalatedToCritical =
          prev.severity !== 'CRITICO' && draft.severity === 'CRITICO';
        const reactivated = !prev.active;
        const needsDetailUpdate =
          prev.title !== draft.title.slice(0, 180) ||
          prev.detail !== draft.detail.slice(0, 600) ||
          prev.severity !== draft.severity ||
          !prev.active ||
          nowMs - prev.lastSeenAtMs >= 10 * 60 * 1000;

        if (needsDetailUpdate) {
          await updateDoc(ref, {
            portfolioId: 'titoli',
            category: draft.category,
            severity: draft.severity,
            title: draft.title.trim().slice(0, 180) || prev.title,
            detail: draft.detail.trim().slice(0, 600) || prev.detail,
            relatedTicker,
            sourceDate: (draft.sourceDate || '').slice(0, 20),
            lastSeenAtIso: nowIso,
            lastSeenAtMs: nowMs,
            active: true,
            acknowledged: reactivated || escalatedToCritical ? false : prev.acknowledged,
            acknowledgedAtIso:
              reactivated || escalatedToCritical ? '' : prev.acknowledgedAtIso,
            updatedAt: serverTimestamp(),
          });
        }
      }
    }

    // Mark previously active alerts that no longer trigger as resolved (active: false)
    for (const prev of existing) {
      if (prev.active && !detectedKeys.has(prev.alertKey)) {
        const ref = doc(db, 'users', userId, 'alerts', prev.id);
        await updateDoc(ref, {
          portfolioId: 'titoli',
          category: prev.category,
          severity: prev.severity,
          title: prev.title,
          detail: prev.detail,
          relatedTicker: prev.relatedTicker,
          sourceDate: prev.sourceDate,
          lastSeenAtIso: nowIso,
          lastSeenAtMs: nowMs,
          active: false,
          acknowledged: prev.acknowledged,
          acknowledgedAtIso: prev.acknowledgedAtIso,
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function acknowledgePortfolioAlert(
  userId: string,
  alertId: string,
  acknowledged: boolean
): Promise<void> {
  const path = `users/${userId}/alerts/${alertId}`;
  const ref = doc(db, 'users', userId, 'alerts', alertId);
  try {
    await updateDoc(ref, {
      acknowledged,
      acknowledgedAtIso: acknowledged ? new Date().toISOString() : '',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
