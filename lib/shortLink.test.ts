import { describe, expect, it, vi } from 'vitest';
import { createShortLink } from './shortLink';

const response = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }));

describe('createShortLink', () => {
  it('returns an origin-based /g/ link for a valid id', async () => {
    const fetchImpl = vi.fn(() => response({ id: 'AbCdEfGh12' })) as unknown as typeof fetch;
    await expect(createShortLink('enc', 'https://wiki.example', fetchImpl)).resolves.toBe('https://wiki.example/g/AbCdEfGh12');
  });

  it('returns null on unavailable service, bad ids, bad JSON or network failure', async () => {
    await expect(createShortLink('enc', 'https://x', vi.fn(() => response({ error: 'sharing_unavailable' }, 503)) as unknown as typeof fetch)).resolves.toBeNull();
    await expect(createShortLink('enc', 'https://x', vi.fn(() => response({ id: '../../x' })) as unknown as typeof fetch)).resolves.toBeNull();
    await expect(createShortLink('enc', 'https://x', vi.fn(() => Promise.resolve(new Response('<html>'))) as unknown as typeof fetch)).resolves.toBeNull();
    await expect(createShortLink('enc', 'https://x', vi.fn(() => Promise.reject(new TypeError('offline'))) as unknown as typeof fetch)).resolves.toBeNull();
  });
});
