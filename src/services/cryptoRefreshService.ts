import { auth } from '../lib/firebase';
import {
  normalizeCryptoBaseCode,
  normalizeCryptoSymbol,
} from '../lib/cryptoEngine';
import { getTodayIsoDate } from '../lib/portfolioEngine';
import {
  CryptoAsset,
  CryptoDataProviderPreference,
  CryptoHistoryBar,
  CryptoHistorySeries,
  CryptoMarketPulse,
  CryptoNewsItem,
  CryptoNewsMetaConfig,
  CryptoOpenPosition,
  CryptoQuote,
  CryptoRssSourceStatus,
  CryptoSearchCandidate,
  DEFAULT_CRYPTO_RSS_SOURCES,
} from '../types/crypto';
import { RefreshProgressState } from '../types/portfolio';
import {
  ensureDefaultCryptoNewsMeta,
  saveCryptoQuotesBatch,
  upsertCryptoHistorySeries,
  upsertCryptoMarketPulse,
  upsertCryptoNewsBatch,
  upsertCryptoNewsMeta,
} from './firestoreCrypto';
import {
  ensureGeminiQuotaDaily,
  getRemainingGeminiCalls,
  recordGeminiQuotaCall,
} from './firestoreQuota';

async function getBearerToken(): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Sessione non autenticata.');
  }
  return user.getIdToken();
}

