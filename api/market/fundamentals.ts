import { AuthError, verifyOwnerRequest } from '../_lib/auth';
import {
  fetchFundamentalsWithFallback,
  ProviderFundamentalResult,
} from '../_lib/fundamentalsProvider';
import type { ApiRequest, ApiResponse } from '../_lib/http';

const MAX_FUNDAMENTALS_BATCH = 4;

export async function handleFundamentalsRequest(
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

  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
    symbols?: unknown;
  };

  const rawSymbols = Array.isArray(body.symbols) ? body.symbols : [];
  const symbols = Array.from(
    new Set(
      rawSymbols
        .filter((s): s is string => typeof s === 'string')
        .map((s) => s.trim().toUpperCase())
        .filter((s) => /^[A-Za-z0-9.\-_:=^\^]{1,24}$/.test(s))
    )
  ).slice(0, MAX_FUNDAMENTALS_BATCH);

  if (symbols.length === 0) {
    res.status(400).json({ error: 'Specifica almeno un simbolo valido.' });
    return;
  }

  const fetchedAtIso = new Date().toISOString();
  const fundamentals: ProviderFundamentalResult[] = await Promise.all(
    symbols.map((sym) => fetchFundamentalsWithFallback(sym))
  );

  res.status(200).json({
    fetchedAtIso,
    fetchedAtMs: Date.now(),
    fundamentals,
  });
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  await handleFundamentalsRequest(req, res);
}
