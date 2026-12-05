import { AuthError, verifyOwnerRequest } from '../_lib/auth.js';
import { ApiRequest, ApiResponse, parseJsonBody } from '../_lib/http.js';
import { syncMarketNewsAndEvents } from '../_lib/newsProvider.js';

export async function handleNewsSyncRequest(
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

  const body = parseJsonBody<{
    tickers?: unknown;
    sectors?: unknown;
    allowGemini?: unknown;
  }>(req);

  const tickers = Array.isArray(body.tickers)
    ? body.tickers.filter((t): t is string => typeof t === 'string').slice(0, 20)
    : [];
  const sectors = Array.isArray(body.sectors)
    ? body.sectors.filter((s): s is string => typeof s === 'string').slice(0, 12)
    : [];

  try {
    const result = await syncMarketNewsAndEvents({
      tickers,
      sectors,
      allowGemini: body.allowGemini !== false,
    });
    res.status(200).json(result);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Errore nella raccolta notizie ed eventi.';
    res.status(503).json({ error: message });
  }
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  await handleNewsSyncRequest(req, res);
}
