import { AuthError, verifyOwnerRequest } from '../_lib/auth.js';
import { ApiRequest, ApiResponse, parseJsonBody } from '../_lib/http.js';
import {
  fetchHistoryWithFallback,
  MarketProviderPreference,
  ProviderHistoryResult,
} from '../_lib/marketProviders.js';

const MAX_HISTORY_BATCH_SYMBOLS = 6;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function parseProvider(raw: unknown): MarketProviderPreference {
  if (raw === 'YAHOO' || raw === 'TWELVEDATA' || raw === 'ALPHAVANTAGE' || raw === 'AUTO') {
    return raw;
  }
  return 'AUTO';
}

export async function handleHistoryRequest(req: ApiRequest, res: ApiResponse): Promise<void> {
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
      symbols?: unknown;
      fromDate?: unknown;
      toDate?: unknown;
      provider?: unknown;
    }>(req);

    const rawSymbols = Array.isArray(body.symbols) ? body.symbols : [];
    const symbols = Array.from(
      new Set(
        rawSymbols
          .filter((s): s is string => typeof s === 'string')
          .map((s) => s.trim().toUpperCase())
          .filter((s) => /^[A-Za-z0-9.\-_:=^\^]{1,24}$/.test(s))
      )
    ).slice(0, MAX_HISTORY_BATCH_SYMBOLS);

    const fromDate = typeof body.fromDate === 'string' ? body.fromDate.trim() : '';
    const toDate = typeof body.toDate === 'string' ? body.toDate.trim() : '';
    const providerPref = parseProvider(body.provider);

    if (symbols.length === 0) {
      res.status(400).json({ error: 'Specifica almeno un simbolo valido.' });
      return;
    }
    if (!DATE_REGEX.test(fromDate) || !DATE_REGEX.test(toDate) || fromDate > toDate) {
      res.status(400).json({ error: 'Intervallo date non valido (formato atteso YYYY-MM-DD).' });
      return;
    }

    const fetchedAtIso = new Date().toISOString();
    const series: ProviderHistoryResult[] = await Promise.all(
      symbols.map((sym) => fetchHistoryWithFallback(sym, fromDate, toDate, providerPref))
    );

    res.status(200).json({
      fetchedAtIso,
      fetchedAtMs: Date.now(),
      fromDate,
      toDate,
      series,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Errore interno recupero storici.';
    res.status(502).json({ error: msg });
  }
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  await handleHistoryRequest(req, res);
}
