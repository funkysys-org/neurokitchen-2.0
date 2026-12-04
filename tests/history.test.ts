import { describe, expect, it } from 'vitest';
import { historyWindow } from '../server/src/lib/history';

describe('historyWindow (live finding M3)', () => {
  it('returns everything under the cap', () => {
    const rows = Array.from({ length: 10 }, (_, i) => i);
    expect(historyWindow(rows, 50)).toHaveLength(10);
  });
  it('keeps the LAST N over the cap — old turns fall off', () => {
    const rows = Array.from({ length: 60 }, (_, i) => i);
    const windowed = historyWindow(rows, 50);
    expect(windowed).toHaveLength(50);
    expect(windowed[0]).toBe(10);
    expect(windowed[49]).toBe(59);
  });
});
