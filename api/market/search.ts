import { AuthError, verifyOwnerRequest } from '../_lib/auth.js';
import type { ApiRequest, ApiResponse } from '../_lib/http.js';
import { searchMarketProducts } from '../_lib/marketProviders.js';

export async function handleSearchRequest(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Metodo non consentito. Usa GET.' });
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

  const rawQ = req.query?.q;
  const qStr = (
    typeof rawQ === 'string'
      ? rawQ
      : Array.isArray(rawQ) && typeof rawQ[0] === 'string'
        ? rawQ[0]
        : ''
  ).trim();
  if (qStr.length < 2 || qStr.length > 80) {
    res.status(400).json({ error: 'Inserisci almeno 2 caratteri (max 80) per la ricerca.' });
    return;
  }

  try {
    const results = await searchMarketProducts(qStr);
    res.status(200).json({ query: qStr, results });
  } catch {
    res.status(502).json({ error: 'Ricerca prodotti momentaneamente non disponibile.' });
  }
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  await handleSearchRequest(req, res);
}
