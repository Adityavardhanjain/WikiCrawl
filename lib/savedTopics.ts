import type { Community, CrawlResult } from '@/types/graph';
import type { ExploreGraphData } from './exploreData';
import { exploreTopics, getExploreTopic, type ExploreTopic } from './exploreTopics';

const DAY_MS = 24 * 60 * 60 * 1000;

function normalize(title: string): string {
  return title.replace(/_/g, ' ').trim().toLowerCase();
}

/** Finds a curated topic by its page title, display title or slug. */
export function findSavedTopic(title: string): ExploreTopic | undefined {
  const needle = normalize(title);
  if (!needle) return undefined;
  return exploreTopics.find((topic) => (
    topic.slug === needle.replace(/\s+/g, '-')
    || normalize(topic.wikipediaTitle) === needle
    || normalize(topic.title) === needle
  ));
}

/** Everyone gets the same topic on the same UTC day. */
export function pickDailyTopic(now: Date = new Date()): ExploreTopic {
  const dayNumber = Math.floor(now.getTime() / DAY_MS);
  return exploreTopics[dayNumber % exploreTopics.length];
}

export function pickRandomTopic(excludeSlug?: string | null, random: () => number = Math.random): ExploreTopic {
  const pool = exploreTopics.filter((topic) => topic.slug !== excludeSlug);
  const candidates = pool.length > 0 ? pool : exploreTopics;
  return candidates[Math.floor(random() * candidates.length) % candidates.length];
}

/**
 * Turns a pre-crawled explore snapshot into the shape the live explorer
 * consumes. Snapshots do not store community summaries, so they are derived
 * from each node's community id and PageRank.
 */
export function savedGraphToCrawlResult(graph: ExploreGraphData, crawledAt: string = new Date().toISOString()): CrawlResult {
  const byCommunity = new Map<number, typeof graph.nodes>();
  for (const node of graph.nodes) {
    const members = byCommunity.get(node.communityId) ?? [];
    members.push(node);
    byCommunity.set(node.communityId, members);
  }

  const communities: Community[] = [...byCommunity.entries()].map(([id, members]) => {
    const topPages = [...members].sort((a, b) => b.pagerank - a.pagerank).slice(0, 3).map((node) => node.id);
    return { id, label: topPages.slice(0, 2).join(' & '), size: members.length, topPages };
  }).sort((a, b) => b.size - a.size);

  return {
    id: `saved:${graph.seedId}`,
    seedId: graph.seedId,
    nodes: graph.nodes,
    edges: graph.edges,
    communities,
    crawledAt,
    positions: {},
  };
}

/** Depth/page-limit settings that describe a saved snapshot to the crawl controls. */
export function describeSavedGraph(graph: ExploreGraphData): { depth: number; maxNodes: number } {
  const deepest = Math.max(1, ...graph.nodes.map((node) => (Number.isFinite(node.depth) ? node.depth : 1)));
  const maxNodes = Math.min(500, Math.max(50, Math.ceil(graph.nodes.length / 50) * 50));
  return { depth: Math.min(3, deepest), maxNodes };
}

export { getExploreTopic };
