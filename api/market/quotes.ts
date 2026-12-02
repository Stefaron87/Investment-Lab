import { AuthError, verifyOwnerRequest } from '../_lib/auth.js';
import { ApiRequest, ApiResponse, parseJsonBody } from '../_lib/http.js';
import {
  fetchQuoteWithFallback,
  fetchYahooQuote,
  MarketProviderPreference,
  ProviderQuoteResult,
} from '../_lib/marketProviders.js';

const MAX_BATCH_SYMBOLS = 8;

const FX_TICKERS = new Map<string, string>([
  ['USD', 'EURUSD=X'],
  ['GBP', 'EURGBP=X'],
  ['CHF', 'EURCHF=X'],
  ['DKK', 'EURDKK=X'],
]);

function parseProvider(raw: unknown): MarketProviderPreference {
  if (raw === 'YAHOO' || raw === 'TWELVEDATA' || raw === 'ALPHAVANTAGE' || raw === 'AUTO') {
    return raw;
  }
  return 'AUTO';
}

export async function handleQuotesRequest(req: ApiRequest, res: ApiResponse): Promise<void> {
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
      includeFx?: unknown;
      provider?: unknown;
    }>(req);

    const rawSymbols = Array.isArray(body.symbols) ? body.symbols : [];
    const symbols = rawSymbols
      .filter((s): s is string => typeof s === 'string')
      .map((s) => s.trim().toUpperCase())
      .filter((s) => /^[A-Za-z0-9.\-_:=^\^]{1,24}$/.test(s))
      .slice(0, MAX_BATCH_SYMBOLS);

    const includeFx = Boolean(body.includeFx);
    const providerPref = parseProvider(body.provider);

    if (symbols.length === 0 && !includeFx) {
      res.status(400).json({ error: 'Specifica almeno un simbolo o includeFx: true.' });
      return;
    }

    const fxRatesToEur: Record<string, number> = { EUR: 1 };
    const fxErrors: Record<string, string> = {};
    const fetchedAtIso = new Date().toISOString();

    if (includeFx) {
      const fxEntries = Array.from(FX_TICKERS.entries());
      const fxResults = await Promise.all(
        fxEntries.map(async ([cur, fxSym]) => ({
          cur,
          result: await fetchYahooQuote(fxSym),
        }))
      );

      for (const { cur, result } of fxResults) {
        if (result.ok && result.price && result.price > 0) {
          // Yahoo EURUSD=X returns USD per 1 EUR -> 1 USD = 1 / rate EUR
          fxRatesToEur[cur] = Number((1 / result.price).toFixed(6));
        } else {
          fxErrors[cur] = result.error || 'Cambio non disponibile.';
        }
      }
    }

    const quotes: ProviderQuoteResult[] = await Promise.all(
      symbols.map((sym) => fetchQuoteWithFallback(sym, providerPref))
    );

    res.status(200).json({
      fetchedAtIso,
      fetchedAtMs: Date.now(),
      providerPreference: providerPref,
      fxRatesToEur,
      fxErrors,
      quotes,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Errore interno recupero quotazioni.';
    res.status(502).json({ error: msg });
  }
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  await handleQuotesRequest(req, res);
}
