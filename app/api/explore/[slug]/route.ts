import { NextResponse } from 'next/server';
import { getExploreTopic } from '@/lib/exploreTopics';
import { loadExploreGraph } from '@/lib/exploreData';

export const runtime = 'nodejs';

/** Serves a pre-crawled topic graph so curated topics open instantly with no Wikipedia traffic. */
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const topic = getExploreTopic(slug);
  if (!topic) return NextResponse.json({ error: 'unknown_topic' }, { status: 404 });

  try {
    const graph = await loadExploreGraph(topic);
    if (!graph) return NextResponse.json({ error: 'no_saved_graph' }, { status: 404 });
    return NextResponse.json(graph, {
      headers: { 'Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=604800' },
    });
  } catch (error) {
    console.error('[WikiCrawl] Could not load saved topic graph', slug, error);
    return NextResponse.json({ error: 'saved_graph_unavailable' }, { status: 500 });
  }
}
