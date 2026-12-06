import { handleFundamentalsRequest } from './_lib/handlers/marketFundamentals.js';
import { handleHistoryRequest } from './_lib/handlers/marketHistory.js';
import { handleOperatorsRequest } from './_lib/handlers/marketOperators.js';
import { handleQuotesRequest } from './_lib/handlers/marketQuotes.js';
import { handleSearchRequest } from './_lib/handlers/marketSearch.js';
import { handleStatusRequest } from './_lib/handlers/marketStatus.js';
import { ApiRequest, ApiResponse } from './_lib/http.js';

type MarketRouteAction =
  | 'quotes'
  | 'history'
  | 'fundamentals'
  | 'operators'
  | 'search'
  | 'status';

function resolveMarketAction(req: ApiRequest): MarketRouteAction | '' {
  const rawAction = req.query?.action;
  const queryVal =
    typeof rawAction === 'string'
      ? rawAction
      : Array.isArray(rawAction) && typeof rawAction[0] === 'string'
        ? rawAction[0]
        : '';

  if (queryVal) {
    const clean = queryVal.trim().toLowerCase();
    if (
      clean === 'quotes' ||
      clean === 'history' ||
      clean === 'fundamentals' ||
      clean === 'operators' ||
      clean === 'search' ||
      clean === 'status'
    ) {
      return clean;
    }
    return '';
  }

  if (typeof req.url === 'string' && req.url.length > 0) {
    const pathname = req.url.split('?')[0] || '';
    const match = pathname.match(/\/api\/market\/([a-z0-9_-]+)/i);
    if (match && match[1]) {
      const clean = match[1].toLowerCase();
      if (
        clean === 'quotes' ||
        clean === 'history' ||
        clean === 'fundamentals' ||
        clean === 'operators' ||
        clean === 'search' ||
        clean === 'status'
      ) {
        return clean;
      }
    }
  }

  return '';
}

export async function handleMarketRouter(req: ApiRequest, res: ApiResponse): Promise<void> {
  const action = resolveMarketAction(req);
  switch (action) {
    case 'quotes':
      await handleQuotesRequest(req, res);
      return;
    case 'history':
      await handleHistoryRequest(req, res);
      return;
    case 'fundamentals':
      await handleFundamentalsRequest(req, res);
      return;
    case 'operators':
      await handleOperatorsRequest(req, res);
      return;
    case 'search':
      await handleSearchRequest(req, res);
      return;
    case 'status':
      await handleStatusRequest(req, res);
      return;
    default:
      res.status(400).json({ error: 'Azione API mercato non valida o mancante.' });
  }
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  await handleMarketRouter(req, res);
}
