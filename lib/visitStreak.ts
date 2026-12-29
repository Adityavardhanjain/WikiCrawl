const STORAGE_KEY = 'wikicrawl:visits';

export interface VisitStats {
  /** Consecutive days (including today) on which the app was opened. */
  streak: number;
  /** Distinct days the app has been opened. */
  totalDays: number;
  /** True only the first time today's visit is recorded. */
  isNewDay: boolean;
}

interface StoredVisits {
  days: string[];
}

/** Local calendar day, so "tomorrow" matches the user's own midnight. */
export function dayKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function previousDay(key: string): string {
  const [year, month, day] = key.split('-').map(Number);
  return dayKey(new Date(year, month - 1, day - 1));
}

export function computeStreak(days: string[], today: string): number {
  const set = new Set(days);
  if (!set.has(today)) return 0;
  let streak = 0;
  for (let cursor = today; set.has(cursor); cursor = previousDay(cursor)) streak += 1;
  return streak;
}

function parse(raw: string | null): string[] {
  try {
    const parsed = JSON.parse(raw ?? '{}') as Partial<StoredVisits>;
    return Array.isArray(parsed.days) ? parsed.days.filter((value): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) : [];
  } catch {
    return [];
  }
}

/** Records today's visit (once per day) and returns the stats. Never throws. */
export function recordVisit(
  storage: Pick<Storage, 'getItem' | 'setItem'> | null = getStorage(),
  now: Date = new Date(),
): VisitStats {
  const today = dayKey(now);
  if (!storage) return { streak: 1, totalDays: 1, isNewDay: false };
  let days: string[] = [];
  try {
    days = parse(storage.getItem(STORAGE_KEY));
  } catch {
    days = [];
  }
  const isNewDay = !days.includes(today);
  if (isNewDay) {
    // Keep a year of history at most: enough for any streak, bounded storage.
    days = [...days, today].sort().slice(-366);
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify({ days }));
    } catch {
      // ignore: streaks are a nicety
    }
  }
  return { streak: computeStreak(days, today), totalDays: days.length, isNewDay };
}

function getStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}
