import { AuthError, verifyOwnerRequest } from '../_lib/auth.js';
import type { ApiRequest, ApiResponse } from '../_lib/http.js';

export async function handleStatusRequest(req: ApiRequest, res: ApiResponse): Promise<void> {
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

  res.status(200).json({
    providers: {
      YAHOO: {
        configured: true,
        label: 'Yahoo Finance (gratuito, senza chiave)',
        note: 'Dati ritardati ~15 min o chiusura precedente; supporta borse EU (.MI, .DE, .AS, .PA, .SW, .CO, .L) e USA.',
      },
      TWELVEDATA: {
        configured: Boolean(process.env.TWELVE_DATA_API_KEY),
        label: 'Twelve Data (opzionale via TWELVE_DATA_API_KEY)',
        note: 'Piano gratuito fino a 800 chiamate/giorno, 8/minuto.',
      },
      ALPHAVANTAGE: {
        configured: Boolean(process.env.ALPHA_VANTAGE_API_KEY),
        label: 'Alpha Vantage (opzionale via ALPHA_VANTAGE_API_KEY)',
        note: 'Piano gratuito fino a 25 chiamate/giorno.',
      },
      GEMINI: {
        configured: Boolean(process.env.GEMINI_API_KEY),
        label: 'Gemini API + Google Search Grounding (GEMINI_API_KEY)',
        note: 'Modello gemini-4-hydrogen server-side per notizie, analisi d’impatto e calendario eventi.',
      },
    },
  });
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  await handleStatusRequest(req, res);
}
