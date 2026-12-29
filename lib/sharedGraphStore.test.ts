import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SHARE_ID_PATTERN, SharedGraphStoreError, loadSharedGraph, saveSharedGraph, shareIdFor } from './sharedGraphStore';

const ENV_KEYS = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'] as const;

describe('shared graph store', () => {
  const saved: Record<string, string | undefined> = {};

  beforeEach(() => {
    for (const key of ENV_KEYS) saved[key] = process.env[key];
  });

  afterEach(() => {
    for (const key of ENV_KEYS) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
    vi.unstubAllGlobals();
  });

  function configure() {
    process.env.SUPABASE_URL = 'https://example.supabase.co/';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';
  }

  it('derives short, URL-safe, deterministic ids', () => {
    const id = shareIdFor('abc');
    expect(id).toMatch(SHARE_ID_PATTERN);
    expect(shareIdFor('abc')).toBe(id);
    expect(shareIdFor('abd')).not.toBe(id);
  });

  it('refuses to save when sharing is not configured', async () => {
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    await expect(saveSharedGraph('x', 'Seed', 1)).rejects.toBeInstanceOf(SharedGraphStoreError);
    await expect(loadSharedGraph('abcdefghij')).resolves.toBeNull();
  });

  it('turns network errors and non-OK responses into SharedGraphStoreError', async () => {
    configure();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new Error('offline')));
    await expect(saveSharedGraph('x', 'Seed', 1)).rejects.toBeInstanceOf(SharedGraphStoreError);

    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response('quota', { status: 507 })));
    await expect(saveSharedGraph('x', 'Seed', 1)).rejects.toBeInstanceOf(SharedGraphStoreError);
  });

  it('rejects oversized payloads before touching the network', async () => {
    configure();
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(saveSharedGraph('x'.repeat(100_001), 'Seed', 1)).rejects.toBeInstanceOf(SharedGraphStoreError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('upserts idempotently with the content hash as id', async () => {
    configure();
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    const id = await saveSharedGraph('payload', 'Seed', 3);
    expect(id).toBe(shareIdFor('payload'));
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://example.supabase.co/rest/v1/shared_graphs?on_conflict=id');
    expect((init.headers as Record<string, string>).Prefer).toContain('ignore-duplicates');
    expect(JSON.parse(init.body as string)).toMatchObject({ id, encoded: 'payload', seed: 'Seed', node_count: 3 });
  });

  it('loads rows, and returns null for unknown ids, bad ids and failures', async () => {
    configure();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response(JSON.stringify([{ encoded: 'abc', seed: 'Jazz', node_count: 42 }]))));
    await expect(loadSharedGraph('abcdefghij')).resolves.toEqual({ encoded: 'abc', seed: 'Jazz', nodeCount: 42 });

    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response('[]')));
    await expect(loadSharedGraph('abcdefghij')).resolves.toBeNull();

    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(loadSharedGraph('../etc/passwd')).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();

    vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new Error('paused')));
    await expect(loadSharedGraph('abcdefghij')).resolves.toBeNull();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response('nope', { status: 500 })));
    await expect(loadSharedGraph('abcdefghij')).resolves.toBeNull();
  });
});
