import { Router, Request, Response } from 'express';
import fetch from 'node-fetch';
import db from '../db';

const router = Router();

const HERMES_BASE_URL = process.env.HERMES_BASE_URL || '';
const HERMES_API_KEY = process.env.HERMES_API_KEY || '';
const GROCY_BASE_URL = process.env.GROCY_BASE_URL || '';

const SYSTEM_PROMPT = `You are Hermes, an intelligent household management assistant integrated with a Grocy instance at ${GROCY_BASE_URL}.
You help users manage their groceries, shopping lists, recipes, meal plans, and household inventory.
You can answer questions about what's in stock, suggest recipes based on available ingredients, help plan meals, and assist with shopping.
Be concise, friendly, and practical. When referring to specific products or quantities, be precise.
Today's date is ${new Date().toISOString().split('T')[0]}.`;

// GET /api/chat/sessions - list all sessions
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
  const messages = db.prepare(`
    SELECT * FROM chat_messages
    WHERE session_id = ?
    ORDER BY created_at ASC
  `).all(req.params.id);
  res.json(messages);
});

// DELETE /api/chat/sessions/:id - delete a session and all its messages
router.delete('/sessions/:id', (req: Request, res: Response) => {
  db.prepare(`DELETE FROM chat_sessions WHERE id = ?`).run(req.params.id);
  res.status(204).end();
});

// POST /api/chat/sessions/:id/messages - send a message and get a streamed response
router.post('/sessions/:id/messages', async (req: Request, res: Response) => {
  const sessionId = parseInt(req.params.id, 10);
  const { message } = req.body as { message: string };

  if (!message?.trim()) {
    res.status(400).json({ error: 'Message is required' });
    return;
  }

  // Save user message
  db.prepare(`
    INSERT INTO chat_messages (session_id, role, content) VALUES (?, 'user', ?)
  `).run(sessionId, message);

  // Load full conversation history for context
  const history = db.prepare(`
    SELECT role, content FROM chat_messages
    WHERE session_id = ?
    ORDER BY created_at ASC
  `).all(sessionId) as { role: string; content: string }[];

  const messages = [
    { role: 'system', content: SYSTEM_PROMPT },
    ...history,
  ];

  // Set up SSE
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  try {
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
      res.write(`data: ${JSON.stringify({ error: `Hermes error: ${hermesRes.status} ${errText}` })}\n\n`);
      res.end();
      return;
    }

    let fullContent = '';

    hermesRes.body?.on('data', (chunk: Buffer) => {
      const lines = chunk.toString().split('\n').filter(l => l.trim());
      for (const line of lines) {
        if (line.startsWith('data: ')) {
          const data = line.slice(6);
          if (data === '[DONE]') {
            res.write(`data: [DONE]\n\n`);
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
      if (fullContent) {
        db.prepare(`
          INSERT INTO chat_messages (session_id, role, content) VALUES (?, 'assistant', ?)
        `).run(sessionId, fullContent);
        db.prepare(`
          UPDATE chat_sessions SET updated_at = datetime('now') WHERE id = ?
        `).run(sessionId);
      }
      res.write(`data: [DONE]\n\n`);
      res.end();
    });

    hermesRes.body?.on('error', (err: Error) => {
      console.error('Hermes stream error:', err);
      res.write(`data: ${JSON.stringify({ error: 'Stream error' })}\n\n`);
      res.end();
    });
  } catch (err) {
    console.error('Chat route error:', err);
    res.write(`data: ${JSON.stringify({ error: 'Failed to reach Hermes agent' })}\n\n`);
    res.end();
  }
});

export default router;
