'use client';

import { useState, useCallback, useEffect, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import type { Community, CrawlResult, WikiEdge, WikiNode, PathResult } from '@/types/graph';
import { DEFAULT_DEPTH, DEFAULT_MAX_NODES, createCrawlRequest, getCrawlPayload, parseCrawlParams, buildExpandRequestBody, type CrawlRequest } from '@/lib/crawlRequest';
import { mergeGraphData } from '@/lib/graphSync';
import { decodeSharedGraph } from '@/lib/shareGraph';
import { SeedSearch } from './components/SeedSearch';
import { CrawlControls } from './components/CrawlControls';
import { MemoizedSidebar } from './components/Sidebar';
import { MemoizedNodeDetailPanel } from './components/NodeDetailPanel';
import { usePathfinder } from './components/usePathfinder';
import { exploreTopics, type ExploreTopic } from '@/lib/exploreTopics';
import type { ExploreGraphData } from '@/lib/exploreData';
import {
  describeSavedGraph,
  findSavedTopic,
  getExploreTopic,
  pickDailyTopic,
  pickRandomTopic,
  savedGraphToCrawlResult,
} from '@/lib/savedTopics';
import { readRecentMaps, rememberMap, type RecentMap } from '@/lib/recentMaps';
import { trackEvent } from '@/lib/track';
import { recordVisit } from '@/lib/visitStreak';
import { HeroGraph } from './components/HeroGraph';

// Dynamically import GraphCanvas to avoid SSR issues with WebGL/Sigma
const GraphCanvas = dynamic(
  () => import('./components/GraphCanvas').then(mod => mod.GraphCanvas),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full items-center justify-center bg-ink">
        <span className="spinner text-teal" aria-hidden="true" />
      </div>
    ),
  },
);

type ColorMode = 'community' | 'depth';

const exampleTopics = ['Alan Turing', 'Climate change', 'Jazz', 'Quantum mechanics'];

class CrawlNotFoundError extends Error {
  constructor(public readonly title: string, public readonly suggestions: string[]) {
    super('not_found');
  }
}

function validateGraphData(data: Partial<CrawlResult> | null | undefined): string[] {
  if (!data) {
    return ['No graph data is available.'];
  }

  const issues: string[] = [];
  if (!Array.isArray(data.nodes)) {
    issues.push('Node list is missing.');
    return issues;
  }

  if (!Array.isArray(data.edges)) {
    issues.push('Edge list is missing.');
  }

  if (data.nodes.length === 0) {
    issues.push('Graph is empty.');
  }

  const nodeIds = new Set<string>();
  let hasDuplicateNodeIds = false;
  for (const node of data.nodes) {
    if (node?.id && nodeIds.has(node.id)) hasDuplicateNodeIds = true;
    if (node?.id) nodeIds.add(node.id);
  }
  if (hasDuplicateNodeIds) issues.push('Graph contains duplicate node IDs.');

  const validNodeIds = nodeIds;
  for (const edge of data.edges ?? []) {
    if (!validNodeIds.has(edge.source) || !validNodeIds.has(edge.target)) {
      if (issues.length < 10) issues.push(`Edge references missing nodes: ${edge.source} -> ${edge.target}`);
    }
  }

  for (const node of data.nodes) {
    if (!node || typeof node.id !== 'string' || !node.id.trim()) {
      if (issues.length < 10) issues.push('A node has an invalid id.');
      continue;
    }

    if (!Number.isFinite(node.depth)) {
      if (issues.length < 10) issues.push(`Node ${node.id} has an invalid depth.`);
    }

    if (!Number.isFinite(node.pagerank)) {
      if (issues.length < 10) issues.push(`Node ${node.id} has an invalid PageRank.`);
    }

    if (!Number.isFinite(node.betweenness)) {
      if (issues.length < 10) issues.push(`Node ${node.id} has an invalid betweenness value.`);
    }

    if (data.positions?.[node.id] && (!Number.isFinite(data.positions[node.id].x) || !Number.isFinite(data.positions[node.id].y))) {
      if (issues.length < 10) issues.push(`Node ${node.id} has invalid saved coordinates.`);
    }
  }

  const invalidPositions = Object.entries(data.positions ?? {}).filter(([, pos]) => (
    !pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.y)
  ));

  if (invalidPositions.length > 0) {
    if (issues.length < 10) issues.push('One or more saved node positions are invalid.');
  }

  return issues;
}

function createSeedPreview(title: string): CrawlResult {
  const normalizedTitle = title.trim().replace(/_/g, ' ');
  const seed: WikiNode = {
    id: normalizedTitle,
    title: normalizedTitle,
    url: `https://en.wikipedia.org/wiki/${encodeURIComponent(normalizedTitle.replace(/ /g, '_'))}`,
    depth: 0,
    inDegree: 0,
    outDegree: 0,
    pagerank: 1,
    betweenness: 0,
    communityId: 0,
  };

  return {
    id: 'streaming',
    seedId: normalizedTitle,
    nodes: [seed],
    edges: [],
    communities: [],
    crawledAt: new Date().toISOString(),
    positions: {},
  };
}

