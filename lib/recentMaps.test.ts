import { describe, expect, it } from 'vitest';
import { readRecentMaps, rememberMap } from './recentMaps';

function memoryStorage(initial?: string) {
  let value = initial ?? null;
  return {
    getItem: () => value,
    setItem: (_key: string, next: string) => { value = next; },
    removeItem: () => { value = null; },
  };
}

describe('recent maps', () => {
  it('stores newest first, de-duplicates case-insensitively and caps the list', () => {
    const storage = memoryStorage();
    rememberMap('Jazz', storage, 1);
    rememberMap('Black hole', storage, 2);
    rememberMap('jazz', storage, 3);
    expect(readRecentMaps(storage).map((entry) => entry.title)).toEqual(['jazz', 'Black hole']);

    for (let index = 0; index < 10; index += 1) rememberMap(`Topic ${index}`, storage, 10 + index);
    expect(readRecentMaps(storage)).toHaveLength(6);
    expect(readRecentMaps(storage)[0].title).toBe('Topic 9');
  });

  it('normalises underscores and ignores empty titles', () => {
    const storage = memoryStorage();
    expect(rememberMap('  ', storage)).toEqual([]);
    expect(rememberMap('Alan_Turing', storage)[0].title).toBe('Alan Turing');
  });

  it('survives corrupt or hostile storage', () => {
    expect(readRecentMaps(memoryStorage('not json'))).toEqual([]);
    expect(readRecentMaps(memoryStorage('{"a":1}'))).toEqual([]);
    expect(readRecentMaps(memoryStorage('[{"title":5},{"title":"Ok","openedAt":1}]')).map((entry) => entry.title)).toEqual(['Ok']);
    const throwing = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('full'); } };
    expect(readRecentMaps(throwing)).toEqual([]);
    expect(() => rememberMap('Jazz', throwing)).not.toThrow();
    expect(readRecentMaps(null)).toEqual([]);
  });
});
