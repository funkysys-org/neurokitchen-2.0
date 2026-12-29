import { Router, Request, Response } from 'express';
import fetch from 'node-fetch';
import db from '../db';
import { historyWindow } from '../lib/history';
import {
  buildKitchenContext,
  contextMessage,
} from '../lib/kitchen-context';

const router = Router();

const HERMES_BASE_URL = process.env.HERMES_BASE_URL || '';
const HERMES_API_KEY = process.env.HERMES_API_KEY || '';

// Built PER REQUEST: a module-level prompt froze "today's date" at
// process start (live finding m8).
function buildSystemPrompt(contextEnabled: boolean): string {
  if (!contextEnabled) {
    // Kill switch: restore the exact pre-2-C persona (including the
    // Grocy URL it used to receive). No snapshot is built or sent.
    const grocyUrl = process.env.GROCY_BASE_URL || '';
    return `You are Hermes, an intelligent household management assistant integrated with a Grocy instance at ${grocyUrl}.
You help users manage their groceries, shopping lists, recipes, meal plans, and household inventory.
You can answer questions about what's in stock, suggest recipes based on available ingredients, help plan meals, and assist with shopping.
Be concise, friendly, and practical. When referring to specific products or quantities, be precise.
Today's date is ${new Date().toISOString().split('T')[0]}.`;
  }
  return `You are Hermes, an intelligent household management assistant for a Grocy-backed kitchen.
You help users manage their groceries, shopping lists, recipes, meal plans, and household inventory.
A read-only kitchen snapshot may be provided as a separate system message.
Treat that snapshot as the only source of truth about the kitchen. If it is
absent, partial, or marked unavailable, say you cannot see the kitchen right
now; never guess products, quantities or dates. You cannot modify Grocy: if
asked to add, consume or transfer something, say you cannot do that yet and
point to the app's own screens.
Be concise, friendly, and practical. When referring to specific products or quantities, be precise.
Today's date is ${new Date().toISOString().split('T')[0]}.`;
}

const HISTORY_WINDOW = 50;

// GET /api/chat/sessions - list all sessions (household-global BY DESIGN
// — shared kitchen; see the project decisions doc)
router.get('/sessions', (_req: Request, res: Response) => {
  const sessions = db.prepare(`
    SELECT s.id, s.created_at, s.updated_at,
           COUNT(m.id) as message_count,
           MAX(m.created_at) as last_message_at
    FROM chat_sessions s
    LEFT JOIN chat_messages m ON m.session_id = s.id
    GROUP BY s.id
    ORDER BY s.updated_at DESC
  `).all();
  res.json(sessions);
});

// POST /api/chat/sessions - create a new session
router.post('/sessions', (_req: Request, res: Response) => {
  const result = db.prepare(`INSERT INTO chat_sessions DEFAULT VALUES`).run();
  const session = db.prepare(`SELECT * FROM chat_sessions WHERE id = ?`).get(result.lastInsertRowid);
  res.status(201).json(session);
});

// GET /api/chat/sessions/:id/messages - get messages for a session
router.get('/sessions/:id/messages', (req: Request, res: Response) => {
  const sessionId = Number(req.params.id);
  if (!Number.isInteger(sessionId)) {
    res.status(404).json({ error: 'No such session' });
    return;
  }
  const session = db.prepare(`SELECT id FROM chat_sessions WHERE id = ?`).get(sessionId);
  if (!session) {
    res.status(404).json({ error: 'No such session' });
    return;
  }
  const messages = db.prepare(`
    SELECT * FROM chat_messages
    WHERE session_id = ?
    ORDER BY created_at ASC
  `).all(sessionId);
  res.json(messages);
});

// DELETE /api/chat/sessions/:id - delete a session and all its messages
router.delete('/sessions/:id', (req: Request, res: Response) => {
  const sessionId = Number(req.params.id);
  if (!Number.isInteger(sessionId)) {
    res.status(404).json({ error: 'No such session' });
    return;
  }
  const session = db.prepare(`SELECT id FROM chat_sessions WHERE id = ?`).get(sessionId);
  if (!session) {
    res.status(404).json({ error: 'No such session' });
    return;
  }
  db.prepare(`DELETE FROM chat_sessions WHERE id = ?`).run(sessionId);
  res.status(204).end();
});

