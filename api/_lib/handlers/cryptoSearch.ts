import { AuthError, verifyOwnerRequest } from '../auth.js';
import { fetchTopCryptoAssets, searchCryptoAssets } from '../cryptoProviders.js';
import { ApiRequest, ApiResponse } from '../http.js';

export async function handleCryptoSearchRequest(
  req: ApiRequest,
  res: ApiResponse
): Promise<void> {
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

  try {
    const rawMode = req.query?.mode;
    const mode = typeof rawMode === 'string' ? rawMode.trim().toLowerCase() : 'search';

    if (mode === 'top') {
      const rawLimit = req.query?.limit;
      const rawPage = req.query?.page;
      const limit =
        typeof rawLimit === 'string' && Number.isFinite(Number(rawLimit))
          ? Math.max(10, Math.min(100, Math.round(Number(rawLimit))))
          : 60;
      const page =
        typeof rawPage === 'string' && Number.isFinite(Number(rawPage))
          ? Math.max(1, Math.min(5, Math.round(Number(rawPage))))
          : 1;
      const candidates = await fetchTopCryptoAssets(limit, page);
      res.status(200).json({ candidates });
      return;
    }

    const rawQuery = req.query?.q;
    const queryStr = typeof rawQuery === 'string' ? rawQuery.trim() : '';
    if (!queryStr || queryStr.length < 1) {
      res.status(200).json({ candidates: [] });
      return;
    }

    const candidates = await searchCryptoAssets(queryStr);
    res.status(200).json({ candidates });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Errore ricerca criptovalute.';
    res.status(502).json({ error: msg });
  }
}
