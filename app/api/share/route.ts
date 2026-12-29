import { NextResponse } from 'next/server';
import { decodeSharedGraph } from '@/lib/shareGraph';
import { createSlidingWindowRateLimiter } from '@/lib/rateLimit';
import { MAX_ENCODED_LENGTH, SharedGraphStoreError, isShareStoreConfigured, saveSharedGraph } from '@/lib/sharedGraphStore';

export const runtime = 'nodejs';

const consumeShareRateLimit = createSlidingWindowRateLimiter({ limit: 15, windowMs: 60 * 60 * 1000 });

/** Always answers with a small JSON body; "unavailable" tells the client to use a long link instead. */
function unavailable(status = 503) {
  return NextResponse.json({ error: 'sharing_unavailable' }, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request) {
  if (!isShareStoreConfigured()) return unavailable();

  const clientAddress = request.headers.get('x-real-ip')?.trim()
    || request.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim()
    || 'unknown';
  const limit = consumeShareRateLimit(clientAddress);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'rate_limited' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds), 'Cache-Control': 'no-store' } },
    );
  }

  let encoded: unknown;
  try {
    ({ encoded } = await request.json() as { encoded?: unknown });
  } catch {
    return NextResponse.json({ error: 'invalid_request' }, { status: 400 });
  }
  if (typeof encoded !== 'string' || encoded.length === 0 || encoded.length > MAX_ENCODED_LENGTH) {
    return NextResponse.json({ error: 'invalid_request' }, { status: 400 });
  }

  let snapshot;
  try {
    snapshot = await decodeSharedGraph(encoded);
  } catch {
    return NextResponse.json({ error: 'invalid_graph' }, { status: 400 });
  }

  try {
    const id = await saveSharedGraph(encoded, snapshot.graph.seedId, snapshot.graph.nodes.length);
    return NextResponse.json({ id }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (!(error instanceof SharedGraphStoreError)) console.error('[WikiCrawl] Unexpected share failure', error);
    return unavailable();
  }
}
