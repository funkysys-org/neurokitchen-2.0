import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import db from '../db';

const router = Router();

// The signing secret is validated by app.ts's assertJwtSecret() at
// boot — no silent fallback here (fail-loud doctrine).
export const JWT_SECRET = process.env.JWT_SECRET || '';

// Pre-computed decoy hash: the not-found path pays the SAME bcrypt cost
// as the wrong-password path (username enumeration by timing, m1).
const TIMING_DECOY_HASH = "$2b$10$xav3Uxxey/5QGExSIAiPGeQKUjnKNsh/QogFmHKQWoKZI8Kpnvrp2";
const JWT_EXPIRY = '7d';

interface UserRow {
  id: number;
  username: string;
  password_hash: string;
  display_name: string;
}

router.post('/login', async (req: Request, res: Response) => {
  const body = (req.body || {}) as { username?: string; password?: string };
  const { username, password } = body;

  if (!username || !password) {
    res.status(400).json({ error: 'Username and password are required' });
    return;
  }

  try {
    const user = db
      .prepare('SELECT id, username, password_hash, display_name FROM users WHERE username = ?')
      .get(username) as UserRow | undefined;

    if (!user) {
      // same bcrypt cost as the failure path — no timing oracle
      await bcrypt.compare(password, TIMING_DECOY_HASH);
      res.status(401).json({ error: 'Invalid username or password' });
      return;
    }

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      res.status(401).json({ error: 'Invalid username or password' });
      return;
    }

    const token = jwt.sign(
      { id: user.id, username: user.username },
      JWT_SECRET,
      { expiresIn: JWT_EXPIRY }
    );

    res.json({
      token,
      user: {
        id: user.id,
        username: user.username,
        display_name: user.display_name,
      },
    });
  } catch (err) {
    console.error('[auth] Login error:', err);
    res.status(500).json({ error: 'Authentication failed' });
  }
});

export default router;
