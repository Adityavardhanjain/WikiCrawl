import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { SHARE_ID_PATTERN, loadSharedGraph } from '@/lib/sharedGraphStore';
import { OpenSharedGraph } from './OpenSharedGraph';

type ShareRouteProps = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: ShareRouteProps): Promise<Metadata> {
  const { id } = await params;
  const stored = SHARE_ID_PATTERN.test(id) ? await loadSharedGraph(id) : null;
  if (!stored) return { title: 'Shared map not found | WikiCrawl', robots: { index: false, follow: false } };

  const title = `${stored.seed}: a Wikipedia map | WikiCrawl`;
  const description = `Explore ${stored.nodeCount} connected Wikipedia pages around ${stored.seed} in an interactive knowledge graph.`;
  return {
    title,
    description,
    // Shared maps are personal snapshots, not content we want search engines to index.
    robots: { index: false, follow: false },
    alternates: { canonical: `/g/${id}` },
    openGraph: { type: 'website', siteName: 'WikiCrawl', title, description, url: `/g/${id}` },
    twitter: { card: 'summary_large_image', title, description },
  };
}

export default async function SharedGraphPage({ params }: ShareRouteProps) {
  const { id } = await params;
  const stored = SHARE_ID_PATTERN.test(id) ? await loadSharedGraph(id) : null;
  if (!stored) notFound();

  return (
    <main className="content-not-found" aria-live="polite">
      <p className="content-kicker">Shared map</p>
      <h1>Opening {stored.seed}…</h1>
      <p>Loading {stored.nodeCount} Wikipedia pages into the interactive explorer.</p>
      <p>
        <Link href="/">Taking too long? Open WikiCrawl</Link>
      </p>
      <OpenSharedGraph encoded={stored.encoded} />
    </main>
  );
}
