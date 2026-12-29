import { createHash } from 'node:crypto';

/**
 * Storage for short share links, backed by the project's existing Supabase
 * (free tier). Everything here is best-effort: any failure (not configured,
 * table missing, project paused, quota exhausted, timeout) surfaces as `null`
 * or a thrown SharedGraphStoreError so callers can fall back to long links.
 */

export const SHARE_ID_PATTERN = /^[A-Za-z0-9_-]{10}$/;
export const MAX_ENCODED_LENGTH = 100_000;
const REQUEST_TIMEOUT_MS = 3000;
const READ_REVALIDATE_SECONDS = 60 * 60 * 24;

export class SharedGraphStoreError extends Error {}

export interface StoredSharedGraph {
  encoded: string;
  seed: string;
  nodeCount: number;
}

function config(): { url: string; key: string } | null {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? { url: url.replace(/\/$/, ''), key } : null;
}

export function isShareStoreConfigured(): boolean {
  return config() !== null;
}

/** Content-addressed: identical graphs share one row and one link. */
export function shareIdFor(encoded: string): string {
  return createHash('sha256').update(encoded).digest('base64url').slice(0, 10);
}

export async function saveSharedGraph(encoded: string, seed: string, nodeCount: number): Promise<string> {
  const settings = config();
  if (!settings) throw new SharedGraphStoreError('Sharing storage is not configured.');
  if (encoded.length > MAX_ENCODED_LENGTH) throw new SharedGraphStoreError('Graph is too large to store.');

  const id = shareIdFor(encoded);
  let response: Response;
  try {
    response = await fetch(`${settings.url}/rest/v1/shared_graphs?on_conflict=id`, {
      method: 'POST',
      headers: {
        apikey: settings.key,
        Authorization: `Bearer ${settings.key}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal,resolution=ignore-duplicates',
      },
      body: JSON.stringify({ id, encoded, seed: seed.slice(0, 512), node_count: nodeCount }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      cache: 'no-store',
    });
  } catch (error) {
    throw new SharedGraphStoreError(error instanceof Error ? error.message : 'Storage request failed.');
  }
  if (!response.ok) throw new SharedGraphStoreError(`Storage responded with ${response.status}.`);
  return id;
}

/** Never throws; returns null when the link is unknown or storage is unavailable. */
export async function loadSharedGraph(id: string): Promise<StoredSharedGraph | null> {
  const settings = config();
  if (!settings || !SHARE_ID_PATTERN.test(id)) return null;
  try {
    const response = await fetch(
      `${settings.url}/rest/v1/shared_graphs?id=eq.${encodeURIComponent(id)}&select=encoded,seed,node_count&limit=1`,
      {
        headers: { apikey: settings.key, Authorization: `Bearer ${settings.key}` },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        // Links are immutable, so the CDN can keep them for a day and Supabase is barely touched.
        next: { revalidate: READ_REVALIDATE_SECONDS },
      },
    );
    if (!response.ok) return null;
    const rows: unknown = await response.json();
    const row = Array.isArray(rows) ? rows[0] as { encoded?: unknown; seed?: unknown; node_count?: unknown } | undefined : undefined;
    if (!row || typeof row.encoded !== 'string' || typeof row.seed !== 'string') return null;
    return { encoded: row.encoded, seed: row.seed, nodeCount: Number(row.node_count) || 0 };
  } catch {
    return null;
  }
}