function getYesterdayIsoDate(): string {
  const d = new Date(Date.now() - 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

function mergeDailyBars(
  existing: CryptoHistoryBar[] | undefined,
  incoming: CryptoHistoryBar[]
): CryptoHistoryBar[] {
  const map = new Map<string, number>();
  for (const b of existing || []) {
    if (b.date && Number.isFinite(b.close) && b.close > 0) {
      map.set(b.date, b.close);
    }
  }
  for (const b of incoming) {
    if (b.date && Number.isFinite(b.close) && b.close > 0) {
      map.set(b.date, b.close);
    }
  }
  return Array.from(map.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-365)
    .map(([date, close]) => ({ date, close }));
}

export async function searchCryptoCandidatesApi(
  queryStr: string
): Promise<CryptoSearchCandidate[]> {
  const token = await getBearerToken();
  const res = await fetch(
    `/api/crypto?action=search&q=${encodeURIComponent(queryStr.trim())}`,
    {
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  const payload = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(payload?.error || 'Errore ricerca criptovalute.');
  }
  return (payload?.candidates || []) as CryptoSearchCandidate[];
}

export async function fetchTopCryptoCandidatesApi(
  limit = 60,
  page = 1
): Promise<CryptoSearchCandidate[]> {
  const token = await getBearerToken();
  const res = await fetch(
    `/api/crypto?action=search&mode=top&limit=${encodeURIComponent(String(limit))}&page=${encodeURIComponent(String(page))}`,
    {
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  const payload = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(payload?.error || 'Errore caricamento top criptovalute.');
  }
  return (payload?.candidates || []) as CryptoSearchCandidate[];
}

export interface SyncCryptoNewsResult {
  fetchedAtIso: string;
  fetchedAtMs: number;
  newItemsCount: number;
  rssCount: number;
  geminiUsed: boolean;
  sourceStatuses: CryptoRssSourceStatus[];
  warning: string;
}

export async function syncCryptoNewsIncrementalOnly(params: {
  userId: string;
  catalog: CryptoAsset[];
  openPositions: CryptoOpenPosition[];
  existingNews?: CryptoNewsItem[];
  newsMeta?: CryptoNewsMetaConfig | null;
  useAi?: boolean;
  reanalyzeExistingRssIfNoneNew?: boolean;
  isAppOpenTrigger?: boolean;
}): Promise<SyncCryptoNewsResult> {
  const {
    userId,
    catalog,
    openPositions,
    existingNews = [],
    newsMeta,
    useAi = true,
    reanalyzeExistingRssIfNoneNew = false,
    isAppOpenTrigger = false,
  } = params;

  const token = await getBearerToken();
  const metaDoc = newsMeta || (await ensureDefaultCryptoNewsMeta(userId));
  const quotaDoc = await ensureGeminiQuotaDaily(userId).catch(() => null);
  const remainingCalls = getRemainingGeminiCalls(quotaDoc);
  const allowGemini = Boolean(useAi) && remainingCalls > 0;
  const preferHighPriorityOnly = remainingCalls <= 4;

  const heldCodes = Array.from(
    new Set(openPositions.map((p) => normalizeCryptoBaseCode(p.baseCode)).filter(Boolean))
  );
  const catalogCodes = Array.from(
    new Set(
      catalog
        .filter((c) => c.active)
        .map((c) => normalizeCryptoBaseCode(c.baseCode))
        .filter(Boolean)
    )
  );

  const alreadyAnalyzedHashes = existingNews
    .filter((n) => (reanalyzeExistingRssIfNoneNew ? n.provider === 'GEMINI_LITE' : true))
    .map((n) => n.contentHash || n.id)
    .filter(Boolean)
    .slice(0, 350);

  const sinceMs = reanalyzeExistingRssIfNoneNew ? 0 : metaDoc.lastSyncAtMs || 0;
  const sources =
    metaDoc.sources && metaDoc.sources.length > 0
      ? metaDoc.sources
      : DEFAULT_CRYPTO_RSS_SOURCES;

  const nRes = await fetch('/api/crypto?action=news', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      heldCodes,
      catalogCodes,
      sources,
      previousStatuses: metaDoc.sourceStatuses || [],
      existingHashes: alreadyAnalyzedHashes,
      sinceMs,
      allowGemini,
      preferHighPriorityOnly,
    }),
  });

  const nJson = await nRes.json().catch(() => null);
  if (!nRes.ok || !nJson) {
    throw new Error(nJson?.error || 'Errore nella raccolta incrementale notizie cripto.');
  }

  const incomingNews = (nJson.news || []) as Array<
    Omit<
      CryptoNewsItem,
      'id' | 'ownerId' | 'createdAt' | 'updatedAt' | 'fetchedAtIso' | 'fetchedAtMs'
    >
  >;

  const mapped = incomingNews.map((item) => ({
    ...item,
    fetchedAtIso: nJson.fetchedAtIso,
    fetchedAtMs: nJson.fetchedAtMs,
  }));

  const newInserted = await upsertCryptoNewsBatch(userId, mapped);

  if (nJson.geminiUsed || (typeof nJson.geminiCallsCount === 'number' && nJson.geminiCallsCount > 0)) {
    const calls = Math.max(1, Number(nJson.geminiCallsCount) || 1);
    await recordGeminiQuotaCall(userId, 'crypto', calls).catch(() => null);
  }

  const sourceStatuses = (nJson.sourceStatuses || []) as CryptoRssSourceStatus[];
  await upsertCryptoNewsMeta(userId, {
    lastSyncAtIso: nJson.fetchedAtIso,
    lastSyncAtMs: nJson.fetchedAtMs,
    previousOpenedAtIso:
      isAppOpenTrigger && metaDoc.lastSyncAtIso
        ? metaDoc.lastSyncAtIso
        : metaDoc.previousOpenedAtIso || metaDoc.lastSyncAtIso || '',
    previousOpenedAtMs:
      isAppOpenTrigger && metaDoc.lastSyncAtMs > 0
        ? metaDoc.lastSyncAtMs
        : metaDoc.previousOpenedAtMs || metaDoc.lastSyncAtMs || 0,
    lastNewItemsCount: newInserted > 0 ? newInserted : mapped.length,
    sources,
    sourceStatuses,
  });

  return {
    fetchedAtIso: nJson.fetchedAtIso,
    fetchedAtMs: nJson.fetchedAtMs,
    newItemsCount: newInserted,
    rssCount: Number(nJson.rssCount) || 0,
    geminiUsed: Boolean(nJson.geminiUsed),
    sourceStatuses,
    warning: String(nJson.warning || ''),
  };
}

export async function runCryptoRefreshSequence(params: {
  userId: string;
  catalog: CryptoAsset[];
  openPositions: CryptoOpenPosition[];
  existingHistory: CryptoHistorySeries[];
  existingNews?: CryptoNewsItem[];
  newsMeta?: CryptoNewsMetaConfig | null;
  preferredProvider?: CryptoDataProviderPreference;
  onProgress: (state: RefreshProgressState) => void;
}): Promise<void> {
  const {
    userId,
    catalog,
    openPositions,
    existingHistory,
    existingNews = [],
    newsMeta,
    preferredProvider = 'AUTO',
    onProgress,
  } = params;
  const errors: string[] = [];

  const assetMap = new Map<
    string,
    { symbol: string; baseCode: string; coingeckoId: string }
  >();
  const coreHistorySet = new Set<string>(['BTC-EUR', 'ETH-EUR']);
  for (const pos of openPositions) {
    const sym = normalizeCryptoSymbol(pos.symbolKey);
    coreHistorySet.add(sym);
    assetMap.set(sym, {
      symbol: sym,
      baseCode: normalizeCryptoBaseCode(pos.baseCode),
      coingeckoId: '',
    });
  }
  for (const c of catalog) {
    const sym = normalizeCryptoSymbol(c.symbol);
    const prev = assetMap.get(sym);
    if (c.active || c.inWatchlist || prev) {
      if (c.active && c.inWatchlist) coreHistorySet.add(sym);
      assetMap.set(sym, {
        symbol: sym,
        baseCode: normalizeCryptoBaseCode(c.baseCode),
        coingeckoId: c.coingeckoId || prev?.coingeckoId || '',
      });
    }
  }
  // Include remaining inactive catalog items for live EUR quote discovery up to 160 total assets
  for (const c of catalog) {
    if (assetMap.size >= 160) break;
    const sym = normalizeCryptoSymbol(c.symbol);
    if (!assetMap.has(sym)) {
      assetMap.set(sym, {
        symbol: sym,
        baseCode: normalizeCryptoBaseCode(c.baseCode),
        coingeckoId: c.coingeckoId || '',
      });
    }
  }
  if (!assetMap.has('BTC-EUR')) {
    assetMap.set('BTC-EUR', { symbol: 'BTC-EUR', baseCode: 'BTC', coingeckoId: 'bitcoin' });
  }
  if (!assetMap.has('ETH-EUR')) {
    assetMap.set('ETH-EUR', { symbol: 'ETH-EUR', baseCode: 'ETH', coingeckoId: 'ethereum' });
  }

  const allAssets = Array.from(assetMap.values()).slice(0, 160);
  const totalSteps = 3;

  try {
    const token = await getBearerToken();

    // Step 1: Live crypto quotes (chunked by 80) + Market Cycle Pulse + Correlations + On-chain
    onProgress({
      running: true,
      step: 1,
      totalSteps,
      pct: 25,
      label: `Aggiornamento quotazioni cripto 24/7 (${allAssets.length} asset), sentiment e correlazioni...`,
      errors: [],
    });

    try {
      const validQuotesToSave: Array<
        Omit<CryptoQuote, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
      > = [];
      for (let i = 0; i < allAssets.length; i += 80) {
        if (i > 0) {
          await new Promise((resolve) => setTimeout(resolve, 250));
        }
        const chunkAssets = allAssets.slice(i, i + 80);
        const includePulse = i === 0;
        const qRes = await fetch('/api/crypto?action=quotes', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            assets: chunkAssets,
            includePulse,
            preferredProvider,
          }),
        });
        const qJson = await qRes.json().catch(() => null);
        if (qRes.ok && qJson) {
          const quoteItems = (qJson.quotes || []) as Array<
            Omit<CryptoQuote, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & {
              ok?: boolean;
              error?: string;
            }
          >;
          const validChunk = quoteItems
            .filter((item) => item.ok && item.priceEur > 0)
            .map(({ ok: _o, error: _e, ...rest }) => rest);
          validQuotesToSave.push(...validChunk);

          for (const failed of quoteItems.filter((item) => !item.ok)) {
            errors.push(failed.error || `Prezzo crypto mancante: ${failed.symbolKey}`);
          }

          if (includePulse && qJson.pulse) {
            await upsertCryptoMarketPulse(
              userId,
              qJson.pulse as Omit<CryptoMarketPulse, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
            );
          }
        } else {
          errors.push(qJson?.error || 'Errore API quotazioni cripto.');
        }
      }

      if (validQuotesToSave.length > 0) {
        await saveCryptoQuotesBatch(userId, validQuotesToSave);
      }
    } catch (err) {
      errors.push(err instanceof Error ? err.message : 'Errore rete quotazioni cripto.');
    }

    // Step 2: 365d Historical 24/7 series (incremental check + calendar gap fill, batch 5)
    onProgress({
      running: true,
      step: 2,
      totalSteps,
      pct: 60,
      label: 'Scaricamento storico 24/7 (365 gg EUR senza buchi) per analisi tecnica e backtest...',
      errors: [...errors],
    });

    const histFreshMs = 6 * 60 * 60 * 1000;
    const nowMs = Date.now();
    const yesterdayIso = getYesterdayIsoDate();
    const todayIso = getTodayIsoDate();
    const existingBySym = new Map(
      existingHistory.map((h) => [normalizeCryptoSymbol(h.symbolKey), h])
    );

    const activeSymSet = new Set(
      catalog.filter((c) => c.active).map((c) => normalizeCryptoSymbol(c.symbol))
    );
    const activeQuoteEligible = allAssets.filter(
      (a) => coreHistorySet.has(a.symbol) || activeSymSet.has(a.symbol)
    );
    const missingOrStaleActive = activeQuoteEligible
      .filter((a) => {
        const existing = existingBySym.get(a.symbol);
        if (!existing || existing.bars.length < 30) return true;
        if (existing.endDate < yesterdayIso && existing.endDate < todayIso) return true;
        return nowMs - existing.fetchedAtMs > histFreshMs;
      })
      .sort((a, b) => {
        const aPrio = coreHistorySet.has(a.symbol) ? 0 : 1;
        const bPrio = coreHistorySet.has(b.symbol) ? 0 : 1;
        return aPrio - bPrio;
      });

    // Also progressively backfill missing histories for inactive catalog cryptos (up to 12 per refresh)
    const missingInactiveCatalog = allAssets
      .filter((a) => !coreHistorySet.has(a.symbol) && !activeSymSet.has(a.symbol))
      .filter((a) => {
        const existing = existingBySym.get(a.symbol);
        return !existing || existing.bars.length < 15;
      })
      .slice(0, 12);

    const priorityAssets = [...missingOrStaleActive, ...missingInactiveCatalog].slice(0, 35);

    for (let i = 0; i < priorityAssets.length; i += 5) {
      if (i > 0) {
        await new Promise((resolve) => setTimeout(resolve, 650));
      }
      const chunk = priorityAssets.slice(i, i + 5);
      try {
        const hRes = await fetch('/api/crypto?action=history', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            assets: chunk,
            days: 365,
            preferredProvider,
          }),
        });
        const hJson = await hRes.json().catch(() => null);
        if (hRes.ok && hJson?.series) {
          for (const s of hJson.series as Array<{
            symbolKey: string;
            ok: boolean;
            currency: 'EUR';
            provider: string;
            bars: Array<{ date: string; close: number }>;
            error?: string;
          }>) {
            if (s.ok && s.bars.length > 0) {
              const mergedBars = mergeDailyBars(
                existingBySym.get(normalizeCryptoSymbol(s.symbolKey))?.bars,
                s.bars
              );
              await upsertCryptoHistorySeries(userId, {
                symbolKey: s.symbolKey,
                currency: 'EUR',
                startDate: mergedBars[0].date,
                endDate: mergedBars[mergedBars.length - 1].date,
                provider: s.provider,
                fetchedAtIso: hJson.fetchedAtIso,
                fetchedAtMs: hJson.fetchedAtMs,
                bars: mergedBars,
              });
            } else if (s.error) {
              errors.push(s.error);
            }
          }
          if (hJson.rateLimited && i + 5 < priorityAssets.length) {
            await new Promise((resolve) => setTimeout(resolve, 4000));
          }
        }
      } catch (err) {
        errors.push(err instanceof Error ? err.message : 'Errore storico crypto.');
      }
    }

    // Step 3: Dedicated Crypto News incremental RSS + regulators + Gemini Lite
    onProgress({
      running: true,
      step: 3,
      totalSteps,
      pct: 90,
      label: 'Raccolta incrementale notizie cripto, MiCA e regolatori...',
      errors: [...errors],
    });

    try {
      const newsResult = await syncCryptoNewsIncrementalOnly({
        userId,
        catalog,
        openPositions,
        existingNews,
        newsMeta,
        useAi: true,
        isAppOpenTrigger: false,
      });
      if (newsResult.rssCount === 0 && newsResult.warning) {
        errors.push(newsResult.warning);
      }
    } catch (err) {
      errors.push(err instanceof Error ? err.message : 'Errore notizie cripto.');
    }

    onProgress({
      running: false,
      step: totalSteps,
      totalSteps,
      pct: 100,
      label: 'Aggiornamento mercato cripto completato.',
      errors,
    });
  } catch (err) {
    onProgress({
      running: false,
      step: 0,
      totalSteps,
      pct: 0,
      label: '',
      errors: [err instanceof Error ? err.message : 'Errore aggiornamento cripto.'],
    });
  }
}

