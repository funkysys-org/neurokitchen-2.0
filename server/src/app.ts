import path from 'path';
import express, { Express } from 'express';
import db from './db';
import grocyRouter from './routes/grocy';
import chatRouter from './routes/chat';
import authRouter from './routes/auth';
import { requireAuth } from './middleware/auth';

/**
 * Fail-loud boot guard: a missing or known-weak JWT_SECRET would let
 * anyone mint valid tokens (the secret signs 7-day auth tokens).
 * The fleet doctrine applies here too — refuse to boot, never a
 * silent fallback. Tests inject a strong value before import.
 */
export function assertJwtSecret(): void {
  const secret = process.env.JWT_SECRET || '';
  if (
    !secret ||
    secret === 'grocy-frontend-secret-change-me' ||
    secret.length < 32
  ) {
    throw new Error(
      'JWT_SECRET is missing, shorter than 32 chars, or the known ' +
        'default — refusing to boot (it signs the auth tokens). Generate ' +
        'one with: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"'
    );
  }
}

export function buildApp(): Express {
  assertJwtSecret(); // no weak-secret builds, tests included
  const app = express();

  // Same-origin app (the SPA is served by this server; the vite dev
  // server proxies /api) — no wildcard CORS.
  app.use(express.json());

  // Public auth route
  app.use('/api/auth', authRouter);

  // Protected API routes
  app.use('/api/grocy', requireAuth, grocyRouter);
  app.use('/api/chat', requireAuth, chatRouter);

  // Health check (public): DB ping, no internal topology leak
  app.get('/api/health', (_req, res) => {
    try {
      db.prepare('SELECT 1').get();
      res.json({ status: 'ok' });
    } catch {
      res.status(503).json({ status: 'degraded' });
    }
  });

  // Unknown API paths: honest JSON 404s, never the SPA shell
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  // Serve static React build in production
  const CLIENT_BUILD = path.join(__dirname, '../public');
  const INDEX_HTML = path.join(CLIENT_BUILD, 'index.html');
  app.use(
    express.static(CLIENT_BUILD, {
      index: false,
      setHeaders: (res, filePath) => {
        if (filePath.includes(`${path.sep}assets${path.sep}`)) {
          // content-hashed bundles are immutable
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        }
      },
    })
  );
  app.get('*', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache'); // rebuilds must propagate
    res.sendFile(INDEX_HTML, (err) => {
      if (err) {
        // SPA build not present (dev/tests): honest 503, not a stack trace
        if (!res.headersSent) {
          res.status(503).json({ error: 'client build not available' });
        }
      }
    });
  });

  return app;
}
