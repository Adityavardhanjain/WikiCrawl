import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { encodeSharedGraph } from '@/lib/shareGraph';
import { shareIdFor } from '@/lib/sharedGraphStore';
import { POST } from './route';

let counter = 0;
function request(body: unknown) {
  counter += 1;
  return new Request('http://localhost/api/share', {
    method: 'POST',
    headers: { 'x-real-ip': `10.0.0.${counter}`, 'content-type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

async function validEncoded() {
  const node = (id: string, depth: number) => ({ id, title: id, url: '', depth, inDegree: 0, outDegree: 0, pagerank: 0.1, betweenness: 0, communityId: 0 });
  return encodeSharedGraph({
    graph: {
      id: 'x',
      seedId: 'Seed',
      nodes: [node('Seed', 0), node('Other', 1)],
      edges: [{ source: 'Seed', target: 'Other' }],
      communities: [],
      crawledAt: new Date().toISOString(),
      positions: { Seed: { x: 0, y: 0 }, Other: { x: 1, y: 1 } },
    },
    depth: 2,
    maxNodes: 150,
    colorMode: 'community',
  });
}

describe('POST /api/share', () => {
  const env = { url: process.env.SUPABASE_URL, key: process.env.SUPABASE_SERVICE_ROLE_KEY };

  beforeEach(() => {
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';
  });

  afterEach(() => {
    if (env.url === undefined) delete process.env.SUPABASE_URL; else process.env.SUPABASE_URL = env.url;
    if (env.key === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY; else process.env.SUPABASE_SERVICE_ROLE_KEY = env.key;
    vi.unstubAllGlobals();
  });

  it('answers 503 (not an error page) when sharing is not configured', async () => {
    delete process.env.SUPABASE_URL;
    const response = await POST(request({ encoded: 'x' }));
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'sharing_unavailable' });
  });

  it('rejects malformed, oversized and invalid graph payloads', async () => {
    expect((await POST(request('not json'))).status).toBe(400);
    expect((await POST(request({}))).status).toBe(400);
    expect((await POST(request({ encoded: 'x'.repeat(100_001) }))).status).toBe(400);
    expect((await POST(request({ encoded: 'AAAA' }))).status).toBe(400);
  });

  it('stores a valid graph and returns its content-addressed id', async () => {
    const encoded = await validEncoded();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 201 })));
    const response = await POST(request({ encoded }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ id: shareIdFor(encoded) });
  });

  it('degrades to 503 when Supabase is down or over quota', async () => {
    const encoded = await validEncoded();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('over quota', { status: 402 })));
    expect((await POST(request({ encoded }))).status).toBe(503);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('paused')));
    expect((await POST(request({ encoded }))).status).toBe(503);
  });

  it('rate limits one client without affecting others', async () => {
    const encoded = await validEncoded();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 201 })));
    const makeFromSameIp = () => new Request('http://localhost/api/share', {
      method: 'POST',
      headers: { 'x-real-ip': '192.0.2.1', 'content-type': 'application/json' },
      body: JSON.stringify({ encoded }),
    });
    for (let index = 0; index < 15; index += 1) expect((await POST(makeFromSameIp())).status).toBe(200);
    const blocked = await POST(makeFromSameIp());
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get('Retry-After')).toBeTruthy();
    expect((await POST(request({ encoded }))).status).toBe(200);
  });
});
