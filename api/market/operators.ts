import { AuthError, verifyOwnerRequest } from '../_lib/auth.js';
import { ApiRequest, ApiResponse, parseJsonBody } from '../_lib/http.js';
import {
  fetchOperatorSnapshot,
  ProviderOperatorResult,
} from '../_lib/operatorsProvider.js';

const MAX_OPERATORS_BATCH = 3;

export async function handleOperatorsRequest(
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
      items?: unknown;
      includeSearchSummary?: unknown;
    }>(req);

    const rawItems = Array.isArray(body.items) ? body.items : [];
    const normalizedItems: Array<{ symbol: string; productName: string }> = [];
    const seen = new Set<string>();

    for (const item of rawItems) {
      if (!item || typeof item !== 'object') continue;
      const rawSym = (item as { symbol?: unknown }).symbol;
      const rawName = (item as { productName?: unknown }).productName;
      if (typeof rawSym !== 'string') continue;
      const symbol = rawSym.trim().toUpperCase();
      if (!/^[A-Za-z0-9.\-_:=^\^]{1,24}$/.test(symbol) || seen.has(symbol)) continue;
      seen.add(symbol);
      const productName =
        typeof rawName === 'string' && rawName.trim().length > 0
          ? rawName.trim().slice(0, 140)
          : symbol;
      normalizedItems.push({ symbol, productName });
      if (normalizedItems.length >= MAX_OPERATORS_BATCH) break;
    }

    if (normalizedItems.length === 0) {
      res.status(400).json({ error: 'Specifica almeno un simbolo azionario valido.' });
      return;
    }

    const includeSearchSummary =
      body.includeSearchSummary === true && normalizedItems.length === 1;

    const fetchedAtMs = Date.now();
    const fetchedAtIso = new Date(fetchedAtMs).toISOString();

    const operators: ProviderOperatorResult[] = await Promise.all(
      normalizedItems.map((it) =>
        fetchOperatorSnapshot({
          symbol: it.symbol,
          productName: it.productName,
          includeSearchSummary,
        })
      )
    );

    res.status(200).json({
      fetchedAtIso,
      fetchedAtMs,
      operators,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Errore interno dati operatori.';
    res.status(502).json({ error: msg });
  }
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  await handleOperatorsRequest(req, res);
}
