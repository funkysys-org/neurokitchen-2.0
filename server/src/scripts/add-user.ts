/**
 * First-run user bootstrap: `node dist/scripts/add-user.js <username>
 * <password> [display_name]`. The old README procedure called a
 * sqlite3 CLI the runtime image does not ship — a fresh deploy could
 * never be logged into. This runs on the app's own db + bcrypt.
 */
import bcrypt from 'bcryptjs';
import db from '../db';

export function addUser(
  username: string,
  password: string,
  displayName = ''
): { ok: boolean; error?: string } {
  if (!username || !/^[a-zA-Z0-9_-]{1,32}$/.test(username)) {
    return { ok: false, error: 'username: 1-32 chars, letters/digits/_/- only' };
  }
  if (!password || password.length < 8) {
    return { ok: false, error: 'password: at least 8 characters' };
  }
  const exists = db
    .prepare('SELECT id FROM users WHERE username = ?')
    .get(username);
  if (exists) {
    return { ok: false, error: `user '${username}' already exists` };
  }
  const hash = bcrypt.hashSync(password, 10);
  db.prepare(
    `INSERT INTO users (username, password_hash, display_name)
     VALUES (?, ?, ?)`
  ).run(username, hash, displayName);
  return { ok: true };
}

if (require.main === module) {
  const [, , username, password, displayName] = process.argv;
  const result = addUser(username || '', password || '', displayName || '');
  if (result.ok) {
    console.log(`[OK] user '${username}' created`);
    process.exit(0);
  }
  console.error(`[ERROR] ${result.error}`);
  process.exit(1);
}
