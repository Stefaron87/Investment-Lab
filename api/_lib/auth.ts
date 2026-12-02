import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { ApiRequest } from './http.js';

const AUTHORIZED_EMAIL = 'ronco.stefano@gmail.com';
const DEFAULT_FIREBASE_PROJECT_ID = 'annular-motif-lvdpx';
const CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedProjectId: string | null = null;
let cachedCerts: { certs: Record<string, string>; expiresAtMs: number } | null = null;

function getFirebaseProjectId(): string {
  if (cachedProjectId) return cachedProjectId;
  const envProjectId =
    process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID;
  if (envProjectId && envProjectId.trim()) {
    cachedProjectId = envProjectId.trim();
    return cachedProjectId;
  }

  const candidatePaths = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
  ];
  try {
    candidatePaths.push(
      new URL('../../firebase-applet-config.json', import.meta.url).pathname
    );
  } catch {
    // ignore URL resolution fallback failure
  }

  for (const candidatePath of candidatePaths) {
    try {
      if (fs.existsSync(candidatePath)) {
        const raw = fs.readFileSync(candidatePath, 'utf-8');
        const parsed = JSON.parse(raw) as { projectId?: string };
        if (parsed.projectId && parsed.projectId.trim()) {
          cachedProjectId = parsed.projectId.trim();
          return cachedProjectId;
        }
      }
    } catch {
      // ignore read failure and fall through
    }
  }

  cachedProjectId = DEFAULT_FIREBASE_PROJECT_ID;
  return cachedProjectId;
}

async function getGoogleCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (cachedCerts && cachedCerts.expiresAtMs > now) {
    return cachedCerts.certs;
  }

  const resp = await fetch(CERTS_URL);
  if (!resp.ok) {
    throw new Error(`Impossibile recuperare i certificati Firebase (${resp.status}).`);
  }

  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/);
  const ttlSec = maxAgeMatch ? parseInt(maxAgeMatch[1], 10) : 3600;
  const certs = (await resp.json()) as Record<string, string>;

  cachedCerts = {
    certs,
    expiresAtMs: now + Math.max(60, ttlSec - 60) * 1000,
  };
  return certs;
}

function decodeBase64UrlJson<T>(segment: string): T {
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/');
  const jsonStr = Buffer.from(padded, 'base64').toString('utf-8');
  return JSON.parse(jsonStr) as T;
}

export interface VerifiedOwner {
  uid: string;
  email: string;
}

export async function verifyOwnerRequest(req: ApiRequest): Promise<VerifiedOwner> {
  const authHeader = req.headers['authorization'] || req.headers['Authorization'];
  const headerStr = Array.isArray(authHeader) ? authHeader[0] : authHeader;

  if (!headerStr || !headerStr.startsWith('Bearer ')) {
    throw new AuthError('Token di autenticazione mancante.', 401);
  }

  const token = headerStr.slice('Bearer '.length).trim();
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new AuthError('Token di autenticazione non valido.', 401);
  }

  const [headerB64, payloadB64, sigB64] = parts;
  const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerB64);
  const payload = decodeBase64UrlJson<{
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    email_verified?: boolean;
  }>(payloadB64);

  if (header.alg !== 'RS256' || !header.kid) {
    throw new AuthError('Algoritmo del token non supportato.', 401);
  }

  const certs = await getGoogleCerts();
  const certPem = certs[header.kid];
  if (!certPem) {
    // Force refresh once in case of key rotation
    cachedCerts = null;
    const refreshedCerts = await getGoogleCerts();
    if (!refreshedCerts[header.kid]) {
      throw new AuthError('Chiave di firma del token non riconosciuta.', 401);
    }
  }

  const finalCert = (await getGoogleCerts())[header.kid];
  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();

  const sigBuf = Buffer.from(sigB64.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  const signatureValid = verifier.verify(finalCert, sigBuf);
  if (!signatureValid) {
    throw new AuthError('Firma del token non valida.', 401);
  }

  const projectId = getFirebaseProjectId();
  const nowSec = Math.floor(Date.now() / 1000);

  if (payload.aud !== projectId) {
    throw new AuthError('Audience del token non corrispondente al progetto.', 401);
  }
  if (payload.iss !== `https://securetoken.google.com/${projectId}`) {
    throw new AuthError('Issuer del token non valido.', 401);
  }
  if (!payload.sub || !payload.exp || payload.exp <= nowSec) {
    throw new AuthError('Token scaduto.', 401);
  }
  if (!payload.email_verified || payload.email !== AUTHORIZED_EMAIL) {
    throw new AuthError('Account non autorizzato.', 403);
  }

  return {
    uid: payload.sub,
    email: payload.email,
  };
}

export class AuthError extends Error {
  statusCode: number;
  constructor(message: string, statusCode: number) {
    super(message);
    this.statusCode = statusCode;
  }
}
