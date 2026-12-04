// Pure helper — the conversation replay window. Sending the ENTIRE
// session history to the AI bridge grows without bound (cost, latency,
// prompt-size DoS). Keep the last N messages, always.
export function historyWindow<T>(rows: T[], max = 50): T[] {
  if (rows.length <= max) return rows;
  return rows.slice(-max);
}
