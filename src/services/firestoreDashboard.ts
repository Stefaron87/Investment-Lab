import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  Unsubscribe,
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import { sanitizeDashboardWidgets } from '../lib/dashboardLayout';
import {
  DashboardLayoutConfig,
  DashboardPresetId,
  DashboardWidgetConfig,
} from '../types/portfolio';

const DASHBOARD_PREF_ID = 'main';

export function subscribeDashboardLayout(
  userId: string,
  onData: (config: DashboardLayoutConfig | null) => void
): Unsubscribe {
  const path = `users/${userId}/dashboardPrefs/${DASHBOARD_PREF_ID}`;
  const ref = doc(db, 'users', userId, 'dashboardPrefs', DASHBOARD_PREF_ID);

  return onSnapshot(
    ref,
    (snapshot) => {
      if (!snapshot.exists()) {
        onData(null);
        return;
      }
      const raw = snapshot.data() as Omit<DashboardLayoutConfig, 'id'>;
      onData({
        ...raw,
        id: snapshot.id,
        widgets: sanitizeDashboardWidgets(raw.widgets),
      });
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export async function saveDashboardLayout(
  userId: string,
  params: {
    presetName: DashboardPresetId;
    widgets: DashboardWidgetConfig[];
  }
): Promise<void> {
  const path = `users/${userId}/dashboardPrefs/${DASHBOARD_PREF_ID}`;
  const ref = doc(db, 'users', userId, 'dashboardPrefs', DASHBOARD_PREF_ID);

  const sanitizedWidgets = sanitizeDashboardWidgets(params.widgets)
    .slice(0, 16)
    .map((w) => ({
      id: w.id,
      span: w.span,
      visible: Boolean(w.visible),
    }));

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString().slice(0, 40);

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        presetName: params.presetName,
        widgets: sanitizedWidgets,
        updatedAtIso: nowIso,
        updatedAtMs: nowMs,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: userId,
        presetName: params.presetName,
        widgets: sanitizedWidgets,
        updatedAtIso: nowIso,
        updatedAtMs: nowMs,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
