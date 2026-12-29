/**
 * Asks the server for a short /g/<id> link. Returns null on ANY problem
 * (not configured, offline, rate limited, quota, timeout) so the caller can
 * fall back to the always-working long #graph= link.
 */
export async function createShortLink(encoded: string, origin: string, fetchImpl: typeof fetch = fetch): Promise<string | null> {
  try {
    const response = await fetchImpl('/api/share', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ encoded }),
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) return null;
    const body = await response.json() as { id?: unknown };
    return typeof body.id === 'string' && /^[A-Za-z0-9_-]{10}$/.test(body.id) ? `${origin}/g/${body.id}` : null;
  } catch {
    return null;
  }
}
