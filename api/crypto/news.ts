import { AuthError, verifyOwnerRequest } from '../_lib/auth.js';
import {
  CryptoNewsReliability,
  CryptoRssSourceConfigInput,
  CryptoRssSourceHealthStatus,
  CryptoRssSourceKind,
  CryptoRssSourceStatusOutput,
  syncCryptoNewsFeed,
} from '../_lib/cryptoProviders.js';
import { ApiRequest, ApiResponse, parseJsonBody } from '../_lib/http.js';

const VALID_KINDS = new Set<CryptoRssSourceKind>(['EDITORIAL', 'REGULATOR', 'CUSTOM']);
const VALID_REL = new Set<CryptoNewsReliability>(['ALTA', 'MEDIA', 'BASSA']);
const VALID_STATUSES = new Set<CryptoRssSourceHealthStatus>([
  'OK',
  'TIMEOUT',
  'ERROR',
  'BLOCKED',
  'SKIPPED',
]);

export async function handleCryptoNewsRequest(
  req: ApiRequest,
  res: ApiResponse
): Promise<void> {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Metodo non consentito. Usa POST.' });
    return;
  }

  try {
    await verifyOwnerRequest(req);
  } catch (err) {
    if (err instanceof AuthError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    res.status(401).json({ error: 'Autenticazione non valida.' });
    return;
  }

  try {
    const body = parseJsonBody<{
      heldCodes?: unknown;
      catalogCodes?: unknown;
      sources?: unknown;
      previousStatuses?: unknown;
      existingHashes?: unknown;
      sinceMs?: unknown;
      allowGemini?: unknown;
      preferHighPriorityOnly?: unknown;
    }>(req);

    const heldCodes = Array.isArray(body.heldCodes)
      ? body.heldCodes
          .filter((x): x is string => typeof x === 'string')
          .map((x) => x.trim().toUpperCase().slice(0, 16))
          .filter(Boolean)
          .slice(0, 20)
      : [];

    const catalogCodes = Array.isArray(body.catalogCodes)
      ? body.catalogCodes
          .filter((x): x is string => typeof x === 'string')
          .map((x) => x.trim().toUpperCase().slice(0, 16))
          .filter(Boolean)
          .slice(0, 30)
      : [];

    const sources: CryptoRssSourceConfigInput[] | undefined = Array.isArray(body.sources)
      ? body.sources
          .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
          .slice(0, 25)
          .map((item) => ({
            id:
              typeof item.id === 'string'
                ? item.id.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 64) || 'custom'
                : 'custom',
            name:
              typeof item.name === 'string' && item.name.trim()
                ? item.name.trim().slice(0, 80)
                : 'Feed RSS',
            url: typeof item.url === 'string' ? item.url.trim().slice(0, 300) : '',
            kind: VALID_KINDS.has(item.kind as CryptoRssSourceKind)
              ? (item.kind as CryptoRssSourceKind)
              : 'CUSTOM',
            defaultReliability: VALID_REL.has(item.defaultReliability as CryptoNewsReliability)
              ? (item.defaultReliability as CryptoNewsReliability)
              : 'MEDIA',
            enabled: item.enabled !== false,
            custom: Boolean(item.custom),
          }))
          .filter((s) => s.url.startsWith('https://'))
      : undefined;

    const previousStatuses: CryptoRssSourceStatusOutput[] = Array.isArray(body.previousStatuses)
      ? body.previousStatuses
          .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
          .slice(0, 25)
          .map((item) => ({
            sourceId: typeof item.sourceId === 'string' ? item.sourceId.slice(0, 64) : '',
            sourceName: typeof item.sourceName === 'string' ? item.sourceName.slice(0, 80) : '',
            url: typeof item.url === 'string' ? item.url.slice(0, 300) : '',
            kind: VALID_KINDS.has(item.kind as CryptoRssSourceKind)
              ? (item.kind as CryptoRssSourceKind)
              : 'CUSTOM',
            enabled: item.enabled !== false,
            status: VALID_STATUSES.has(item.status as CryptoRssSourceHealthStatus)
              ? (item.status as CryptoRssSourceHealthStatus)
              : 'SKIPPED',
            itemsFetched:
              typeof item.itemsFetched === 'number' && Number.isFinite(item.itemsFetched)
                ? Math.max(0, Math.min(500, item.itemsFetched))
                : 0,
            lastAttemptIso:
              typeof item.lastAttemptIso === 'string' ? item.lastAttemptIso.slice(0, 40) : '',
            lastSuccessIso:
              typeof item.lastSuccessIso === 'string' ? item.lastSuccessIso.slice(0, 40) : '',
            detail: typeof item.detail === 'string' ? item.detail.slice(0, 160) : '',
          }))
      : [];

    const existingHashes = Array.isArray(body.existingHashes)
      ? body.existingHashes
          .filter((h): h is string => typeof h === 'string')
          .map((h) => h.trim().slice(0, 64))
          .filter(Boolean)
          .slice(0, 400)
      : [];

    const sinceMs =
      typeof body.sinceMs === 'number' && Number.isFinite(body.sinceMs) && body.sinceMs > 0
        ? body.sinceMs
        : 0;

    const result = await syncCryptoNewsFeed({
      heldCodes,
      catalogCodes,
      sources,
      previousStatuses,
      existingHashes,
      sinceMs,
      allowGemini: body.allowGemini !== false,
      preferHighPriorityOnly: Boolean(body.preferHighPriorityOnly),
    });
    res.status(200).json(result);
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : 'Errore sincronizzazione notizie cripto.';
    res.status(502).json({ error: msg });
  }
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  await handleCryptoNewsRequest(req, res);
}
