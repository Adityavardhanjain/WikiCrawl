import type { WikiNode } from '@/types/graph';
import type { ExploreGraphData } from './exploreData';

export interface TopicInsights {
  pageCount: number;
  linkCount: number;
  hubs: { title: string; inDegree: number }[];
  clusters: { label: string; size: number; members: string[] }[];
  bridge: string | null;
}

/**
 * Plain-language facts derived from a saved crawl. They give every topic page
 * unique, true content (and give readers something to check the map against).
 */
export function computeTopicInsights(graph: ExploreGraphData): TopicInsights {
  const others = graph.nodes.filter((node) => node.id !== graph.seedId);
  const hubs = [...others]
    .sort((a, b) => b.inDegree - a.inDegree || a.title.localeCompare(b.title, 'en'))
    .filter((node) => node.inDegree > 0)
    .slice(0, 5)
    .map((node) => ({ title: node.title, inDegree: node.inDegree }));

  const byCommunity = new Map<number, WikiNode[]>();
  for (const node of others) byCommunity.set(node.communityId, [...(byCommunity.get(node.communityId) ?? []), node]);
  const clusters = [...byCommunity.values()]
    .filter((members) => members.length >= 2)
    .sort((a, b) => b.length - a.length)
    .slice(0, 3)
    .map((members) => {
      const top = [...members].sort((a, b) => b.pagerank - a.pagerank || a.title.localeCompare(b.title, 'en'));
      return { label: top.slice(0, 2).map((node) => node.title).join(' & '), size: members.length, members: top.slice(0, 4).map((node) => node.title) };
    });

  const bridgeNode = [...others].sort((a, b) => b.betweenness - a.betweenness)[0];
  return {
    pageCount: graph.nodes.length,
    linkCount: graph.edges.length,
    hubs,
    clusters,
    bridge: bridgeNode && bridgeNode.betweenness > 0 ? bridgeNode.title : null,
  };
}
