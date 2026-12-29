const STORAGE_KEY = 'wikicrawl:recent-maps';
const MAX_RECENT = 6;

export interface RecentMap {
  title: string;
  openedAt: number;
}

function isRecentMap(value: unknown): value is RecentMap {
  return Boolean(value)
    && typeof (value as RecentMap).title === 'string'
    && (value as RecentMap).title.trim().length > 0
    && typeof (value as RecentMap).openedAt === 'number';
}

export function readRecentMaps(storage: Pick<Storage, 'getItem'> | null = getStorage()): RecentMap[] {
  if (!storage) return [];
  try {
    const parsed: unknown = JSON.parse(storage.getItem(STORAGE_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter(isRecentMap).slice(0, MAX_RECENT) : [];
  } catch {
    return [];
  }
}

export function rememberMap(
  title: string,
  storage: Pick<Storage, 'getItem' | 'setItem'> | null = getStorage(),
  now: number = Date.now(),
): RecentMap[] {
  const clean = title.replace(/_/g, ' ').trim();
  if (!storage || !clean) return [];
  const next = [
    { title: clean, openedAt: now },
    ...readRecentMaps(storage).filter((entry) => entry.title.toLowerCase() !== clean.toLowerCase()),
  ].slice(0, MAX_RECENT);
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Private mode or full storage: recents are a convenience, never an error.
  }
  return next;
}

export function clearRecentMaps(storage: Pick<Storage, 'removeItem'> | null = getStorage()): void {
  try {
    storage?.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

function getStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}
