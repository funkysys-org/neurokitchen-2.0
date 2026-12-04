import fetch, { RequestInit, Response } from 'node-fetch';
import https from 'https';

const rawBase = process.env.GROCY_BASE_URL || '';
export const GROCY_BASE_URL = rawBase.replace(/\/+$/, '');
export const GROCY_API_KEY = process.env.GROCY_API_KEY || '';

const ignoreSsl = process.env.GROCY_IGNORE_SSL === 'true' || process.env.GROCY_IGNORE_SSL === '1';
const httpsAgent = ignoreSsl ? new https.Agent({ rejectUnauthorized: false }) : undefined;

if (ignoreSsl) {
  console.warn('[grocy-client] TLS VERIFICATION DISABLED (GROCY_IGNORE_SSL=true) — Grocy traffic (incl. the API key) is MITM-able. Use only on trusted networks.');
}

// A hung Grocy must not hang the proxy forever.
const GROCY_TIMEOUT_MS = Number(process.env.GROCY_TIMEOUT_MS || 15000);

export function grocyFetch(url: string, init?: RequestInit): Promise<Response> {
  const options: RequestInit = { ...init };
  if (httpsAgent && url.startsWith('https://')) {
    (options as any).agent = httpsAgent;
  }
  (options as any).signal = (options as any).signal ?? AbortSignal.timeout(GROCY_TIMEOUT_MS);
  return fetch(url, options);
}