export async function refreshSingleCryptoAnalysis(params: {
  userId: string;
  asset: Pick<CryptoAsset, 'symbol' | 'baseCode' | 'coingeckoId'>;
  existingHistory?: CryptoHistorySeries[];
  preferredProvider?: CryptoDataProviderPreference;
}): Promise<{ okQuote: boolean; okHistory: boolean; warnings: string[] }> {
  const { userId, asset, existingHistory = [], preferredProvider = 'AUTO' } = params;
  const warnings: string[] = [];
  let okQuote = false;
  let okHistory = false;

  const sym = normalizeCryptoSymbol(asset.symbol);
  const reqAsset = {
    symbol: sym,
    baseCode: normalizeCryptoBaseCode(asset.baseCode || sym),
    coingeckoId: asset.coingeckoId || '',
  };

  try {
    const token = await getBearerToken();

    const [qRes, hRes] = await Promise.all([
      fetch('/api/crypto?action=quotes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          assets: [reqAsset],
          includePulse: false,
          preferredProvider,
        }),
      }),
      fetch('/api/crypto?action=history', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          assets: [reqAsset],
          days: 365,
          preferredProvider,
        }),
      }),
    ]);

    const qJson = await qRes.json().catch(() => null);
    if (qRes.ok && qJson?.quotes) {
      const quoteItems = (qJson.quotes || []) as Array<
        Omit<CryptoQuote, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & {
          ok?: boolean;
          error?: string;
        }
      >;
      const validQuotes = quoteItems
        .filter((item) => item.ok && item.priceEur > 0)
        .map(({ ok: _o, error: _e, ...rest }) => rest);
      if (validQuotes.length > 0) {
        await saveCryptoQuotesBatch(userId, validQuotes);
        okQuote = true;
      } else {
        const err = quoteItems.find((i) => !i.ok)?.error;
        if (err) warnings.push(err);
      }
    } else {
      warnings.push(qJson?.error || `Quotazione live non disponibile per ${sym}.`);
    }

    const hJson = await hRes.json().catch(() => null);
    if (hRes.ok && hJson?.series) {
      const existingMatch = existingHistory.find(
        (h) => normalizeCryptoSymbol(h.symbolKey) === sym
      );
      const s = (
        hJson.series as Array<{
          symbolKey: string;
          ok: boolean;
          currency: 'EUR';
          provider: string;
          bars: Array<{ date: string; close: number }>;
          error?: string;
        }>
      )[0];
      if (s?.ok && s.bars.length > 0) {
        const mergedBars = mergeDailyBars(existingMatch?.bars, s.bars);
        await upsertCryptoHistorySeries(userId, {
          symbolKey: s.symbolKey,
          currency: 'EUR',
          startDate: mergedBars[0].date,
          endDate: mergedBars[mergedBars.length - 1].date,
          provider: s.provider,
          fetchedAtIso: hJson.fetchedAtIso,
          fetchedAtMs: hJson.fetchedAtMs,
          bars: mergedBars,
        });
        okHistory = true;
      } else if (s?.error) {
        warnings.push(s.error);
      }
    } else {
      warnings.push(hJson?.error || `Serie storica 365gg non disponibile per ${sym}.`);
    }
  } catch (err) {
    warnings.push(err instanceof Error ? err.message : `Errore analisi singola per ${sym}.`);
  }

  return { okQuote, okHistory, warnings };
}

