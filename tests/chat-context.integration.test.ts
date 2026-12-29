/* eslint-disable @typescript-eslint/no-explicit-any -- fake upstream
   payloads mirror Grocy/Hermes JSON. */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';

const listen = (server: http.Server) =>
  new Promise<number>((resolve) =>
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') resolve(addr.port);
    })
  );

const grocyCalls: { method: string; url: string }[] = [];
let grocyMode: 'ok' | 'fail' = 'ok';
const fixtures: Record<string, any> = {
  '/api/stock': [
    {
      product_id: 1,
      amount: 2,
      is_aggregated_amount: 0,
      best_before_date: '2026-12-31',
      product: { id: 1, name: 'Milk', qu_id_stock: 2 },
    },
  ],
  '/api/stock/volatile?due_soon_days=5': {
    due_products: [],
    overdue_products: [],
    expired_products: [],
    missing_products: [],
  },
  '/api/objects/shopping_list': [],
  '/api/objects/products': [{ id: 1, name: 'Milk', qu_id_stock: 2 }],
  '/api/objects/quantity_units': [{ id: 2, name: 'L', name_plural: 'L' }],
  '/api/objects/recipes': [],
  '/api/objects/shopping_lists': [{ id: 1, name: 'Spesa' }],
  '/api/recipes/fulfillment': [],
};

const grocy = http.createServer((req, res) => {
  grocyCalls.push({ method: req.method || '', url: req.url || '' });
  if (grocyMode === 'fail') {
    res.writeHead(500);
    res.end('{}');
    return;
  }
  const fixture = fixtures[req.url || ''];
  if (fixture === undefined) {
    res.writeHead(404);
    res.end('{}');
    return;
  }
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify(fixture));
});
const grocyPort = await listen(grocy);

const hermesBodies: any[] = [];
const NL = String.fromCharCode(10);
const hermes = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    hermesBodies.push(JSON.parse(body || '{}'));
    const payload = JSON.stringify({
      choices: [{ delta: { content: 'Risposta' } }],
    });
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    res.write('data: ' + payload + NL + NL);
    res.end('data: ' + '[' + 'DONE' + ']' + NL + NL);
  });
});
const hermesPort = await listen(hermes);

process.env.JWT_SECRET = 'test-secret-strong-enough-32-chars-long!';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'nk-chat-'));
process.env.GROCY_BASE_URL = 'http://127.0.0.1:' + grocyPort;
process.env.GROCY_API_KEY = 'grocy-test-key';
process.env.HERMES_BASE_URL = 'http://127.0.0.1:' + hermesPort;
process.env.HERMES_API_KEY = 'hermes-test-key';
process.env.CHAT_CONTEXT_ENABLED = 'true';
process.env.CHAT_CONTEXT_TIMEOUT_MS = '1000';
process.env.GROCY_CATALOG_TTL_MS = '0';

const { buildApp } = await import('../server/src/app');
const { addUser } = await import('../server/src/scripts/add-user');

let server: http.Server;
let base = '';
let token = '';

beforeAll(async () => {
  const app = buildApp();
  server = app.listen(0);
  await new Promise<void>((resolve) =>
    server.once('listening', () => resolve())
  );
  const addr = server.address();
  if (!addr || typeof addr !== 'object') throw new Error('no address');
  base = 'http://127.0.0.1:' + addr.port;
  expect(addUser('admin', 'test-password-1', 'Admin').ok).toBe(true);
  const r = await fetch(base + '/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'test-password-1' }),
  });
  token = (await r.json()).token;
});

afterAll(() => {
  server?.close();
  grocy.close();
  hermes.close();
});

afterEach(() => {
  grocyMode = 'ok';
  process.env.CHAT_CONTEXT_ENABLED = 'true';
});

const authed = (init: RequestInit = {}): RequestInit => ({
  ...init,
  headers: { Authorization: 'Bearer ' + token, ...(init.headers || {}) },
});

async function newSession(): Promise<number> {
  const r = await fetch(base + '/api/chat/sessions', {
    method: 'POST',
    ...authed(),
  });
  return (await r.json()).id;
}

async function sendMessage(id: number, message: string) {
  return fetch(base + '/api/chat/sessions/' + id + '/messages', {
    method: 'POST',
    ...authed({
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message }),
    }),
  });
}

describe('chat context injection', () => {
  it('injects a GET-only snapshot into the Hermes request without persisting it', async () => {
    grocyCalls.length = 0;
    hermesBodies.length = 0;
    const id = await newSession();
    const res = await sendMessage(id, 'Cosa ho in casa?');
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('Risposta');

    const body = hermesBodies[hermesBodies.length - 1];
    const system = body.messages
      .filter((m: any) => m.role === 'system')
      .map((m: any) => m.content)
      .join('\n');
    expect(system).toContain('KITCHEN SNAPSHOT');
    expect(system).toContain('Milk');
    expect(system).not.toContain(process.env.GROCY_BASE_URL);
    expect(system).not.toContain('grocy-test-key');

    expect(grocyCalls.length).toBeGreaterThan(0);
    expect(grocyCalls.every((c) => c.method === 'GET')).toBe(true);

    const list = await (
      await fetch(base + '/api/chat/sessions/' + id + '/messages', authed())
    ).json();
    expect(
      list.every(
        (m: any) => !String(m.content).includes('KITCHEN SNAPSHOT')
      )
    ).toBe(true);
  });

  it('kill switch: no Grocy calls and no snapshot', async () => {
    process.env.CHAT_CONTEXT_ENABLED = 'false';
    grocyCalls.length = 0;
    hermesBodies.length = 0;
    const id = await newSession();
    const res = await sendMessage(id, 'Ciao');
    expect(res.status).toBe(200);
    await res.text();

    expect(grocyCalls.length).toBe(0);
    const body = hermesBodies[hermesBodies.length - 1];
    expect(JSON.stringify(body.messages)).not.toContain('KITCHEN SNAPSHOT');
    const system = body.messages
      .filter((m: any) => m.role === 'system')
      .map((m: any) => m.content)
      .join('\n');
    expect(system).toContain(
      'integrated with a Grocy instance at ' + process.env.GROCY_BASE_URL
    );
  });

  it('degrades honestly when Grocy fails', async () => {
    grocyMode = 'fail';
    hermesBodies.length = 0;
    const id = await newSession();
    const res = await sendMessage(id, 'Cosa scade?');
    expect(res.status).toBe(200);
    await res.text();

    const body = hermesBodies[hermesBodies.length - 1];
    const system = body.messages
      .filter((m: any) => m.role === 'system')
      .map((m: any) => m.content)
      .join('\n');
    expect(system).toContain('KITCHEN DATA UNAVAILABLE');
  });
});