async function readCrawlResponse(
  response: Response,
  handlers?: {
    onNodes?: (nodes: WikiNode[]) => void;
    onEdges?: (edges: WikiEdge[]) => void;
    onStage?: (stage: 'crawling' | 'analyzing') => void;
    onAnalysis?: (metrics: Record<string, Partial<WikiNode>>, communities: Community[]) => void;
    onWarning?: (failedTitles: string[]) => void;
  }
): Promise<CrawlResult> {
  if (!response.ok) {
    const errorData = await response.json();
    if (response.status === 404 && errorData.error === 'not_found') {
      throw new CrawlNotFoundError(errorData.title, errorData.suggestions ?? []);
    }
    throw new Error(errorData.error || 'Failed to crawl');
  }

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('text/event-stream')) {
    return response.json() as Promise<CrawlResult>;
  }

  const reader = response.body?.getReader();
  if (!reader) throw new Error('Missing response stream');

  const decoder = new TextDecoder();
  let buffer = '';
  let finalResult: CrawlResult | null = null;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const chunks = buffer.split('\n\n');
    buffer = chunks.pop() ?? '';

    for (const chunk of chunks) {
      const eventLine = chunk.split('\n').find((line) => line.startsWith('event:'));
      const dataLine = chunk.split('\n').find((line) => line.startsWith('data:'));
      if (!dataLine) continue;

      const payload = JSON.parse(dataLine.slice(5).trim());
      const event = eventLine?.slice(6).trim();
      if (event === 'nodes') handlers?.onNodes?.(payload.nodes ?? []);
      if (event === 'edges') handlers?.onEdges?.(payload.edges ?? []);
      if (event === 'stage' && (payload.stage === 'crawling' || payload.stage === 'analyzing')) {
        handlers?.onStage?.(payload.stage);
      }
      if (event === 'analysis') handlers?.onAnalysis?.(payload.metrics ?? {}, payload.communities ?? []);
      if (event === 'warning') handlers?.onWarning?.(payload.failedTitles ?? []);
      if (payload?.result) {
        finalResult = payload.result as CrawlResult;
      }
      if (payload?.error) throw new Error(payload.error);
    }
  }

  if (!finalResult) throw new Error('Crawl stream ended without a final result');
  return finalResult;
}