export interface CryptoHistoryBackfillProgress {
  running: boolean;
  completedCount: number;
  totalCount: number;
  succeededCount: number;
  failedCount: number;
  retriesCount: number;
  cooldownSeconds: number;
  currentBatchSymbols: string[];
  label: string;
  errors: string[];
}

export const INITIAL_CRYPTO_BACKFILL_PROGRESS: CryptoHistoryBackfillProgress = {
  running: false,
  completedCount: 0,
  totalCount: 0,
  succeededCount: 0,
  failedCount: 0,
  retriesCount: 0,
  cooldownSeconds: 0,
  currentBatchSymbols: [],
  label: '',
  errors: [],
};

export function getCryptoMissingHistoryAssets(
  catalog: CryptoAsset[],
  existingHistory: CryptoHistorySeries[],
  openPositions: CryptoOpenPosition[]
): CryptoAsset[] {
  const existingBySym = new Map(
    existingHistory.map((h) => [normalizeCryptoSymbol(h.symbolKey), h])
  );
  const heldSet = new Set(openPositions.map((p) => normalizeCryptoSymbol(p.symbolKey)));

  return catalog
    .filter((asset) => {
      const sym = normalizeCryptoSymbol(asset.symbol);
      const cached = existingBySym.get(sym);
      return !cached || cached.bars.length < 15;
    })
    .sort((a, b) => {
      const symA = normalizeCryptoSymbol(a.symbol);
      const symB = normalizeCryptoSymbol(b.symbol);
      const prioA = heldSet.has(symA) ? 0 : a.inWatchlist ? 1 : a.active ? 2 : 3;
      const prioB = heldSet.has(symB) ? 0 : b.inWatchlist ? 1 : b.active ? 2 : 3;
      if (prioA !== prioB) return prioA - prioB;
      return a.baseCode.localeCompare(b.baseCode);
    });
}

