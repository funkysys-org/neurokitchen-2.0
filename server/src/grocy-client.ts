import fetch, { RequestInit, Response } from 'node-fetch';
import https from 'https';

const rawBase = process.env.GROCY_BASE_URL || '';
export const GROCY_BASE_URL = rawBase.replace(/\/+$/, '');
export const GROCY_API_KEY = process.env.GROCY_API_KEY || '';

const ignoreSsl = process.env.GROCY_IGNORE_SSL === 'true' || process.env.GROCY_IGNORE_SSL === '1';
const httpsAgent = ignoreSsl ? new https.Agent({ rejectUnauthorized: false }) : undefined;

if (ignoreSsl) {
  console.log('[grocy-client] SSL verification disabled (GROCY_IGNORE_SSL=true)');
}

export function grocyFetch(url: string, init?: RequestInit): Promise<Response> {
  const options: RequestInit = { ...init };
  if (httpsAgent && url.startsWith('https://')) {
    (options as any).agent = httpsAgent;
  }
  return fetch(url, options);
}
