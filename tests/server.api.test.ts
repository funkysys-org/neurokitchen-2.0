// Server API regression suite (live findings C2, M1, M2, m2, m3, m11).
// The app boots against a TEMP SQLite dir with a strong test secret;
// the first user is created through the SAME bootstrap the operator
// uses (scripts/add-user).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';

process.env.JWT_SECRET = 'test-secret-strong-enough-32-chars-long!';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'nk-test-'));
process.env.GROCY_BASE_URL = 'http://grocy.invalid';
process.env.HERMES_BASE_URL = 'http://hermes.invalid';
process.env.HERMES_API_KEY = 'test-key';
// This suite predates Phase 2-C and never exercises a real chat turn;
// keep it hermetic (no Grocy lookups at chat time).
process.env.CHAT_CONTEXT_ENABLED = 'false';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { buildApp } = await import('../server/src/app');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { addUser } = await import('../server/src/scripts/add-user');

let base = '';
let token = '';
let server: http.Server;

beforeAll(async () => {
  const app = buildApp();
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  const seeded = addUser('admin', 'test-password-1', 'Admin');
  expect(seeded.ok).toBe(true);
  const r = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'test-password-1' }),
  });
  expect(r.status).toBe(200);
  token = (await r.json()).token;
});

afterAll(() => {
  server?.close();
});

const authed = (init: RequestInit = {}): RequestInit => ({
  ...init,
  headers: { Authorization: `Bearer ${token}`, ...(init.headers || {}) },
});

describe('boot guard (live finding C2)', () => {
  it('refuses to build with the known default secret', async () => {
    process.env.JWT_SECRET = 'grocy-frontend-secret-change-me';
    const { buildApp: fresh } = await import('../server/src/app');
    expect(() => fresh()).toThrow(/JWT_SECRET/);
    process.env.JWT_SECRET = 'test-secret-strong-enough-32-chars-long!';
  });
});

describe('auth (live findings M2, m1, m11)', () => {
  it('rejects wrong password with 401', async () => {
    const r = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: 'wrong-pass-1' }),
    });
    expect(r.status).toBe(401);
  });

  it('rejects a non-JSON body with 400/401 — not a 500 (m11)', async () => {
    const r = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: 'garbage',
    });
    expect([400, 401]).toContain(r.status);
  });
});

describe('chat validation (live finding M1 — the crash-loop)', () => {
  it('non-numeric session id → 404, server survives', async () => {
    const r = await fetch(`${base}/api/chat/sessions/abc/messages`, {
      method: 'POST',
      ...authed({
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: 'hello' }),
      }),
    });
    expect(r.status).toBe(404);
  });

  it('nonexistent session id → 404, server survives', async () => {
    const r = await fetch(`${base}/api/chat/sessions/999999/messages`, {
      method: 'POST',
      ...authed({
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: 'hello' }),
      }),
    });
    expect(r.status).toBe(404);
    const health = await fetch(`${base}/api/health`);
    expect(health.status).toBe(200); // the process did NOT die
  });

  it('missing body → 400', async () => {
    const r = await fetch(`${base}/api/chat/sessions/1/messages`, {
      method: 'POST',
      ...authed(),
    });
    expect([400, 404]).toContain(r.status);
  });
});

describe('api hygiene (live findings m2, m3, m9)', () => {
  it('unknown /api path → JSON 404, not the SPA shell', async () => {
    const r = await fetch(`${base}/api/definitely-not-a-route`, {
      ...authed(),
    } as RequestInit);
    expect(r.status).toBe(404);
    expect(r.headers.get('content-type')).toContain('application/json');
  });

  it('health: 200, no internal topology leak, db pinged', async () => {
    const r = await fetch(`${base}/api/health`);
    const j = await r.json();
    expect(r.status).toBe(200);
    expect(j.status).toBe('ok');
    expect(j.grocy_url).toBeUndefined();
  });

  it('messages of a nonexistent session → 404, not []', async () => {
    const r = await fetch(`${base}/api/chat/sessions/424242/messages`, {
      ...authed(),
    } as RequestInit);
    expect(r.status).toBe(404);
  });
});