export default function Home() {
  const queryClient = useQueryClient();
  
  // State
  const [depth, setDepth] = useState(2);
  const [maxNodes, setMaxNodes] = useState(150);
  const [submittedRequest, setSubmittedRequest] = useState<CrawlRequest | null>(null);
  const [colorMode, setColorMode] = useState<ColorMode>('community');
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarVisible, setSidebarVisible] = useState(true);
  const [reduceEffects, setReduceEffects] = useState(false);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [focusedNode, setFocusedNode] = useState<string | null>(null);
  const [focusedCommunityId, setFocusedCommunityId] = useState<number | null>(null);
  const [pathSelection, setPathSelection] = useState<{ from: string; to: string; result: PathResult | null } | null>(null);
  const [liveData, setLiveData] = useState<CrawlResult | null>(null);
  const [seedPreview, setSeedPreview] = useState(false);
  const [crawlStage, setCrawlStage] = useState<'crawling' | 'analyzing'>('crawling');
  const previousDataRef = useRef<CrawlResult | null>(null);
  const [graphError, setGraphError] = useState<string | null>(null);
  const [sharedGraphLoading, setSharedGraphLoading] = useState(false);
  const [sharedGraphError, setSharedGraphError] = useState<string | null>(null);
  const [crawlWarning, setCrawlWarning] = useState<number | null>(null);
  const [snapshotTitle, setSnapshotTitle] = useState<string | null>(null);
  const [savedLoading, setSavedLoading] = useState(false);
  const [recentMaps, setRecentMaps] = useState<RecentMap[]>([]);
  const [currentTopicSlug, setCurrentTopicSlug] = useState<string | null>(null);
  const [dailyTopic, setDailyTopic] = useState<ExploreTopic | null>(null);
  const [streak, setStreak] = useState(0);
  const openSavedTopicRef = useRef<(slug: string, source: 'landing' | 'random' | 'daily' | 'link') => Promise<void>>(async () => undefined);
  const [notFound, setNotFound] = useState<{ title: string; suggestions: string[] } | null>(null);
  const [expandedNodeIds, setExpandedNodeIds] = useState<Set<string>>(new Set());
  const [expandingNodeId, setExpandingNodeId] = useState<string | null>(null);
  const [expandNotice, setExpandNotice] = useState<string | null>(null);
  const liveUpdateRef = useRef<{ nonce: number; update: (current: CrawlResult) => CrawlResult } | null>(null);
  const liveUpdateFrameRef = useRef<number | null>(null);
  const submittedRequestRef = useRef<CrawlRequest | null>(null);
  const requestNonceRef = useRef(0);

  useEffect(() => {
    const lowPower = typeof navigator !== 'undefined' && (navigator.hardwareConcurrency ?? 8) <= 4;
    const reducedMotion = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setReduceEffects(lowPower || reducedMotion);
  }, []);

  const mergeLiveData = useCallback((request: CrawlRequest, update: (current: CrawlResult) => CrawlResult) => {
    const pending = liveUpdateRef.current;
    if (!pending || request.nonce > pending.nonce) {
      liveUpdateRef.current = { nonce: request.nonce, update };
    } else if (pending.nonce === request.nonce) {
      liveUpdateRef.current = { nonce: request.nonce, update: (current) => update(pending.update(current)) };
    }
    // Updates from an older crawl request are never composed or queued.

    if (liveUpdateFrameRef.current !== null) return;

    liveUpdateFrameRef.current = window.requestAnimationFrame(() => {
      const pending = liveUpdateRef.current;
      liveUpdateRef.current = null;
      liveUpdateFrameRef.current = null;
      const activeRequest = submittedRequestRef.current;
      if (!pending || !activeRequest || activeRequest.nonce !== pending.nonce) return;

      setLiveData((current) => pending.update(current ?? {
        id: 'streaming',
        seedId: activeRequest.seed,
        nodes: [],
        edges: [],
        communities: [],
        crawledAt: new Date().toISOString(),
        positions: {},
      }));
    });
  }, []);

  useEffect(() => () => {
    if (liveUpdateFrameRef.current !== null) {
      window.cancelAnimationFrame(liveUpdateFrameRef.current);
    }
  }, []);

  // Query for crawl data
  const { data, isLoading, error, refetch } = useQuery<CrawlResult>({
    queryKey: submittedRequest
      ? ['crawl', submittedRequest.seed, submittedRequest.depth, submittedRequest.maxNodes, submittedRequest.nonce]
      : ['crawl', 'idle'],
    queryFn: async ({ signal }) => {
      if (!submittedRequest) throw new Error('No crawl request submitted');
      const request = submittedRequest;
      const isCurrentRequest = () => submittedRequestRef.current?.nonce === request.nonce;

      try {
        const response = await fetch('/api/crawl', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(getCrawlPayload(request)),
          signal,
        });
        const result = await readCrawlResponse(response, {
            onStage: (stage) => {
              if (isCurrentRequest()) setCrawlStage(stage);
            },
            onNodes: (nodes) => {
              if (nodes.length > 0 && isCurrentRequest()) setSeedPreview(false);
              mergeLiveData(request, (current) => ({
                ...current,
                nodes: (() => {
                  const merged = new Map(current.nodes.map((node) => [node.id, node]));
                  for (const node of nodes) if (node?.id) merged.set(node.id, node);
                  return [...merged.values()];
                })(),
              }));
            },
            onEdges: (edges) => mergeLiveData(request, (current) => ({
              ...current,
              edges: (() => {
                const merged = new Map(current.edges.map((edge) => [`${edge.source}|${edge.target}`, edge]));
                for (const edge of edges) if (edge?.source && edge?.target) merged.set(`${edge.source}|${edge.target}`, edge);
                return [...merged.values()];
              })(),
            })),
            onAnalysis: (metrics, communities) => mergeLiveData(request, (current) => ({
              ...current,
              nodes: current.nodes.map((node) => ({ ...node, ...(metrics[node.id] ?? {}) })),
              communities,
            })),
            onWarning: (failedTitles) => {
              if (!isCurrentRequest()) return;
              setCrawlWarning(failedTitles.length);
            },
        });
        const issues = validateGraphData(result);
        if (issues.length > 0) throw new Error(issues[0]);
        return result;
      } catch (error) {
        if (error instanceof Error && error.name === 'AbortError') {
          throw error;
        }
        if (error instanceof CrawlNotFoundError) {
          if (isCurrentRequest()) {
            setNotFound({
              title: error.title,
              suggestions: error.suggestions,
            });
            setGraphError(null);
          }

          throw error;
        }

        const message = error instanceof Error
          ? error.message
          : 'Unable to explore this topic right now.';

        if (isCurrentRequest()) {
          setGraphError(message);
        }

        throw error;
      }
    },
    enabled: submittedRequest !== null,
    retry: false,
    staleTime: 1000 * 60 * 30, // 30 minutes
  });

  const displayData = data ?? liveData ?? previousDataRef.current;
  const creationStage = crawlStage === 'analyzing'
    ? 'Ranking pages and finding communities'
    : !displayData
    ? 'Opening a new trail'
    : liveData && liveData.nodes.length < 2
      ? 'Finding the first links'
      : liveData && liveData.communities.length === 0
        ? 'Mapping connections'
        : 'Arranging the neighborhoods';
  const streamingPageCount = liveData?.nodes.length ?? 0;
  const streamingPageLabel = `${streamingPageCount} ${streamingPageCount === 1 ? 'page' : 'pages'} in map`;
  const crawlStatus = error
    ? `Crawl error: ${error instanceof Error ? error.message : 'unable to load pages'}`
    : isLoading
      ? `Crawl in progress: ${Math.max(0, (displayData?.nodes.length ?? 0) - (seedPreview ? 1 : 0))} pages found`
      : data
        ? `Crawl complete: ${data.nodes.length} pages found`
        : '';
  const pathfinder = usePathfinder(displayData);
  const selectedNode = displayData?.nodes.find((node) => node.id === selectedNodeId) ?? null;

  useEffect(() => {
    if (data) setLiveData(null);
  }, [data]);

  useEffect(() => {
    if (!pathSelection || !displayData) return;
    const nodeIds = new Set(displayData.nodes.map((node) => node.id));
    if (!nodeIds.has(pathSelection.from) || !nodeIds.has(pathSelection.to)) setPathSelection(null);
  }, [displayData, pathSelection]);

  useEffect(() => {
  const handlePopState = () => {
    setSelectedNodeId(null);
    setFocusedNode(null);
    setFocusedCommunityId(null);
    setPathSelection(null);
  };

  window.addEventListener('popstate', handlePopState);

  return () => {
    window.removeEventListener('popstate', handlePopState);
  };
}, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPathSelection(null);
        setFocusedCommunityId(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  useEffect(() => {
    if (!displayData) return;

    if (selectedNodeId && !displayData.nodes.some((node) => node.id === selectedNodeId)) {
      setSelectedNodeId(null);
    }
  }, [displayData, selectedNodeId]);

  // Expand mutation
  const expandMutation = useMutation({
    mutationFn: async (nodeId: string) => {
      if (!displayData) throw new Error('No graph data available to expand.');
      if (!submittedRequest) throw new Error('No active crawl request.');
      const nonce = submittedRequest.nonce;
      const currentData = displayData;
      const currentDepth = depth;
      const currentMaxNodes = maxNodes;
      const response = await fetch('/api/crawl', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildExpandRequestBody(nodeId, currentData, currentDepth, currentMaxNodes)),
      });

      const result = await readCrawlResponse(response);
      if (!Array.isArray(result.nodes) || !Array.isArray(result.edges)) {
        throw new Error('Received an invalid response while expanding this page.');
      }
      return { nodeId, result, nonce };
    },
    onSuccess: ({ nodeId, result, nonce }) => {
      if (submittedRequest?.nonce !== nonce) {
        // Ignore expand responses from old graphs
        return;
      }

      if (!result.partial) {
        setExpandedNodeIds((current) => {
          const next = new Set(current);
          next.add(nodeId);
          return next;
        });
      }

      setExpandNotice(
        result.nodes.length === 0
          ? `No new pages found from "${nodeId}".`
          : null
      );
      if (displayData && submittedRequest) {
        const queryKey = ['crawl', submittedRequest.seed, submittedRequest.depth, submittedRequest.maxNodes, submittedRequest.nonce];
        const currentData = queryClient.getQueryData<CrawlResult>(queryKey) ?? displayData;
        queryClient.setQueryData(queryKey, mergeGraphData(currentData, result));
      }
    },
    onError: (error) => {
      if (error instanceof Error && error.name === 'AbortError') {
        // Don't show error for aborted expand requests
        return;
      }
      setGraphError(error instanceof Error ? error.message : 'Could not explore this page.');
    },
    onSettled: () => {
      setExpandingNodeId(null);
    },
  });

  const resetViewState = useCallback(() => {
    liveUpdateRef.current = null;
    if (liveUpdateFrameRef.current !== null) {
      window.cancelAnimationFrame(liveUpdateFrameRef.current);
      liveUpdateFrameRef.current = null;
    }
    setGraphError(null);
    setCrawlWarning(null);
    setNotFound(null);
    setSharedGraphError(null);
    setSharedGraphLoading(false);
    setSelectedNodeId(null);
    setFocusedNode(null);
    setFocusedCommunityId(null);
    setPathSelection(null);
    setExpandedNodeIds(new Set());
    setExpandingNodeId(null);
    setExpandNotice(null);
  }, []);

  // Handle search
  const handleSearch = useCallback((title: string) => {
    previousDataRef.current = data ?? liveData;
    const request = createCrawlRequest(title, depth, maxNodes, ++requestNonceRef.current);
    const url = new URL(window.location.href);
    url.hash = '';
    url.searchParams.delete('topic');
    url.searchParams.set('seed', title);
    url.searchParams.set('depth', request.depth.toString());
    url.searchParams.set('nodes', request.maxNodes.toString());
    window.history.replaceState({}, '', url.toString());
    submittedRequestRef.current = request;
    setSubmittedRequest(request);
    resetViewState();
    setLiveData(createSeedPreview(title));
    setCrawlStage('crawling');
    setSeedPreview(true);
    setSnapshotTitle(null);
    setCurrentTopicSlug(null);
    setRecentMaps(rememberMap(title));
    trackEvent('live_crawl_started', { depth: request.depth, maxNodes: request.maxNodes });
  }, [data, depth, liveData, maxNodes, resetViewState]);

  /** Opens a pre-crawled curated topic instantly, falling back to a live crawl if it can't be loaded. */
  const openSavedTopic = useCallback(async (slug: string, source: 'landing' | 'random' | 'daily' | 'link' = 'landing') => {
    const topic = getExploreTopic(slug);
    if (!topic) return;
    const nonce = ++requestNonceRef.current;
    setSavedLoading(true);
    try {
      const response = await fetch(`/api/explore/${encodeURIComponent(slug)}`);
      if (!response.ok) throw new Error('Saved graph unavailable');
      const saved = await response.json() as ExploreGraphData;
      if (requestNonceRef.current !== nonce) return;
      const graph = savedGraphToCrawlResult(saved);
      if (validateGraphData(graph).length > 0) throw new Error('Saved graph is invalid');

      const settings = describeSavedGraph(saved);
      const request = createCrawlRequest(saved.seedId, settings.depth, settings.maxNodes, nonce);
      queryClient.setQueryData(['crawl', request.seed, request.depth, request.maxNodes, request.nonce], graph);
      previousDataRef.current = null;
      submittedRequestRef.current = request;
      resetViewState();
      setDepth(settings.depth);
      setMaxNodes(settings.maxNodes);
      setLiveData(null);
      setSeedPreview(false);
      setCrawlStage('crawling');
      setSubmittedRequest(request);
      setSnapshotTitle(topic.title);
      setCurrentTopicSlug(topic.slug);
      setRecentMaps(rememberMap(topic.wikipediaTitle));

      const url = new URL(window.location.href);
      url.hash = '';
      url.search = '';
      url.searchParams.set('topic', topic.slug);
      window.history.replaceState({}, '', url.toString());
      trackEvent(source === 'random' ? 'random_rabbit_hole' : source === 'daily' ? 'daily_rabbit_hole' : 'saved_topic_opened', { topic: topic.slug });
    } catch {
      if (requestNonceRef.current === nonce) handleSearch(topic.wikipediaTitle);
    } finally {
      setSavedLoading(false);
    }
  }, [handleSearch, queryClient, resetViewState]);
  openSavedTopicRef.current = openSavedTopic;

  // The snapshot notice is informational: let it get out of the way on its own.
  useEffect(() => {
    if (!snapshotTitle) return;
    const timer = window.setTimeout(() => setSnapshotTitle(null), 9000);
    return () => window.clearTimeout(timer);
  }, [snapshotTitle]);

  const openExample = useCallback((title: string) => {
    const topic = findSavedTopic(title);
    if (topic) void openSavedTopic(topic.slug, 'landing');
    else handleSearch(title);
  }, [handleSearch, openSavedTopic]);

  const openRecent = useCallback((title: string) => {
    trackEvent('recent_map_opened');
    openExample(title);
  }, [openExample]);

  const handleReturnHome = useCallback(() => {
    submittedRequestRef.current = null;
    requestNonceRef.current += 1;
    liveUpdateRef.current = null;
    if (liveUpdateFrameRef.current !== null) {
      window.cancelAnimationFrame(liveUpdateFrameRef.current);
      liveUpdateFrameRef.current = null;
    }
    void queryClient.cancelQueries({ queryKey: ['crawl'] });
    queryClient.removeQueries({ queryKey: ['crawl'] });

    const url = new URL(window.location.href);
    url.hash = '';
    url.searchParams.delete('seed');
    url.searchParams.delete('topic');
    url.searchParams.delete('depth');
    url.searchParams.delete('nodes');
    window.history.replaceState({}, '', url.toString());

    previousDataRef.current = null;
    setSnapshotTitle(null);
    setCurrentTopicSlug(null);
    setSavedLoading(false);
    setDepth(DEFAULT_DEPTH);
    setMaxNodes(DEFAULT_MAX_NODES);
    setSubmittedRequest(null);
    setLiveData(null);
    setSeedPreview(false);
    setCrawlStage('crawling');
    setSelectedNodeId(null);
    setFocusedNode(null);
    setFocusedCommunityId(null);
    setPathSelection(null);
    setExpandedNodeIds(new Set());
    setExpandingNodeId(null);
    setExpandNotice(null);
    setGraphError(null);
    setCrawlWarning(null);
    setNotFound(null);
    setSharedGraphError(null);
    setSharedGraphLoading(false);
    setSidebarVisible(true);
    setSidebarOpen(false);
  }, [queryClient]);

  const handleGoDeeper = useCallback(() => {
    if (!submittedRequest || submittedRequest.depth >= 3) return;
    const nextDepth = Math.min(3, Math.max(submittedRequest.depth + 1, depth));
    const nextMaxNodes = maxNodes;
    previousDataRef.current = data ?? liveData;
    setDepth(nextDepth);
    setMaxNodes(nextMaxNodes);
    const request = createCrawlRequest(submittedRequest.seed, nextDepth, nextMaxNodes, ++requestNonceRef.current);
    const url = new URL(window.location.href);
    url.hash = '';
    url.searchParams.set('depth', String(nextDepth));
    url.searchParams.set('nodes', String(nextMaxNodes));
    window.history.replaceState({}, '', url.toString());
    submittedRequestRef.current = request;
    setSubmittedRequest(request);
    setLiveData(null);
    setSnapshotTitle(null);
    setCrawlStage('crawling');
    setExpandedNodeIds(new Set());
    setGraphError(null);
    setCrawlWarning(null);
  }, [data, depth, liveData, maxNodes, submittedRequest]);

  // Handle node click
  const handleNodeClick = useCallback((node: WikiNode, shiftKey = false) => {
    if (shiftKey && selectedNodeId && selectedNodeId !== node.id) {
      setPathSelection({
        from: selectedNodeId,
        to: node.id,
        result: pathfinder.findPath(selectedNodeId, node.id),
      });
      setFocusedNode(null);
      setFocusedCommunityId(null);
      return;
    }

    if (!selectedNodeId) {
  window.history.pushState(
    {
      ...(window.history.state ?? {}),
      wikicrawlNodePanel: true,
    },
    '',
  );
}

    setSelectedNodeId(node.id);
    setFocusedNode(node.id);
    trackEvent('node_inspected');
    setFocusedCommunityId(null);
    setPathSelection(null);
    setGraphError(null);
    setCrawlWarning(null);
  }, [pathfinder, selectedNodeId]);

  const handleFindPath = useCallback((from: string, to: string) => {
    setSelectedNodeId(from);
    setPathSelection({ from, to, result: pathfinder.findPath(from, to) });
    setFocusedNode(null);
    setFocusedCommunityId(null);
  }, [pathfinder]);

  const handlePathNodeClick = useCallback((nodeId: string) => {
    setSelectedNodeId(nodeId);
    setFocusedNode(null);
    setFocusedCommunityId(null);
  }, []);

  // Handle node selection from sidebar
  const handleNodeSelect = useCallback((nodeId: string) => {
    setFocusedNode(nodeId);
    setFocusedCommunityId(null);
    const node = displayData?.nodes.find(n => n.id === nodeId);
    if (node) {
      setSelectedNodeId(node.id);
    }
  }, [displayData]);

  // Handle community selection
  const handleCommunitySelect = useCallback((communityId: number) => {
    if (!displayData) return;
    const community = displayData.communities.find((candidate) => candidate.id === communityId);
    const topPage = community?.topPages[0]
      ? displayData.nodes.find((node) => node.id === community.topPages[0])
      : null;
    setFocusedCommunityId(communityId);
    setFocusedNode(null);
    setSelectedNodeId(topPage?.id ?? null);
  }, [displayData, setFocusedCommunityId]);

  // Handle expand from node
  const handleExpand = useCallback((nodeId: string) => {
    if (expandedNodeIds.has(nodeId) || expandingNodeId) return;
    setGraphError(null);
    setExpandNotice(null);
    setExpandingNodeId(nodeId);
    expandMutation.mutate(nodeId);
  }, [expandMutation, expandedNodeIds, expandingNodeId]);

