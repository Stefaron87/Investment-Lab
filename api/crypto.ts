import { handleCryptoHistoryRequest } from './_lib/handlers/cryptoHistory.js';
import { handleCryptoNewsRequest } from './_lib/handlers/cryptoNews.js';
import { handleCryptoQuotesRequest } from './_lib/handlers/cryptoQuotes.js';
import { handleCryptoSearchRequest } from './_lib/handlers/cryptoSearch.js';
import { ApiRequest, ApiResponse } from './_lib/http.js';

type CryptoRouteAction = 'quotes' | 'history' | 'news' | 'search';

function resolveCryptoAction(req: ApiRequest): CryptoRouteAction | '' {
  const rawAction = req.query?.action;
  const queryVal =
    typeof rawAction === 'string'
      ? rawAction
      : Array.isArray(rawAction) && typeof rawAction[0] === 'string'
        ? rawAction[0]
        : '';

  if (queryVal) {
    const clean = queryVal.trim().toLowerCase();
    if (clean === 'quotes' || clean === 'history' || clean === 'news' || clean === 'search') {
      return clean;
    }
    return '';
  }

  if (typeof req.url === 'string' && req.url.length > 0) {
    const pathname = req.url.split('?')[0] || '';
    const match = pathname.match(/\/api\/crypto\/([a-z0-9_-]+)/i);
    if (match && match[1]) {
      const clean = match[1].toLowerCase();
      if (clean === 'quotes' || clean === 'history' || clean === 'news' || clean === 'search') {
        return clean;
      }
    }
  }

  return '';
}

export async function handleCryptoRouter(req: ApiRequest, res: ApiResponse): Promise<void> {
  const action = resolveCryptoAction(req);
  switch (action) {
    case 'quotes':
      await handleCryptoQuotesRequest(req, res);
      return;
    case 'history':
      await handleCryptoHistoryRequest(req, res);
      return;
    case 'news':
      await handleCryptoNewsRequest(req, res);
      return;
    case 'search':
      await handleCryptoSearchRequest(req, res);
      return;
    default:
      res.status(400).json({ error: 'Azione API cripto non valida o mancante.' });
  }
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  await handleCryptoRouter(req, res);
}
