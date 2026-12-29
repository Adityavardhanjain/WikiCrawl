import { describe, expect, it } from 'vitest';
import { computeStreak, dayKey, recordVisit } from './visitStreak';

function memoryStorage(initial?: string) {
  let value = initial ?? null;
  return { getItem: () => value, setItem: (_k: string, next: string) => { value = next; } };
}

describe('visit streak', () => {
  it('counts consecutive days ending today, across month and year boundaries', () => {
    expect(computeStreak(['2026-12-30', '2026-12-31', '2027-01-01'], '2027-01-01')).toBe(3);
    expect(computeStreak(['2026-12-28', '2026-12-30'], '2026-12-30')).toBe(1);
    expect(computeStreak(['2026-12-29'], '2026-12-30')).toBe(0);
    expect(computeStreak([], '2026-12-30')).toBe(0);
  });

  it('records one visit per day and builds a streak', () => {
    const storage = memoryStorage();
    expect(recordVisit(storage, new Date(2026, 11, 28, 9))).toMatchObject({ streak: 1, totalDays: 1, isNewDay: true });
    expect(recordVisit(storage, new Date(2026, 11, 28, 22))).toMatchObject({ streak: 1, totalDays: 1, isNewDay: false });
    expect(recordVisit(storage, new Date(2026, 11, 29, 8))).toMatchObject({ streak: 2, totalDays: 2, isNewDay: true });
    expect(recordVisit(storage, new Date(2026, 11, 31, 8))).toMatchObject({ streak: 1, totalDays: 3, isNewDay: true });
  });

  it('survives corrupt or unavailable storage', () => {
    expect(recordVisit(memoryStorage('garbage'), new Date(2026, 0, 5)).streak).toBe(1);
    expect(recordVisit(memoryStorage('{"days":[1,"x","2026-01-04"]}'), new Date(2026, 0, 5))).toMatchObject({ streak: 2, totalDays: 2 });
    expect(recordVisit(null).streak).toBe(1);
    const throwing = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('full'); } };
    expect(() => recordVisit(throwing)).not.toThrow();
    expect(dayKey(new Date(2026, 0, 5))).toBe('2026-01-05');
  });
});