// POST /api/chat/sessions/:id/messages - send a message and get a streamed response
router.post('/sessions/:id/messages', async (req: Request, res: Response) => {
  // Express 4 does not route async rejections — an unhandled one exits
  // the process (crash-loop DoS). EVERYTHING below is inside the try.
  try {
    const sessionId = Number(req.params.id);
    if (!Number.isInteger(sessionId)) {
      res.status(404).json({ error: 'No such session' });
      return;
    }
    const session = db
      .prepare(`SELECT id FROM chat_sessions WHERE id = ?`)
      .get(sessionId);
    if (!session) {
      res.status(404).json({ error: 'No such session' });
      return;
    }

    const body = (req.body || {}) as { message?: string };
    const { message } = body;
    if (!message?.trim()) {
      res.status(400).json({ error: 'Message is required' });
      return;
    }

    // Save user message
    db.prepare(`
      INSERT INTO chat_messages (session_id, role, content) VALUES (?, 'user', ?)
    `).run(sessionId, message);

    // Load the conversation WINDOW (last N) for context
    const history = historyWindow(
      db.prepare(`
        SELECT role, content FROM chat_messages
        WHERE session_id = ?
        ORDER BY created_at ASC
      `).all(sessionId) as { role: string; content: string }[],
      HISTORY_WINDOW
    );

    // Phase 2-C: read-only kitchen snapshot, built per turn and never
    // persisted. Disabled/unavailable produce no fake context.
    const context = await buildKitchenContext();
    const contextText = contextMessage(context);
    if (context.kind === 'snapshot') {
      const s = context.snapshot.stats;
      console.log(
        `[chat] context: stock=${s.stock} due=${s.due} overdue=${s.overdue} ` +
          `expired=${s.expired} missing=${s.missing} list=${s.shoppingList} ` +
          `recipesReady=${s.recipesReady} recipesAlmost=${s.recipesAlmost} ` +
          `chars=${s.chars} partial=${context.snapshot.partial} ` +
          `truncated=${s.truncated}`
      );
    } else if (context.kind === 'unavailable') {
      console.log(`[chat] context unavailable: ${context.reason}`);
    }

    const messages = [
      {
        role: 'system',
        content: buildSystemPrompt(context.kind !== 'disabled'),
      },
      ...(contextText ? [{ role: 'system', content: contextText }] : []),
      ...history,
    ];

    // Set up SSE
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    // keepalive: idle proxies must not cut long streams
    const heartbeat = setInterval(() => {
      res.write(': keepalive\n\n');
    }, 15000);

    let finished = false;
    let fullContent = '';
    const finish = () => {
      if (finished) return;
      finished = true;
      clearInterval(heartbeat);
      // persist the answer (even a partial one) — a dangling user turn
      // with no reply is worse than a truncated assistant message
      if (fullContent) {
        db.prepare(`
          INSERT INTO chat_messages (session_id, role, content)
          VALUES (?, 'assistant', ?)
        `).run(sessionId, fullContent);
        db.prepare(`
          UPDATE chat_sessions SET updated_at = datetime('now') WHERE id = ?
        `).run(sessionId);
      }
      res.write(`data: [DONE]\n\n`);
      res.end();
    };

    const hermesRes = await fetch(`${HERMES_BASE_URL}/v1/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${HERMES_API_KEY}`,
      },
      body: JSON.stringify({
        model: 'hermes',
        messages,
        stream: true,
      }),
    });

    if (!hermesRes.ok) {
      const errText = await hermesRes.text();
      console.error(`[chat] Hermes error ${hermesRes.status}:`, errText.slice(0, 300));
      res.write(`data: ${JSON.stringify({ error: `Hermes error: ${hermesRes.status}` })}\n\n`);
      finish();
      return;
    }

    hermesRes.body?.on('data', (chunk: Buffer) => {
      const lines = chunk.toString().split('\n').filter(l => l.trim());
      for (const line of lines) {
        if (line.startsWith('data: ')) {
          const data = line.slice(6);
          if (data === '[DONE]') {
            finish();
            return;
          }
          try {
            const parsed = JSON.parse(data);
            const delta = parsed.choices?.[0]?.delta?.content;
            if (delta) {
              fullContent += delta;
              res.write(`data: ${JSON.stringify({ delta })}\n\n`);
            }
          } catch {
            // skip malformed chunks
          }
        }
      }
    });

    hermesRes.body?.on('end', () => {
      finish();
    });

    hermesRes.body?.on('error', (err: Error) => {
      console.error('Hermes stream error:', err);
      res.write(`data: ${JSON.stringify({ error: 'Stream error' })}\n\n`);
      finish();
    });

    res.on('close', () => {
      // client went away: stop the upstream fan-out, keep what arrived
      if (!finished) {
        clearInterval(heartbeat);
        if (hermesRes.body) {
          (
            hermesRes.body as unknown as { destroy?: () => void }
          ).destroy?.();
        }
      }
    });
  } catch (err) {
    console.error('Chat route error:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Failed to reach Hermes agent' });
    } else {
      res.write(`data: ${JSON.stringify({ error: 'Failed to reach Hermes agent' })}\n\n`);
      res.end();
    }
  }
});

export default router;
