export interface YahooCrumbSession {
  cookie: string;
  crumb: string;
  expiresAtMs: number;
}

export interface YahooQuoteSummaryFetchResult {
  ok: boolean;
  status: number;
  payload?: {
    quoteSummary?: {
      result?: Array<Record<string, unknown>>;
      error?: { description?: string };
    };
  };
  errorReason?: string;
}

export const YAHOO_BROWSER_HEADERS: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/json, text/plain, */*',
  'Accept-Language': 'en-US,en;q=0.9,it-IT;q=0.8,it;q=0.7',
};

let cachedSession: YahooCrumbSession | null = null;
let inFlightSessionPromise: Promise<YahooCrumbSession | null> | null = null;

export async function yahooFetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = 7500
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        ...YAHOO_BROWSER_HEADERS,
        ...(options.headers || {}),
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

function extractCookiesFromResponse(resp: Response): string[] {
  const hdrs = resp.headers as Headers & { getSetCookie?: () => string[] };
  if (typeof hdrs.getSetCookie === 'function') {
    const rawList = hdrs.getSetCookie();
    return rawList
      .map((entry) => entry.split(';')[0]?.trim() || '')
      .filter((kv) => kv.includes('='));
  }

  const combined = resp.headers.get('set-cookie') || '';
  if (!combined) return [];

  // Split multiple Set-Cookie headers safely without splitting Expires=Thu, 02 Dec...
  const parts = combined.split(/,(?=\s*[A-Za-z0-9_\-.]+=)/);
  return parts
    .map((entry) => entry.split(';')[0]?.trim() || '')
    .filter((kv) => kv.includes('='));
}

function mergeCookieStrings(existing: string[], incoming: string[]): string {
  const map = new Map<string, string>();
  for (const pair of [...existing, ...incoming]) {
    const eqIdx = pair.indexOf('=');
    if (eqIdx <= 0) continue;
    const name = pair.slice(0, eqIdx).trim();
    if (!name) continue;
    map.set(name, pair.trim());
  }
  return Array.from(map.values()).join('; ');
}

async function acquireSessionInternal(): Promise<YahooCrumbSession | null> {
  try {
    let cookies: string[] = [];

    const r1 = await yahooFetchWithTimeout(
      'https://fc.yahoo.com',
      { redirect: 'manual' },
      6500
    );
    cookies = extractCookiesFromResponse(r1);

    // Follow 1 redirect hop if Yahoo gave a Location without setting cookies yet
    // (avoiding full finance.yahoo.com/quote pages whose response headers overflow Node's limit)
    if (cookies.length === 0) {
      const loc = r1.headers.get('location') || '';
      if (loc && loc.startsWith('https://') && !loc.includes('finance.yahoo.com/quote')) {
        const rRedirect = await yahooFetchWithTimeout(
          loc,
          { redirect: 'manual' },
          6500
        ).catch(() => null);
        if (rRedirect) {
          cookies = extractCookiesFromResponse(rRedirect);
        }
      }
    }

    if (cookies.length === 0) {
      // Fallback seed endpoint that sets session cookies in some cloud regions
      const rFallback = await yahooFetchWithTimeout(
        'https://fc.yahoo.com/consent',
        { redirect: 'manual' },
        5000
      ).catch(() => null);
      if (rFallback) {
        cookies = extractCookiesFromResponse(rFallback);
      }
    }

    const cookieHeader = mergeCookieStrings([], cookies);
    if (!cookieHeader) {
      return null;
    }

    for (const host of ['query1.finance.yahoo.com', 'query2.finance.yahoo.com']) {
      try {
        const r2 = await yahooFetchWithTimeout(
          `https://${host}/v1/test/getcrumb`,
          { headers: { Cookie: cookieHeader } },
          6000
        );
        if (!r2.ok) continue;
        const crumb = (await r2.text()).trim();
        if (!crumb || crumb.includes('<') || crumb.startsWith('{')) continue;

        const session: YahooCrumbSession = {
          cookie: cookieHeader,
          crumb,
          expiresAtMs: Date.now() + 15 * 60 * 1000,
        };
        cachedSession = session;
        return session;
      } catch {
        // Try next Yahoo host
      }
    }

    return null;
  } catch {
    return null;
  }
}

export async function getYahooCrumbSession(
  forceRefresh = false
): Promise<YahooCrumbSession | null> {
  if (!forceRefresh && cachedSession && Date.now() < cachedSession.expiresAtMs) {
    return cachedSession;
  }

  if (forceRefresh) {
    cachedSession = null;
  }

  if (inFlightSessionPromise) {
    return inFlightSessionPromise;
  }

  inFlightSessionPromise = acquireSessionInternal().finally(() => {
    inFlightSessionPromise = null;
  });

  return inFlightSessionPromise;
}

export async function fetchYahooQuoteSummaryJson(
  symbol: string,
  modules: string
): Promise<YahooQuoteSummaryFetchResult> {
  let session = await getYahooCrumbSession(false);
  if (!session) {
    return {
      ok: false,
      status: 0,
      errorReason: 'Sessione Yahoo Finance temporaneamente non disponibile.',
    };
  }

  const buildUrl = (host: string, crumb: string) =>
    `https://${host}/v10/finance/quoteSummary/${encodeURIComponent(
      symbol
    )}?modules=${encodeURIComponent(modules)}&crumb=${encodeURIComponent(crumb)}`;

  const hosts = ['query1.finance.yahoo.com', 'query2.finance.yahoo.com'];

  for (let hostIdx = 0; hostIdx < hosts.length; hostIdx++) {
    const host = hosts[hostIdx];
    try {
      let resp = await yahooFetchWithTimeout(buildUrl(host, session.crumb), {
        headers: { Cookie: session.cookie },
      });

      if (resp.status === 401 || resp.status === 403) {
        const refreshed = await getYahooCrumbSession(true);
        if (refreshed) {
          session = refreshed;
          resp = await yahooFetchWithTimeout(buildUrl(host, session.crumb), {
            headers: { Cookie: session.cookie },
          });
        }
      }

      if (resp.status === 429) {
        return {
          ok: false,
          status: 429,
          errorReason: 'Limite richieste Yahoo Finance raggiunto (429).',
        };
      }

      if (resp.status === 404) {
        return {
          ok: false,
          status: 404,
          errorReason: 'Strumento non trovato su Yahoo Finance (404).',
        };
      }

      if (resp.status >= 500 && hostIdx === 0) {
        continue;
      }

      if (!resp.ok) {
        return {
          ok: false,
          status: resp.status,
          errorReason: `Risposta Yahoo Finance (${resp.status}).`,
        };
      }

      const payload = (await resp.json()) as YahooQuoteSummaryFetchResult['payload'];
      return { ok: true, status: resp.status, payload };
    } catch (err) {
      if (hostIdx === 0) continue;
      return {
        ok: false,
        status: 0,
        errorReason:
          err instanceof Error && err.name === 'AbortError'
            ? 'Timeout connessione Yahoo Finance.'
            : 'Errore di rete verso Yahoo Finance.',
      };
    }
  }

  return {
    ok: false,
    status: 0,
    errorReason: 'Sessione Yahoo Finance temporaneamente non disponibile.',
  };
}
