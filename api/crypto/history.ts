import { AuthError, verifyOwnerRequest } from '../_lib/auth.js';
import {
  CryptoDataProviderPref,
  CryptoQuoteRequestItem,
  fetchCryptoHistory,
} from '../_lib/cryptoProviders.js';
import { ApiRequest, ApiResponse, parseJsonBody } from '../_lib/http.js';

const MAX_CRYPTO_HISTORY_BATCH = 12;
const VALID_PROVIDERS = new Set<CryptoDataProviderPref>([
  'AUTO',
  'COINGECKO',
  'KRAKEN',
  'COINBASE',
]);

export async function handleCryptoHistoryRequest(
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
      assets?: unknown;
      days?: unknown;
      preferredProvider?: unknown;
    }>(req);
    const rawAssets = Array.isArray(body.assets) ? body.assets : [];
    const assets: CryptoQuoteRequestItem[] = [];

    for (const raw of rawAssets.slice(0, MAX_CRYPTO_HISTORY_BATCH)) {
      if (!raw || typeof raw !== 'object') continue;
      const r = raw as Record<string, unknown>;
      const symbol = typeof r.symbol === 'string' ? r.symbol.trim().toUpperCase() : '';
      const baseCode = typeof r.baseCode === 'string' ? r.baseCode.trim().toUpperCase() : '';
      const coingeckoId =
        typeof r.coingeckoId === 'string' ? r.coingeckoId.trim().toLowerCase() : '';
      if (!symbol || !/^[A-Za-z0-9.\-_]{1,24}$/.test(symbol)) continue;
      assets.push({
        symbol,
        baseCode: baseCode || symbol.replace(/-(EUR|USD)$/i, ''),
        coingeckoId,
      });
    }

    if (assets.length === 0) {
      res.status(400).json({ error: 'Specifica almeno un asset cripto per lo storico.' });
      return;
    }

    const rawPref =
      typeof body.preferredProvider === 'string' ? body.preferredProvider.trim().toUpperCase() : 'AUTO';
    const preferredProvider: CryptoDataProviderPref = VALID_PROVIDERS.has(
      rawPref as CryptoDataProviderPref
    )
      ? (rawPref as CryptoDataProviderPref)
      : 'AUTO';

    const days = typeof body.days === 'number' ? body.days : 365;
    const result = await fetchCryptoHistory(assets, days, preferredProvider);
    res.status(200).json(result);
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : 'Errore interno recupero storico cripto.';
    res.status(502).json({ error: msg });
  }
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  await handleCryptoHistoryRequest(req, res);
}