async function sleepWithAbortAndCountdown(params: {
  totalMs: number;
  signal?: AbortSignal;
  onTick?: (remainingSeconds: number) => void;
}): Promise<boolean> {
  const { totalMs, signal, onTick } = params;
  const endAt = Date.now() + totalMs;
  while (Date.now() < endAt) {
    if (signal?.aborted) return false;
    const remSec = Math.max(1, Math.ceil((endAt - Date.now()) / 1000));
    onTick?.(remSec);
    const stepMs = Math.min(1000, Math.max(50, endAt - Date.now()));
    await new Promise((resolve) => setTimeout(resolve, stepMs));
  }
  return !signal?.aborted;
}

export async function runCryptoBackfillMissingHistories(params: {
  userId: string;
  catalog: CryptoAsset[];
  openPositions: CryptoOpenPosition[];
  existingHistory: CryptoHistorySeries[];
  preferredProvider?: CryptoDataProviderPreference;
  signal?: AbortSignal;
  onProgress: (state: CryptoHistoryBackfillProgress) => void;
}): Promise<CryptoHistoryBackfillProgress> {
  const {
    userId,
    catalog,
    openPositions,
    existingHistory,
    preferredProvider = 'AUTO',
    signal,
    onProgress,
  } = params;

  const missingAssets = getCryptoMissingHistoryAssets(catalog, existingHistory, openPositions);
  if (missingAssets.length === 0) {
    const doneState: CryptoHistoryBackfillProgress = {
      ...INITIAL_CRYPTO_BACKFILL_PROGRESS,
      running: false,
      label: 'Tutti gli storici 365 giorni risultano già completi in cache.',
    };
    onProgress(doneState);
    return doneState;
  }

  const existingBySym = new Map(
    existingHistory.map((h) => [normalizeCryptoSymbol(h.symbolKey), h])
  );
  const queue = missingAssets.map((a) => ({
    symbol: normalizeCryptoSymbol(a.symbol),
    baseCode: normalizeCryptoBaseCode(a.baseCode),
    coingeckoId: (a.coingeckoId || '').trim().toLowerCase(),
  }));

  const totalCount = queue.length;
  const retriesBySym = new Map<string, number>();
  const finalErrors: string[] = [];
  let succeededCount = 0;
  let failedCount = 0;
  let totalRetries = 0;
  let consecutiveRateLimits = 0;

  const CHUNK_SIZE = 4;
  const MAX_RETRIES_PER_ASSET = 2;
  const BACKOFF_SCHEDULE_MS = [8000, 16000, 28000];

  onProgress({
    running: true,
    completedCount: 0,
    totalCount,
    succeededCount: 0,
    failedCount: 0,
    retriesCount: 0,
    cooldownSeconds: 0,
    currentBatchSymbols: queue.slice(0, CHUNK_SIZE).map((a) => a.baseCode),
    label: `Avvio coda completamento storici (${totalCount} cripto mancanti)...`,
    errors: [],
  });

  try {
    let token = await getBearerToken();

    while (queue.length > 0) {
      if (signal?.aborted) break;

      const batch = queue.splice(0, CHUNK_SIZE);
      const batchCodes = batch.map((b) => b.baseCode);

      onProgress({
        running: true,
        completedCount: succeededCount + failedCount,
        totalCount,
        succeededCount,
        failedCount,
        retriesCount: totalRetries,
        cooldownSeconds: 0,
        currentBatchSymbols: batchCodes,
        label: `Scarico storico 365gg: ${batchCodes.join(', ')} (${succeededCount + failedCount}/${totalCount})`,
        errors: [...finalErrors],
      });

      let hitRateLimit = false;
      const batchFailures: Array<{ item: (typeof queue)[number]; error: string }> = [];

      try {
        token = await getBearerToken();
        const hRes = await fetch('/api/crypto?action=history', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          signal,
          body: JSON.stringify({
            assets: batch,
            days: 365,
            preferredProvider,
          }),
        });

        if (hRes.status === 429) {
          hitRateLimit = true;
          for (const item of batch) {
            batchFailures.push({ item, error: 'Limite CoinGecko (HTTP 429)' });
          }
        } else {
          const hJson = await hRes.json().catch(() => null);
          if (hRes.ok && hJson?.series) {
            if (hJson.rateLimited) {
              hitRateLimit = true;
            }
            const returnedMap = new Map<
              string,
              {
                symbolKey: string;
                ok: boolean;
                provider: string;
                bars: Array<{ date: string; close: number }>;
                error?: string;
              }
            >();
            for (const s of hJson.series) {
              returnedMap.set(normalizeCryptoSymbol(s.symbolKey), s);
            }

            for (const item of batch) {
              const s = returnedMap.get(item.symbol);
              if (s?.ok && s.bars.length > 0) {
                const mergedBars = mergeDailyBars(existingBySym.get(item.symbol)?.bars, s.bars);
                await upsertCryptoHistorySeries(userId, {
                  symbolKey: item.symbol,
                  currency: 'EUR',
                  startDate: mergedBars[0].date,
                  endDate: mergedBars[mergedBars.length - 1].date,
                  provider: s.provider,
                  fetchedAtIso: hJson.fetchedAtIso,
                  fetchedAtMs: hJson.fetchedAtMs,
                  bars: mergedBars,
                });
                existingBySym.set(item.symbol, {
                  id: existingBySym.get(item.symbol)?.id || item.symbol,
                  ownerId: userId,
                  symbolKey: item.symbol,
                  currency: 'EUR',
                  startDate: mergedBars[0].date,
                  endDate: mergedBars[mergedBars.length - 1].date,
                  provider: s.provider,
                  fetchedAtIso: hJson.fetchedAtIso,
                  fetchedAtMs: hJson.fetchedAtMs,
                  bars: mergedBars,
                });
                succeededCount++;
              } else {
                const errText = s?.error || `Storico non disponibile per ${item.symbol}`;
                if (/429|rate limit|limite/i.test(errText)) {
                  hitRateLimit = true;
                }
                batchFailures.push({ item, error: errText });
              }
            }
          } else {
            const errText = hJson?.error || `Risposta HTTP ${hRes.status}`;
            if (hRes.status >= 500 || /429|rate limit|limite/i.test(errText)) {
              hitRateLimit = true;
            }
            for (const item of batch) {
              batchFailures.push({ item, error: errText });
            }
          }
        }
      } catch (err) {
        if (signal?.aborted) break;
        const msg = err instanceof Error ? err.message : 'Errore rete';
        if (/429|rate limit|limite/i.test(msg)) {
          hitRateLimit = true;
        }
        for (const item of batch) {
          batchFailures.push({ item, error: msg });
        }
      }

      if (!signal?.aborted && batchFailures.length > 0) {
        for (const failure of batchFailures) {
          const usedRetries = retriesBySym.get(failure.item.symbol) || 0;
          if (usedRetries < MAX_RETRIES_PER_ASSET) {
            retriesBySym.set(failure.item.symbol, usedRetries + 1);
            totalRetries++;
            queue.push(failure.item);
          } else {
            failedCount++;
            finalErrors.push(`${failure.item.symbol}: ${failure.error}`);
          }
        }
      }

      if (queue.length > 0 && !signal?.aborted) {
        if (hitRateLimit) {
          consecutiveRateLimits = Math.min(consecutiveRateLimits + 1, BACKOFF_SCHEDULE_MS.length);
          const waitMs = BACKOFF_SCHEDULE_MS[consecutiveRateLimits - 1];
          const ok = await sleepWithAbortAndCountdown({
            totalMs: waitMs,
            signal,
            onTick: (remSec) => {
              onProgress({
                running: true,
                completedCount: succeededCount + failedCount,
                totalCount,
                succeededCount,
                failedCount,
                retriesCount: totalRetries,
                cooldownSeconds: remSec,
                currentBatchSymbols: [],
                label: `Limite CoinGecko (429): pausa automatica di ${remSec}s prima del retry...`,
                errors: [...finalErrors],
              });
            },
          });
          if (!ok) break;
        } else {
          consecutiveRateLimits = 0;
          const ok = await sleepWithAbortAndCountdown({
            totalMs: 1200,
            signal,
          });
          if (!ok) break;
        }
      }
    }
  } catch (err) {
    if (!signal?.aborted) {
      finalErrors.push(err instanceof Error ? err.message : 'Errore coda storici cripto.');
    }
  }

  const cancelled = Boolean(signal?.aborted);
  const endState: CryptoHistoryBackfillProgress = {
    running: false,
    completedCount: succeededCount + failedCount,
    totalCount,
    succeededCount,
    failedCount,
    retriesCount: totalRetries,
    cooldownSeconds: 0,
    currentBatchSymbols: [],
    label: cancelled
      ? `Coda interrotta: salvati ${succeededCount} storici su ${totalCount}.`
      : failedCount > 0
        ? `Coda completata: ${succeededCount} storici salvati, ${failedCount} non disponibili sui provider.`
        : `Completamento terminato: ${succeededCount} serie storiche 365gg salvate in cache.`,
    errors: finalErrors,
  };
  onProgress(endState);
  return endState;
}