const handleCloseSelection = useCallback(() => {
  if (window.history.state?.wikicrawlNodePanel) {
    window.history.back();
    return;
  }

  setSelectedNodeId(null);
  setFocusedNode(null);
  setFocusedCommunityId(null);
  setPathSelection(null);
}, []);

  // Load from URL params
  useEffect(() => {
    const encoded = new URLSearchParams(window.location.hash.slice(1)).get('graph');
    if (encoded !== null) {
      const nonce = ++requestNonceRef.current;
      setSharedGraphLoading(true);
      void decodeSharedGraph(encoded).then((snapshot) => {
        if (requestNonceRef.current !== nonce) return;
        const request = createCrawlRequest(snapshot.graph.seedId, snapshot.depth, snapshot.maxNodes, nonce);
        queryClient.setQueryData(['crawl', request.seed, request.depth, request.maxNodes, request.nonce], snapshot.graph);
        submittedRequestRef.current = request;
        setDepth(snapshot.depth);
        setMaxNodes(snapshot.maxNodes);
        setColorMode(snapshot.colorMode);
        setSubmittedRequest(request);
      }).catch((error: unknown) => {
        if (requestNonceRef.current === nonce) setSharedGraphError(error instanceof Error ? error.message : 'Could not open this graph link.');
      }).finally(() => {
        if (requestNonceRef.current === nonce) setSharedGraphLoading(false);
      });
      return;
    }
    const { seed, depth: urlDepth, maxNodes: urlMaxNodes } = parseCrawlParams(window.location.search);
    setDepth(urlDepth);
    setMaxNodes(urlMaxNodes);

    const query = new URLSearchParams(window.location.search);
    const topicSlug = query.get('topic');
    if (topicSlug && getExploreTopic(topicSlug)) {
      void openSavedTopicRef.current(topicSlug, 'link');
      return;
    }
    // Entry points used by the installed app's shortcuts and by shared "today" links.
    if (query.get('daily') === '1') {
      void openSavedTopicRef.current(pickDailyTopic().slug, 'daily');
      return;
    }
    if (query.get('random') === '1') {
      void openSavedTopicRef.current(pickRandomTopic(null).slug, 'random');
      return;
    }

    if (seed) {
      setCrawlStage('crawling');
      const request = createCrawlRequest(seed, urlDepth, urlMaxNodes, ++requestNonceRef.current);
      submittedRequestRef.current = request;
      setSubmittedRequest(request);
      setLiveData(createSeedPreview(seed));
      setSeedPreview(true);
      setRecentMaps(rememberMap(seed));
    }
  }, [queryClient]);

  useEffect(() => {
    setRecentMaps(readRecentMaps());
    // Picked after mount so the statically built page never bakes in a stale day.
    setDailyTopic(pickDailyTopic());
    setStreak(recordVisit().streak);
  }, []);

  useEffect(() => {
    if (!data) return;
    const issues = validateGraphData(data);
    if (issues.length > 0) {
      setGraphError(issues[0]);
      setSelectedNodeId(null);
      setFocusedNode(null);
    }
  }, [data]);

  return (
    <div className={`app-shell ${reduceEffects ? 'reduce-effects' : ''}`}>
      {/* Header */}
      <header className="app-header">
        <div className="mx-auto w-full max-w-[90rem]">
          {isLoading && !displayData && (
            <div className="header-progress">
              <div className="header-progress-label">
                <span>Crawling Wikipedia</span>
                <span>Still working</span>
              </div>
              <div className="creation-progress is-indeterminate" aria-hidden="true">
                <span />
              </div>
            </div>
          )}
          <div className="header-topline">
            <div className="app-brand">
              <Link href="/" className="app-home-link" aria-label="Return to WikiCrawl home" onNavigate={handleReturnHome}>
                <span className="app-brand-mark" aria-hidden="true">
                  <svg className="h-6 w-6" viewBox="0 0 32 32" fill="none" aria-hidden="true">
                    <path d="M8 9l8 7M24 9l-8 7M8 23l8-7M24 23l-8-7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                    <circle cx="7" cy="8" r="3" fill="currentColor" />
                    <circle cx="25" cy="8" r="3" fill="currentColor" />
                    <circle cx="7" cy="24" r="3" fill="currentColor" />
                    <circle cx="25" cy="24" r="3" fill="currentColor" />
                    <circle cx="16" cy="16" r="4.5" fill="#ee8266" stroke="currentColor" strokeWidth="1.5" />
                  </svg>
                </span>
              </Link>
              <div className="min-w-0">
                <p className="app-brand-title">
                  <Link href="/" onNavigate={handleReturnHome}>
                    WikiCrawl<span className="app-brand-tagline"> · Wikipedia, mapped</span>
                  </Link>
                </p>
                <div className="app-brand-meta">
                  <span className="app-brand-byline">
                    By{' '}
                    <a href="https://www.linkedin.com/in/adityavardhan-jain/" target="_blank" rel="noopener noreferrer">
                      Adityavardhan Jain
                    </a>
                  </span>
                  <nav className="flex items-center gap-3" aria-label="WikiCrawl guides">
                    <Link href="/explore">Explore topics</Link>
                    <Link href="/learn">Learn how it works</Link>
                  </nav>
                </div>
              </div>
            </div>

            {displayData && (
            <div className="mode-switch" role="group" aria-label="Graph color mode">
              <button
                type="button"
                aria-pressed={colorMode === 'community'}
                onClick={() => setColorMode('community')}
                className="mode-switch-button"
              >
                Community
              </button>
              <button
                type="button"
                aria-pressed={colorMode === 'depth'}
                onClick={() => setColorMode('depth')}
                className="mode-switch-button"
              >
                Depth
              </button>
            </div>
            )}
          </div>

          {/* Search and controls */}
          <div className="header-search-controls">
            <div className="min-w-0">
              <SeedSearch onSearch={handleSearch} isLoading={isLoading} />
            </div>
            <div className="header-crawl-controls">
              <button
                type="button"
                className="btn btn-sm btn-secondary options-toggle"
                aria-expanded={optionsOpen}
                aria-controls="crawl-options"
                onClick={() => setOptionsOpen((open) => !open)}
              >
                Options <span aria-hidden="true">{optionsOpen ? '−' : '+'}</span>
              </button>
              <div id="crawl-options" className={`crawl-options ${optionsOpen ? 'crawl-options-open' : ''}`}>
                <CrawlControls
                  depth={depth}
                  maxNodes={maxNodes}
                  onDepthChange={setDepth}
                  onMaxNodesChange={setMaxNodes}
                  onGoDeeper={displayData ? handleGoDeeper : undefined}
                  canGoDeeper={Boolean(submittedRequest && submittedRequest.depth < 3)}
                  nextDepth={Math.min(3, Math.max(depth, (submittedRequest?.depth ?? depth) + 1))}
                  isAtMaxDepth={submittedRequest?.depth === 3}
                  isLoading={isLoading}
                  disabled={isLoading}
                />
              </div>
            </div>
          </div>
          <div className="sr-only" aria-live="polite">{crawlStatus}</div>
        </div>
      </header>

      {/* Main content */}
      <div className="relative z-30 flex min-h-0 min-w-0 flex-1 overflow-hidden">
        {/* Graph area */}
        <div className="relative min-h-0 min-w-0 flex-1">
          {isLoading && !displayData && (
            <div className="creation-stage">
              <div className="creation-card" role="status" aria-live="polite" aria-busy="true">
                <p className="eyebrow">Crawling Wikipedia</p>
                <h3>Building your map</h3>
                <p className="creation-stage-label">{creationStage}</p>
                <div
                  className="creation-progress is-indeterminate"
                  role="progressbar"
                  aria-label="Wikipedia crawl progress"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuetext={`${streamingPageLabel}; crawl in progress`}
                >
                  <span />
                </div>
                <div className="creation-meta">
                  <span>{streamingPageLabel}</span>
                  <span>Depth {depth} · up to {maxNodes} pages</span>
                </div>
              </div>
            </div>
          )}

          {isLoading && displayData && (
            <div className="pointer-events-none absolute inset-x-4 top-4 z-30 flex justify-center">
              <div className="streaming-status pointer-events-auto" role="status" aria-live="polite">
                <span className="streaming-indicator" aria-hidden="true" />
                <span>{creationStage}</span>
                <span className="streaming-count">{streamingPageLabel}</span>
                <span className="creation-progress is-indeterminate" aria-hidden="true">
                  <span />
                </span>
              </div>
            </div>
          )}

          {notFound && (
            <div className="absolute inset-0 z-40 flex items-center justify-center p-6">
              <div className="state-card">
                <p className="eyebrow text-coral-light">Not found</p>
                <h2>No Wikipedia article named &ldquo;{notFound.title}&rdquo;</h2>
                <p>Try one of these related articles instead:</p>
                <div className="mt-5 flex flex-wrap gap-2">
                  {notFound.suggestions.map((suggestion) => (
                    <button
                      key={suggestion}
                      type="button"
                      onClick={() => handleSearch(suggestion)}
                      className="btn btn-sm btn-secondary"
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {error && !notFound && !displayData && (
            <div className="absolute inset-0 z-40 flex items-center justify-center p-6">
              <div className="state-card" role="alert">
                <p className="eyebrow text-coral">
                  {String(error).includes('429') ? 'Rate limited · Wait a moment' : 'Error · Connection lost'}
                </p>
                <h2>Connection Lost</h2>
                <p>
                  {String(error).includes('429')
                    ? 'Wikipedia rate limit reached. Please wait a moment and try again.'
                    : String(error)}
                </p>
                <button
                  type="button"
                  onClick={() => refetch()}
                  className="btn btn-primary mt-6"
                >
                  Try Again
                </button>
              </div>
            </div>
          )}

          {displayData && (
            <>
              <GraphCanvas
                data={displayData}
                colorMode={colorMode}
                onNodeClick={handleNodeClick}
                onStageClick={handleCloseSelection}
                focusedNode={focusedNode}
                isStreaming={isLoading}
                reduceEffects={reduceEffects}
                onLowFrameRate={() => setReduceEffects(true)}
                focusedCommunityId={focusedCommunityId}
                path={pathSelection?.result ?? null}
                isExpanded={expandedNodeIds.size > 0}
                isExpanding={Boolean(expandingNodeId)}
                shareSettings={submittedRequest && data && !error ? { depth: submittedRequest.depth, maxNodes: submittedRequest.maxNodes } : undefined}
              />

              <MemoizedNodeDetailPanel
                node={selectedNode}
                data={displayData}
                onClose={handleCloseSelection}
                onExpand={handleExpand}
                isExpanding={Boolean(selectedNode) && expandingNodeId === selectedNode?.id}
                isExpanded={Boolean(selectedNode) && expandedNodeIds.has(selectedNode?.id ?? '')}
                pathSelection={pathSelection}
                onFindPath={handleFindPath}
                onPathNodeClick={handlePathNodeClick}
                onClearPath={() => setPathSelection(null)}
              />
            </>
          )}

          {graphError && displayData && (
            <div className="pointer-events-none absolute inset-x-0 bottom-6 z-30 flex justify-center px-4">
              <div className="notice notice-error pointer-events-auto" role="alert">
                <span className="notice-body">
                  <span className="notice-label">Error</span>
                  {graphError}
                </span>
                <button type="button" onClick={() => refetch()} className="btn btn-sm btn-ghost">
                  Retry
                </button>
              </div>
            </div>
          )}

          {expandNotice && displayData && (
            <div className="pointer-events-none absolute inset-x-0 bottom-6 z-30 flex justify-center px-4">
              <div className="notice notice-info pointer-events-auto" role="status" aria-live="polite">
                <span className="notice-body">
                  <span className="notice-label">Notice</span>
                  {expandNotice}
                </span>
                <button type="button" aria-label="Dismiss notice" onClick={() => setExpandNotice(null)} className="notice-dismiss">
                  ×
                </button>
              </div>
            </div>
          )}

          {snapshotTitle && displayData && !isLoading && !graphError && !expandNotice && crawlWarning === null && (
            <div className="snapshot-notice pointer-events-none absolute inset-x-0 z-30 flex justify-center px-4">
              <div className="notice notice-info pointer-events-auto" role="status">
                <span className="notice-body">
                  <span className="notice-label">Saved map</span>
                  {snapshotTitle}: saved snapshot. Crawl live for the latest links.
                </span>
                <button type="button" onClick={() => submittedRequest && handleSearch(submittedRequest.seed)} className="btn btn-sm btn-ghost">
                  Crawl live
                </button>
                <button type="button" aria-label="Dismiss notice" onClick={() => setSnapshotTitle(null)} className="notice-dismiss">
                  ×
                </button>
              </div>
            </div>
          )}

          {crawlWarning !== null && displayData && (
            <div className="pointer-events-none absolute inset-x-0 top-16 z-30 flex justify-center px-4">
              <div className="notice notice-warning pointer-events-auto" role="status" aria-live="polite">
                <span className="notice-body">
                  <span className="notice-label">Partial map</span>
                  Map ready to explore. {crawlWarning} {crawlWarning === 1 ? 'page was' : 'pages were'} unavailable, so some links may be missing.
                </span>
                <button type="button" onClick={() => refetch()} className="btn btn-sm btn-ghost">
                  Retry crawl
                </button>
                <button type="button" aria-label="Dismiss warning" onClick={() => setCrawlWarning(null)} className="notice-dismiss">
                  ×
                </button>
              </div>
            </div>
          )}

          {sharedGraphError && !displayData && (
            <div className="absolute inset-0 flex items-center justify-center p-6">
              <div className="state-card" role="alert">
                <p className="eyebrow text-coral">Error · Shared link</p>
                <h2>Could not open graph link</h2>
                <p>{sharedGraphError}</p>
              </div>
            </div>
          )}

          {!displayData && !isLoading && !error && !notFound && !sharedGraphLoading && !sharedGraphError && (
            <div className="home-empty-scroll">
              <section className="atlas-empty-state" aria-labelledby="welcome-title">
                <p className="eyebrow">Wikipedia, mapped</p>
                <h1 id="welcome-title">Explore Wikipedia as a knowledge graph.</h1>
                <p>WikiCrawl follows article links from a topic you choose, then maps the pages and connections in an interactive graph. Follow an idea beyond its first link and find a Wikipedia rabbit hole of your own.</p>
                <div className="landing-hero">
                  {dailyTopic && (
                    <HeroGraph
                      topic={dailyTopic}
                      streak={streak}
                      disabled={savedLoading}
                      onOpen={(slug) => void openSavedTopic(slug, 'daily')}
                    />
                  )}
                </div>
                <div className="landing-examples" role="group" aria-label="Example topics">
                  <span className="eyebrow">Start with</span>
                  {exampleTopics.map((topic) => (
                    <button key={topic} type="button" className="btn btn-sm btn-secondary" disabled={savedLoading} onClick={() => openExample(topic)}>
                      {topic}
                    </button>
                  ))}
                </div>
                <div className="landing-examples" role="group" aria-label="Surprise me">
                  <span className="eyebrow">Or let it pick</span>
                  <button
                    type="button"
                    className="btn btn-sm btn-secondary"
                    disabled={savedLoading}
                    onClick={() => void openSavedTopic(pickRandomTopic(currentTopicSlug).slug, 'random')}
                  >
                    Random rabbit hole
                  </button>
                </div>
                {recentMaps.length > 0 && (
                  <div className="landing-examples" role="group" aria-label="Recent maps">
                    <span className="eyebrow">Pick up where you left off</span>
                    {recentMaps.map((recent) => (
                      <button key={recent.title} type="button" className="btn btn-sm btn-secondary" disabled={savedLoading} onClick={() => openRecent(recent.title)}>
                        {recent.title}
                      </button>
                    ))}
                  </div>
                )}
                <p className="landing-note">
                  Curated topics open instantly from saved maps. Search any article to crawl Wikipedia live.
                </p>
                <section className="landing-section" aria-labelledby="popular-explorations-heading">
                  <p className="eyebrow">Curated starting points</p>
                  <h2 id="popular-explorations-heading">Popular explorations</h2>
                  <p>Choose an article, set a crawl depth, and WikiCrawl gathers a bounded sample of linked pages while preserving link direction and graph metrics.</p>
                  <ul className="landing-links">
                    {exploreTopics.slice(0, 12).map((topic) => (
                      <li key={topic.slug}>
                        <Link href={`/explore/${topic.slug}`}>{topic.title}<span aria-hidden="true"> ↗</span></Link>
                      </li>
                    ))}
                    <li>
                      <Link href="/explore">Browse all topics ↗</Link>
                    </li>
                  </ul>
                  <p className="mt-4">
                    Read about <Link href="/learn/what-is-a-wikipedia-rabbit-hole">Wikipedia rabbit holes</Link> or <Link href="/learn/how-wikicrawl-works">how WikiCrawl works</Link>.
                  </p>
                </section>
              </section>
            </div>
          )}
        </div>

        {/* Sidebar */}
        {displayData && (
          <>
            <button
              type="button"
              className="btn btn-sm btn-secondary mobile-sidebar-toggle"
              aria-expanded={sidebarVisible && sidebarOpen}
              onClick={() => {
                if (!sidebarVisible) {
                  setSidebarVisible(true);
                  setSidebarOpen(true);
                } else {
                  setSidebarOpen((open) => !open);
                }
              }}
            >
              {sidebarOpen ? 'Close atlas' : 'Open atlas'}
            </button>
            {!sidebarVisible && (
              <button type="button" className="desktop-sidebar-toggle" onClick={() => setSidebarVisible(true)}>
                Open Atlas <span aria-hidden="true">←</span>
              </button>
            )}
            {sidebarVisible && (
              <MemoizedSidebar
                data={displayData}
                onNodeSelect={handleNodeSelect}
                onCommunitySelect={handleCommunitySelect}
                focusedNode={focusedNode}
                focusedCommunityId={focusedCommunityId}
                isOpen={sidebarOpen}
                onClose={() => setSidebarOpen(false)}
                onDesktopClose={() => setSidebarVisible(false)}
              />
            )}
          </>
        )}
      </div>
    </div>
  );
}
