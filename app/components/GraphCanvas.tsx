'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Graph from 'graphology';
import { Sigma } from 'sigma';
import { EdgeArrowProgram, EdgeLineProgram } from 'sigma/rendering';
import { Download, Link as LinkIcon } from 'lucide-react';
import type { CrawlResult, WikiNode, PathResult } from '@/types/graph';
import { getFocusCameraTarget } from '@/lib/cameraFocus';
import { mixOver, oklch } from '@/lib/color';
import { getCommunityColor, getNodeSize } from '@/lib/graphAnalysis';
import { syncGraphData } from '@/lib/graphSync';
import { computeRobustBounds } from '@/lib/layoutMetrics';
import { seedInitialPositions } from '@/lib/layoutSeed';
import { encodeSharedGraph } from '@/lib/shareGraph';
import { createShortLink } from '@/lib/shortLink';
import { trackEvent } from '@/lib/track';
import { getRememberedPositions, useForceLayout } from './useForceLayout';
import { useNodeSummary, usePrefetchNodeSummary } from './useNodeSummary';

const HOVER_PREFETCH_DWELL_MS = 300;
const NODE_ARRIVAL_DURATION_MS = 240;
const NODE_ARRIVAL_STAGGER_MS = 32;
const MIN_FRAME_BUDGET_MS = 1000 / 24;

/* Palette derived from the same OKLCH hues as globals.css. Overlapping dimmed
   items are pre-mixed over GRAPH_BG so they fade as one group instead of
   stacking darker at crossings. */
const GRAPH_BG = oklch(0.205, 0.012, 150);
const NODE_PAPER = oklch(0.95, 0.01, 150);
const NODE_NEUTRAL = oklch(0.7, 0.014, 150);
const NODE_ROOT = oklch(0.72, 0.14, 35);
const NODE_LIME = oklch(0.92, 0.15, 122);
const NODE_TEAL = oklch(0.78, 0.08, 182);
const NODE_TEAL_LIGHT = oklch(0.86, 0.06, 182);

const DIM_NODE_PATH = mixOver(GRAPH_BG, NODE_NEUTRAL, 0.22);
const DIM_NODE = mixOver(GRAPH_BG, NODE_NEUTRAL, 0.28);
const DIM_EDGE_PATH = mixOver(GRAPH_BG, NODE_NEUTRAL, 0.14);
const DIM_EDGE = mixOver(GRAPH_BG, NODE_NEUTRAL, 0.16);
const EDGE_NORMAL = mixOver(GRAPH_BG, NODE_NEUTRAL, 0.24);
const EDGE_INTER_COMMUNITY = mixOver(GRAPH_BG, NODE_NEUTRAL, 0.16);
const EDGE_FOCUSED = mixOver(GRAPH_BG, NODE_TEAL, 0.85);
const EDGE_HOVERED = mixOver(GRAPH_BG, NODE_LIME, 0.65);

interface NodeArrival {
  startedAt: number;
  delay: number;
}

interface GraphCanvasProps {
  data: CrawlResult;
  colorMode: 'community' | 'depth';
  onNodeClick: (node: WikiNode, shiftKey?: boolean) => void;
  onStageClick?: () => void;
  focusedNode: string | null;
  path: PathResult | null;
  isStreaming?: boolean;
  isExpanded?: boolean;
  focusedCommunityId?: number | null;
  reduceEffects?: boolean;
  onLowFrameRate?: () => void;
  shareSettings?: { depth: number; maxNodes: number };
  isExpanding?: boolean;
}

export function GraphCanvas({
  data,
  colorMode,
  onNodeClick,
  onStageClick = () => undefined,
  focusedNode,
  path,
  isStreaming = false,
  isExpanded = false,
  focusedCommunityId = null,
  reduceEffects = false,
  onLowFrameRate,
  shareSettings,
  isExpanding = false,
}: GraphCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const graphRef = useRef(new Graph({ type: 'directed', multi: false }));
  const sigmaRef = useRef<Sigma | null>(null);
  const onNodeClickRef = useRef(onNodeClick);
  const onStageClickRef = useRef(onStageClick);
  const onLowFrameRateRef = useRef(onLowFrameRate);
  const reduceEffectsRef = useRef(reduceEffects);
  onLowFrameRateRef.current = onLowFrameRate;
  reduceEffectsRef.current = reduceEffects;
  const dataRef = useRef(data);
  const [hoveredNode, setHoveredNode] = useState<WikiNode | null>(null);
  const hoveredSummary = useNodeSummary(hoveredNode?.id ?? null, { enabled: false });
  const prefetchSummary = usePrefetchNodeSummary();
  const prefetchSummaryRef = useRef(prefetchSummary);
  const hoverDwellTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const tooltipPositionRef = useRef({ x: 0, y: 0 });
  const tooltipFrameRef = useRef<number | null>(null);
  const focusedNodeRef = useRef(focusedNode);
  const cameraReturnStateRef = useRef<{ x: number; y: number; ratio: number; angle: number } | null>(null);
  const hoveredNodeRef = useRef<string | null>(null);
  const focusNeighborsRef = useRef(new Set<string>());
  const hoverNeighborsRef = useRef(new Set<string>());
  const colorModeRef = useRef(colorMode);
  const topRankIdsRef = useRef(new Set<string>());
  const hubIdsRef = useRef(new Set<string>());
  const maxDegreeRef = useRef(1);
  const compactLabelsRef = useRef(false);
  const showAllEdgesRef = useRef(false);
  const showArrowsRef = useRef(false);
  const pathNodeIdsRef = useRef(new Set<string>());
  const pathEdgeKeysRef = useRef(new Set<string>());
  const communityNodeIdsRef = useRef(new Set<string>());
  const focusedCommunityIdRef = useRef<number | null>(focusedCommunityId);
  const communityFrameRef = useRef<number | null>(null);
  const updateCommunityLabelsRef = useRef<() => void>(() => undefined);
  const pendingNewNodeIdsRef = useRef<string[]>([]);
  const nodeArrivalsRef = useRef(new Map<string, NodeArrival>());
  const nodeArrivalFrameRef = useRef<number | null>(null);
  const initialCameraFitPendingRef = useRef(false);
  const previousShapeRef = useRef({ seedId: '', nodes: 0, edges: 0 });
  const [layoutRevision, setLayoutRevision] = useState(0);
  const [containerReady, setContainerReady] = useState(false);
  const [showAllEdges, setShowAllEdges] = useState(false);
  const [showArrows, setShowArrows] = useState(false);
  const [legendOpen, setLegendOpen] = useState(false);
  const [arrivalsActive, setArrivalsActive] = useState(false);
  const [shareBusy, setShareBusy] = useState(false);
  const [shareMessage, setShareMessage] = useState('');
  const [manualLink, setManualLink] = useState('');
  const [communityLabels, setCommunityLabels] = useState<Array<{
    id: number;
    label: string;
    size: number;
    color: string;
    x: number;
    y: number;
  }>>([]);

  dataRef.current = data;
  colorModeRef.current = colorMode;
  prefetchSummaryRef.current = prefetchSummary;

  const maxDepth = useMemo(() => {
    const depths = data.nodes.map((n) => n.depth).filter((d) => d >= 0);
    return Math.max(...depths, 1);
  }, [data.nodes]);

  const rankValues = useMemo(() => data.nodes.map((node) => node.pagerank), [data.nodes]);
  const topRankIds = useMemo(() => new Set(
    [...data.nodes]
      .sort((left, right) => right.pagerank - left.pagerank)
      .slice(0, 30)
      .map((node) => node.id),
  ), [data.nodes]);
  const hubIds = useMemo(() => new Set(
    [...data.nodes]
      .sort((left, right) => (right.inDegree + right.outDegree) - (left.inDegree + left.outDegree))
      .slice(0, 100)
      .map((node) => node.id),
  ), [data.nodes]);
  const maxDegree = useMemo(() => Math.max(
    1,
    ...data.nodes.map((node) => node.inDegree + node.outDegree),
  ), [data.nodes]);
  const pathNodeIds = useMemo(() => new Set(path?.path ?? []), [path]);
  const pathEdgeKeys = useMemo(() => new Set(
    path?.path.slice(1).map((nodeId, index) => {
      const previousId = path.path[index];
      return previousId < nodeId ? `${previousId}|${nodeId}` : `${nodeId}|${previousId}`;
    }) ?? [],
  ), [path]);
  const communityNodeIds = useMemo(() => new Set(
    focusedCommunityId === null
      ? []
      : data.nodes.filter((node) => node.communityId === focusedCommunityId).map((node) => node.id),
  ), [data.nodes, focusedCommunityId]);
  const edgeCount = data.edges.length;
  const denseEdges = edgeCount > 4 * Math.max(data.nodes.length, 1);
  topRankIdsRef.current = topRankIds;
  hubIdsRef.current = hubIds;
  maxDegreeRef.current = maxDegree;
  pathNodeIdsRef.current = pathNodeIds;
  pathEdgeKeysRef.current = pathEdgeKeys;
  communityNodeIdsRef.current = communityNodeIds;
  focusedCommunityIdRef.current = focusedCommunityId;
  showAllEdgesRef.current = showAllEdges;
  showArrowsRef.current = showArrows;

  useEffect(() => {
    onNodeClickRef.current = onNodeClick;
    onStageClickRef.current = onStageClick;
    focusedNodeRef.current = focusedNode;
    focusNeighborsRef.current = focusedNode && graphRef.current.hasNode(focusedNode)
      ? new Set(graphRef.current.neighbors(focusedNode))
      : new Set();
    sigmaRef.current?.refresh();
  }, [focusedNode, onNodeClick, onStageClick, data]);

  useEffect(() => {
    if (!containerRef.current) return;

    const mountContainer = containerRef.current;
    if (mountContainer.clientHeight === 0 || mountContainer.clientWidth === 0) {
      if (typeof ResizeObserver !== 'undefined') {
        const observer = new ResizeObserver(() => {
          if (mountContainer.clientHeight > 0 && mountContainer.clientWidth > 0) {
            setContainerReady(true);
          }
        });
        observer.observe(mountContainer);
        return () => observer.disconnect();
      }
      const frame = window.requestAnimationFrame(() => setContainerReady(true));
      return () => window.cancelAnimationFrame(frame);
    }

    const graph = graphRef.current;
    const nodeArrivals = nodeArrivalsRef.current;
    const compactLabels = window.innerWidth <= 700;
    compactLabelsRef.current = compactLabels;
    const sigma = new Sigma(graph, mountContainer, {
      renderLabels: true,
      labelFont: 'var(--font-display)',
      labelSize: 12,
      labelColor: { color: NODE_PAPER },
      labelWeight: '600',
      labelDensity: compactLabels ? 0.008 : 0.08,
      labelGridCellSize: compactLabels ? 220 : 90,
      defaultEdgeColor: EDGE_NORMAL,
      defaultNodeColor: NODE_TEAL,
      // Extra room around the graph so overlays (notices, toolbar) don't sit on nodes after Fit.
      stagePadding: 64,
      minCameraRatio: 0.22,
      maxCameraRatio: 4,
      hideLabelsOnMove: true,
      hideEdgesOnMove: dataRef.current.edges.length > 4 * Math.max(dataRef.current.nodes.length, 1),
      labelRenderedSizeThreshold: 6,
      nodeReducer: (node, attributes) => {
        const arrival = nodeArrivalsRef.current.get(node);
        const arrivalProgress = arrival
          ? Math.max(0, Math.min(1, (performance.now() - arrival.startedAt - arrival.delay) / NODE_ARRIVAL_DURATION_MS))
          : 1;
        const arrivalEase = 1 - (1 - arrivalProgress) ** 3;
        const nodeAttributes = arrival && node !== dataRef.current.seedId
          ? { ...attributes, size: Math.max(0.01, Number(attributes.size) * arrivalEase) }
          : attributes;
        const focusId = focusedNodeRef.current;
        const hoverId = hoveredNodeRef.current;
        const isRoot = node === dataRef.current.seedId;
        const isFocus = node === focusId;
        const isNeighbor = focusNeighborsRef.current.has(node);
        const isHover = node === hoverId;
        const isHoverNeighbor = hoverNeighborsRef.current.has(node);
        const nodeData = graph.getNodeAttributes(node).raw as WikiNode;
        const isTopRanked = topRankIdsRef.current.has(node);
        const hasPath = pathNodeIdsRef.current.size > 0;
        const isPathNode = pathNodeIdsRef.current.has(node);
        const hasCommunityFocus = focusedCommunityIdRef.current !== null;
        const isCommunityMember = communityNodeIdsRef.current.has(node);

        if (hasPath && !isPathNode) {
          return {
            ...nodeAttributes,
            size: Math.max(4, (Number(nodeAttributes.size) || 8) * 0.62),
            color: DIM_NODE_PATH,
            label: '',
            forceLabel: false,
            zIndex: 1,
          };
        }

        if (isPathNode) {
          return {
            ...nodeAttributes,
            size: (Number(nodeAttributes.size) || 8) + 3,
            color: NODE_TEAL,
            label: nodeData.title,
            forceLabel: true,
            zIndex: 12,
          };
        }

        if (hasCommunityFocus && !isCommunityMember) {
          return {
            ...nodeAttributes,
            size: Math.max(5, (Number(nodeAttributes.size) || 8) * 0.76),
            color: DIM_NODE,
            label: '',
            forceLabel: false,
            zIndex: 1,
          };
        }

        if (isRoot) {
          return {
            ...nodeAttributes,
            size: (Number(nodeAttributes.size) || 10) + 4,
            color: NODE_ROOT,
            label: nodeData.title,
            forceLabel: true,
            zIndex: 10,
          };
        }

        if (focusId && !isFocus && !isNeighbor) {
          return {
            ...nodeAttributes,
            size: Math.max(5, (Number(nodeAttributes.size) || 8) * 0.76),
            color: DIM_NODE,
            label: '',
            forceLabel: false,
            zIndex: 1,
          };
        }

        if (isFocus) {
          return {
            ...nodeAttributes,
            size: (Number(nodeAttributes.size) || 8) + 3,
            color: NODE_PAPER,
            label: nodeData.title,
            forceLabel: true,
            zIndex: 8,
          };
        }

        if (isNeighbor) {
          return {
            ...nodeAttributes,
            size: (Number(nodeAttributes.size) || 8) + 1.5,
            color: NODE_TEAL,
            label: nodeData.title,
            forceLabel: false,
            zIndex: 5,
          };
        }

        if (isHover) {
          return {
            ...nodeAttributes,
            size: (Number(nodeAttributes.size) || 8) + 2,
            color: NODE_LIME,
            label: nodeData.title,
            forceLabel: true,
            zIndex: 6,
          };
        }

        if (isHoverNeighbor) {
          return {
            ...nodeAttributes,
            color: NODE_TEAL_LIGHT,
            label: nodeData.title,
            forceLabel: false,
          };
        }

        return {
          ...nodeAttributes,
          label: nodeData.title,
          forceLabel: isTopRanked && !compactLabelsRef.current,
        };
      },
      edgeReducer: (edge, edgeAttributes) => {
        const focusId = focusedNodeRef.current;
        const hoverId = hoveredNodeRef.current;
        const [source, target] = graph.extremities(edge);
        const pathEdgeKey = source < target ? `${source}|${target}` : `${target}|${source}`;
        const hasPath = pathNodeIdsRef.current.size > 0;
        const isPathEdge = pathEdgeKeysRef.current.has(pathEdgeKey);
        if (hasPath && !isPathEdge) {
          return { ...edgeAttributes, hidden: false, type: showArrowsRef.current ? 'arrow' : 'line', color: DIM_EDGE_PATH, size: 0.35 };
        }
        if (isPathEdge) {
          return { ...edgeAttributes, type: showArrowsRef.current ? 'arrow' : 'line', color: NODE_TEAL, size: 3 };
        }
        const isFocusedEdge = focusId === source || focusId === target;
        const isHoveredEdge = hoverId === source || hoverId === target;
        if (
          dataRef.current.edges.length > 4 * Math.max(dataRef.current.nodes.length, 1) &&
          !showAllEdgesRef.current &&
          !isFocusedEdge &&
          !isHoveredEdge &&
          !hubIdsRef.current.has(source) &&
          !hubIdsRef.current.has(target)
        ) {
          return { ...edgeAttributes, hidden: true };
        }

        const sourceData = graph.getNodeAttributes(source).raw as WikiNode;
        const targetData = graph.getNodeAttributes(target).raw as WikiNode;
        const sameCommunity = sourceData.communityId === targetData.communityId;

        if (isFocusedEdge) {
          return { ...edgeAttributes, type: showArrowsRef.current ? 'arrow' : 'line', color: EDGE_FOCUSED, size: 1.6 };
        }

        if (isHoveredEdge) {
          return { ...edgeAttributes, type: showArrowsRef.current ? 'arrow' : 'line', color: EDGE_HOVERED, size: 1.1 };
        }

        if (focusId) {
          return { ...edgeAttributes, type: showArrowsRef.current ? 'arrow' : 'line', color: DIM_EDGE, size: 0.45 };
        }

        return {
          ...edgeAttributes,
          type: showArrowsRef.current ? 'arrow' : 'line',
          color: sameCommunity ? EDGE_NORMAL : EDGE_INTER_COMMUNITY,
          size: 0.8,
        };
      },
      edgeProgramClasses: {
        line: EdgeLineProgram,
        arrow: EdgeArrowProgram,
      },
    });

    sigmaRef.current = sigma;
    const updateResponsiveLabelDensity = () => {
      const isCompact = window.innerWidth <= 700;
      if (compactLabelsRef.current === isCompact) return;
      compactLabelsRef.current = isCompact;
      sigma.setSetting('labelDensity', isCompact ? 0.008 : 0.08);
      sigma.setSetting('labelGridCellSize', isCompact ? 220 : 90);
    };
    window.addEventListener('resize', updateResponsiveLabelDensity);

    const updateCommunityLabels = () => {
      if (communityFrameRef.current !== null) return;
      communityFrameRef.current = window.requestAnimationFrame(() => {
        communityFrameRef.current = null;
        if (compactLabelsRef.current || sigma.getCamera().getState().ratio < 0.45) {
          setCommunityLabels([]);
          return;
        }

        const nextLabels = dataRef.current.communities.slice(0, 8).flatMap((community) => {
          const members = dataRef.current.nodes.filter((node) => node.communityId === community.id && graph.hasNode(node.id));
          if (members.length === 0) return [];
          const centroid = members.reduce((sum, node) => {
            const position = graph.getNodeAttributes(node.id);
            return { x: sum.x + Number(position.x), y: sum.y + Number(position.y) };
          }, { x: 0, y: 0 });
          const viewport = sigma.graphToViewport({
            x: centroid.x / members.length,
            y: centroid.y / members.length,
          });
          return [{
            id: community.id,
            label: community.label,
            size: community.size,
            color: getCommunityColor(community.id, Math.max(dataRef.current.communities.length, 1)),
            x: viewport.x,
            y: viewport.y,
          }];
        });
        setCommunityLabels(nextLabels);
      });
    };
    updateCommunityLabelsRef.current = updateCommunityLabels;
    sigma.getCamera().on('updated', updateCommunityLabels);
    graph.on('eachNodeAttributesUpdated', updateCommunityLabels);
    updateCommunityLabels();

    sigma.on('enterNode', ({ node }) => {
      if (hoveredNodeRef.current === node) return;
      const nodeData = graph.getNodeAttributes(node).raw as WikiNode;
      hoveredNodeRef.current = node;
      hoverNeighborsRef.current = graph.hasNode(node) ? new Set(graph.neighbors(node)) : new Set();
      setHoveredNode(nodeData);
      sigma.refresh();
      sigma.getContainer().style.cursor = 'pointer';

      if (hoverDwellTimeoutRef.current) clearTimeout(hoverDwellTimeoutRef.current);
      hoverDwellTimeoutRef.current = setTimeout(() => {
        prefetchSummaryRef.current(nodeData.id);
      }, HOVER_PREFETCH_DWELL_MS);
    });

    sigma.on('leaveNode', () => {
      if (hoverDwellTimeoutRef.current) {
        clearTimeout(hoverDwellTimeoutRef.current);
        hoverDwellTimeoutRef.current = null;
      }
      if (hoveredNodeRef.current === null) return;
      hoveredNodeRef.current = null;
      hoverNeighborsRef.current = new Set();
      setHoveredNode(null);
      sigma.refresh();
      sigma.getContainer().style.cursor = 'default';
    });

    sigma.on('clickNode', ({ node, event }) => {
      const nodeData = graph.getNodeAttributes(node).raw as WikiNode;
      onNodeClickRef.current(nodeData, 'shiftKey' in event.original && event.original.shiftKey);
    });
    sigma.on('clickStage', () => onStageClickRef.current());

    const container = sigma.getContainer();
    const handleMouseMove = (event: MouseEvent) => {
      const rect = container.getBoundingClientRect();
      tooltipPositionRef.current = {
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      };
      if (tooltipFrameRef.current !== null) return;
      tooltipFrameRef.current = window.requestAnimationFrame(() => {
        tooltipFrameRef.current = null;
        const { x, y } = tooltipPositionRef.current;
        if (tooltipRef.current) {
          tooltipRef.current.style.transform = `translate3d(${x + 15}px, ${y + 15}px, 0)`;
        }
      });
    };
    container.addEventListener('mousemove', handleMouseMove);

    return () => {
      container.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('resize', updateResponsiveLabelDensity);
      if (tooltipFrameRef.current !== null) window.cancelAnimationFrame(tooltipFrameRef.current);
      if (nodeArrivalFrameRef.current !== null) window.cancelAnimationFrame(nodeArrivalFrameRef.current);
      nodeArrivals.clear();
      if (hoverDwellTimeoutRef.current) clearTimeout(hoverDwellTimeoutRef.current);
      sigma.getCamera().removeListener('updated', updateCommunityLabels);
      graph.removeListener('eachNodeAttributesUpdated', updateCommunityLabels);
      if (communityFrameRef.current !== null) window.cancelAnimationFrame(communityFrameRef.current);
      sigma.kill();
      sigmaRef.current = null;
    };
  }, [containerReady]);

  const applyRobustBounds = useCallback((fitCamera = false) => {
    const sigma = sigmaRef.current;
    if (!sigma) return;
    const points = graphRef.current.nodes().map((node) => {
      const attributes = graphRef.current.getNodeAttributes(node);
      return { x: Number(attributes.x), y: Number(attributes.y) };
    });
    sigma.setCustomBBox(computeRobustBounds(points));
    if (fitCamera) sigma.getCamera().animatedReset({ duration: reduceEffectsRef.current ? 0 : 420 });
  }, []);

  useEffect(() => {
    const graph = graphRef.current;
    hoveredNodeRef.current = null;
    hoverNeighborsRef.current = new Set();
    setHoveredNode(null);

    const wasEmpty = graph.order === 0;
    const seedChanged = graph.order > 0 && graph.getAttribute('seedId') !== data.seedId;
    const positions = wasEmpty || seedChanged
      ? data.id === 'shared' && Object.keys(data.positions).length > 0
        ? new Map(Object.entries(data.positions))
        : getRememberedPositions(data.seedId) ?? seedInitialPositions(data.nodes, data.seedId)
      : undefined;
    const result = syncGraphData(graph, data, {
      initialPositions: positions,
      sizeForNode: (node) => getNodeSize(node.pagerank, 5, 18, rankValues),
      colorForNode: (node) => getNodeColor(node, data.seedId, colorModeRef.current, data.communities.length, maxDepth),
    });
    if (isStreaming && !reduceEffects && result.addedNodeIds.length > 0) {
      const startedAt = performance.now();
      result.addedNodeIds.forEach((nodeId, index) => {
        if (nodeId !== data.seedId) {
          nodeArrivalsRef.current.set(nodeId, {
            startedAt,
            delay: index * NODE_ARRIVAL_STAGGER_MS,
          });
        }
      });
      if (nodeArrivalsRef.current.size > 0 && nodeArrivalFrameRef.current === null) {
        setArrivalsActive(true);
        let lastFrameAt = performance.now();
        let slowFrames = 0;
        const refreshArrivals = () => {
          const now = performance.now();
          if (now - lastFrameAt > MIN_FRAME_BUDGET_MS) {
            slowFrames += 1;
          } else {
            slowFrames = 0;
          }
          lastFrameAt = now;

          // If arrivals drop below 24 fps, finish them immediately and switch to reduced motion.
          if (slowFrames >= 3) {
            nodeArrivalsRef.current.clear();
            onLowFrameRateRef.current?.();
          } else {
            for (const [nodeId, arrival] of nodeArrivalsRef.current) {
              if (now - arrival.startedAt >= arrival.delay + NODE_ARRIVAL_DURATION_MS) {
                nodeArrivalsRef.current.delete(nodeId);
              }
            }
          }
          sigmaRef.current?.refresh();
          nodeArrivalFrameRef.current = nodeArrivalsRef.current.size > 0
            ? window.requestAnimationFrame(refreshArrivals)
            : null;
          if (nodeArrivalsRef.current.size === 0) setArrivalsActive(false);
        };
        nodeArrivalFrameRef.current = window.requestAnimationFrame(refreshArrivals);
      }
    }
    focusNeighborsRef.current = focusedNodeRef.current && graph.hasNode(focusedNodeRef.current)
      ? new Set(graph.neighbors(focusedNodeRef.current))
      : new Set();
    const isFirstGraphSync = previousShapeRef.current.nodes === 0 && data.nodes.length > 0;
    if (result.seedChanged) {
      pendingNewNodeIdsRef.current = result.addedNodeIds;
    } else if (isFirstGraphSync) {
      pendingNewNodeIdsRef.current = result.addedNodeIds;
    } else if (result.addedNodeIds.length > 0) {
      pendingNewNodeIdsRef.current = isStreaming
        ? [...new Set([...pendingNewNodeIdsRef.current, ...result.addedNodeIds])]
        : result.addedNodeIds;
    }
    if (isFirstGraphSync || result.seedChanged || (!isStreaming && result.addedNodeIds.length > 0)) {
      setLayoutRevision((revision) => revision + 1);
    }
    previousShapeRef.current = { seedId: data.seedId, nodes: data.nodes.length, edges: edgeCount };

    sigmaRef.current?.refresh();
    updateCommunityLabelsRef.current();
    if (result.shouldFitCamera) initialCameraFitPendingRef.current = true;
    const canFitInitialGraph = initialCameraFitPendingRef.current && (!isStreaming || data.nodes.length > 1);
    if (canFitInitialGraph && sigmaRef.current) {
      initialCameraFitPendingRef.current = false;
      sigmaRef.current?.setCustomBBox(null);
      applyRobustBounds(true);
    }
  }, [applyRobustBounds, colorMode, containerReady, data, edgeCount, isStreaming, maxDegree, maxDepth, rankValues, reduceEffects]);

  const sharedLayout = data.id === 'shared' && layoutRevision <= 1;
  const { arranging, paused, ready, togglePause } = useForceLayout(graphRef.current, {
    seedId: data.seedId,
    changeKey: `${data.seedId}:${layoutRevision}`,
    newNodeIds: pendingNewNodeIdsRef.current,
    enabled: !isStreaming && !sharedLayout,
    relayoutAll: false,
    onLayoutStop: applyRobustBounds,
  });

  useEffect(() => {
    if (!denseEdges && showAllEdges) setShowAllEdges(false);
    sigmaRef.current?.setSetting('hideEdgesOnMove', denseEdges);
    sigmaRef.current?.refresh();
  }, [denseEdges, showAllEdges]);

  useEffect(() => {
    graphRef.current.forEachEdge((edge) => {
      graphRef.current.setEdgeAttribute(edge, 'type', showArrows ? 'arrow' : 'line');
    });
    sigmaRef.current?.refresh();
  }, [showArrows]);

  useEffect(() => {
    if (!sigmaRef.current || !focusedNode) return;

    const camera = sigmaRef.current.getCamera();
    if (!cameraReturnStateRef.current) cameraReturnStateRef.current = camera.getState();
    const display = sigmaRef.current.getNodeDisplayData(focusedNode);
    const target = getFocusCameraTarget(display);
    if (target) camera.animate(target, { duration: reduceEffectsRef.current ? 0 : 300 });
  }, [focusedNode]);

  useEffect(() => {
    if (focusedNode || path || !cameraReturnStateRef.current || !sigmaRef.current) return;
    const camera = sigmaRef.current.getCamera();
    camera.animate(cameraReturnStateRef.current, { duration: reduceEffectsRef.current ? 0 : 300 });
    cameraReturnStateRef.current = null;
  }, [focusedNode, path]);

  useEffect(() => {
    if (!sigmaRef.current || !path || path.path.length === 0) return;

    const camera = sigmaRef.current.getCamera();
    if (!cameraReturnStateRef.current) cameraReturnStateRef.current = camera.getState();
    const positions = path.path
      .map((nodeId) => sigmaRef.current?.getNodeDisplayData(nodeId))
      .filter((display) => getFocusCameraTarget(display) !== null)
      .map((display) => getFocusCameraTarget(display)!);
    if (positions.length === 0) return;

    const bounds = positions.reduce((current, position) => ({
      minX: Math.min(current.minX, Number(position.x)),
      maxX: Math.max(current.maxX, Number(position.x)),
      minY: Math.min(current.minY, Number(position.y)),
      maxY: Math.max(current.maxY, Number(position.y)),
    }), {
      minX: Number.POSITIVE_INFINITY,
      maxX: Number.NEGATIVE_INFINITY,
      minY: Number.POSITIVE_INFINITY,
      maxY: Number.NEGATIVE_INFINITY,
    });
    const centerX = (bounds.minX + bounds.maxX) / 2;
    const centerY = (bounds.minY + bounds.maxY) / 2;
    const width = Math.max(bounds.maxX - bounds.minX, 0.08);
    const height = Math.max(bounds.maxY - bounds.minY, 0.08);
    const dimensions = sigmaRef.current.getDimensions();
    const viewportAspect = dimensions.width / Math.max(dimensions.height, 1);
    const fitWidth = Math.max(width, height * viewportAspect);
    const ratio = Math.min(4, Math.max(0.22, fitWidth * 1.35));

    camera.animate({ x: centerX, y: centerY, ratio }, { duration: reduceEffectsRef.current ? 0 : 420 });
  }, [path]);

  useEffect(() => {
    sigmaRef.current?.refresh();
  }, [focusedNode]);

  useEffect(() => {
    if (!sigmaRef.current || focusedCommunityId === null) return;
    const displays = data.nodes
      .filter((node) => node.communityId === focusedCommunityId)
      .map((node) => getFocusCameraTarget(sigmaRef.current?.getNodeDisplayData(node.id)))
      .filter((display): display is { x: number; y: number } => display !== null);
    if (displays.length === 0) return;

    const bounds = displays.reduce((current, display) => ({
      minX: Math.min(current.minX, display.x),
      maxX: Math.max(current.maxX, display.x),
      minY: Math.min(current.minY, display.y),
      maxY: Math.max(current.maxY, display.y),
    }), {
      minX: Number.POSITIVE_INFINITY,
      maxX: Number.NEGATIVE_INFINITY,
      minY: Number.POSITIVE_INFINITY,
      maxY: Number.NEGATIVE_INFINITY,
    });
    const spread = Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY, 0.08);
    const ratio = Math.min(4, Math.max(0.22, spread * 1.35));
    sigmaRef.current.getCamera().animate({
      x: (bounds.minX + bounds.maxX) / 2,
      y: (bounds.minY + bounds.maxY) / 2,
      ratio,
    }, { duration: reduceEffectsRef.current ? 0 : 420 });
  }, [data.nodes, focusedCommunityId]);

  const resetLayout = () => {
    const graph = graphRef.current;
    const positions = seedInitialPositions(data.nodes, data.seedId);

    for (const node of data.nodes) {
      const pos = positions.get(node.id) ?? { x: 0, y: 0 };
      graph.setNodeAttribute(node.id, 'x', pos.x);
      graph.setNodeAttribute(node.id, 'y', pos.y);
      graph.setNodeAttribute(node.id, 'fixed', false);
    }

    pendingNewNodeIdsRef.current = data.nodes.map((node) => node.id);
    setLayoutRevision((revision) => revision + 1);
    sigmaRef.current?.refresh();
  };

  const canShare = Boolean(shareSettings && sigmaRef.current && !isStreaming && !isExpanding && !arrivalsActive && (ready || sharedLayout));

  const copyShareLink = async () => {
    if (!shareSettings || !canShare) return;
    setShareBusy(true);
    setShareMessage('');
    setManualLink('');
    try {
      const positions = Object.fromEntries(graphRef.current.nodes().map((id) => {
        const attributes = graphRef.current.getNodeAttributes(id);
        return [id, { x: Number(attributes.x), y: Number(attributes.y) }];
      }));
      const encoded = await encodeSharedGraph({ graph: { ...data, positions }, ...shareSettings, colorMode });
      // Prefer a short link (with a preview card). If the service is unavailable for any
      // reason, the long link below always works because the graph lives inside it.
      const shortLink = await createShortLink(encoded, window.location.origin);
      const url = new URL(window.location.pathname, window.location.origin);
      url.hash = `graph=${encoded}`;
      const link = shortLink ?? url.toString();
      try {
        if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
        await navigator.clipboard.writeText(link);
        setShareMessage(shortLink ? 'Short link copied.' : 'Graph link copied.');
        trackEvent('graph_shared', { short: Boolean(shortLink) });
      } catch {
        setManualLink(link);
        setShareMessage('Copy the graph link below.');
      }
    } catch (error) {
      setShareMessage(error instanceof Error ? error.message : 'Could not create a graph link.');
    } finally {
      setShareBusy(false);
    }
  };

  const downloadScreenshot = () => {
    const sigma = sigmaRef.current;
    if (!sigma || !canShare) return;
    setShareMessage('');
    try {
      sigma.refresh();
      const layers = sigma.getCanvases();
      const orderedLayers = ['edges', 'edgeLabels', 'nodes', 'labels', 'hovers', 'hoverNodes'];
      const source = layers.nodes;
      if (!source?.width || !source.height) throw new Error('The graph is not ready to capture.');
      const canvas = document.createElement('canvas');
      canvas.width = source.width;
      canvas.height = source.height;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Could not create a screenshot.');
      context.fillStyle = GRAPH_BG;
      context.fillRect(0, 0, canvas.width, canvas.height);
      for (const layer of orderedLayers) {
        if (layers[layer]) context.drawImage(layers[layer], 0, 0, canvas.width, canvas.height);
      }
      canvas.toBlob((blob) => {
        if (!blob) {
          setShareMessage('Could not create a screenshot.');
          return;
        }
        const objectUrl = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = objectUrl;
        link.download = `wikicrawl-${data.seedId.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').slice(0, 80) || 'graph'}.png`;
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
        setShareMessage('Screenshot downloaded.');
      }, 'image/png');
    } catch (error) {
      setShareMessage(error instanceof Error ? error.message : 'Could not create a screenshot.');
    }
  };

  const cameraMs = (ms: number) => (reduceEffects ? 0 : ms);

  return (
    <div className="relative h-full w-full min-h-[320px]">
      <div ref={containerRef} className="graph-surface absolute inset-0 h-full w-full" />

      <div
        className="graph-toolbar graph-overlay"
        onPointerDown={(event) => event.stopPropagation()}
        onWheel={(event) => event.stopPropagation()}
      >
        <button type="button" className="graph-control" onClick={() => sigmaRef.current?.getCamera().animatedZoom({ duration: cameraMs(180) })} aria-label="Zoom in">+</button>
        <button type="button" className="graph-control" onClick={() => sigmaRef.current?.getCamera().animatedUnzoom({ duration: cameraMs(180) })} aria-label="Zoom out">-</button>
        <button type="button" aria-label="Fit graph to view" className="graph-control" onClick={() => sigmaRef.current?.getCamera().animatedReset({ duration: cameraMs(220) })}>Fit</button>
        <button type="button" aria-label="Reset graph layout" className="graph-control" onClick={resetLayout}>Reset</button>
        {denseEdges && (
          <button type="button" aria-label={showAllEdges ? 'Show graph hubs' : 'Show all graph edges'} className="graph-control" onClick={() => setShowAllEdges((visible) => !visible)}>
            {showAllEdges ? 'Hubs' : 'All edges'}
          </button>
        )}
        <button type="button" aria-label={showArrows ? 'Hide edge arrows' : 'Show edge arrows'} className="graph-control" onClick={() => setShowArrows((visible) => !visible)}>
          {showArrows ? 'Arrows on' : 'Arrows'}
        </button>
      </div>

      {shareSettings && (
        <div className="graph-share" onPointerDown={(event) => event.stopPropagation()} onWheel={(event) => event.stopPropagation()}>
          <div className="graph-share-actions graph-overlay" role="group" aria-label="Share graph">
            <button type="button" className="graph-control" aria-label="Copy graph link" title="Copy graph link" disabled={!canShare || shareBusy} onClick={() => void copyShareLink()}><LinkIcon size={17} aria-hidden="true" /></button>
            <button type="button" className="graph-control" aria-label="Download graph screenshot" title="Download graph screenshot" disabled={!canShare || shareBusy} onClick={downloadScreenshot}><Download size={17} aria-hidden="true" /></button>
          </div>
          {shareMessage && <p className="graph-share-message" role="status">{shareMessage}</p>}
          {manualLink && <textarea aria-label="Graph link to copy" className="graph-share-link" readOnly value={manualLink} onFocus={(event) => event.currentTarget.select()} />}
        </div>
      )}

      {(arranging || paused) && (
        <div
          className="graph-status graph-overlay"
          onPointerDown={(event) => event.stopPropagation()}
          onWheel={(event) => event.stopPropagation()}
        >
          <span>{paused ? 'Paused' : 'Arranging...'}</span>
          <button type="button" className="link-button min-h-0" onClick={togglePause}>
            {paused ? 'Resume' : 'Pause'}
          </button>
        </div>
      )}

      <div
        className={`graph-legend graph-overlay ${legendOpen ? 'is-open' : ''}`}
        onPointerDown={(event) => event.stopPropagation()}
        onWheel={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          className="legend-toggle"
          aria-expanded={legendOpen}
          aria-controls="graph-legend-body"
          onClick={() => setLegendOpen((open) => !open)}
        >
          <span className="legend-title">Exploration map</span>
          <span className="legend-chevron" aria-hidden="true">{legendOpen ? '−' : '+'}</span>
        </button>
        {legendOpen && (
          <div id="graph-legend-body" className="legend-body">
            <div className="legend-row">
              <span className="legend-swatch legend-swatch-root" aria-hidden="true" />
              <span>Root</span>
            </div>
            {colorMode === 'community' ? (
              <div className="graph-legend-detail mt-1 space-y-0.5">
                {data.communities.slice(0, 8).map((community) => {
                  const topNode = data.nodes.find((node) => node.id === community.topPages[0]);
                  return (
                    <button
                      key={community.id}
                      type="button"
                      className="row legend-row"
                      onClick={() => topNode && onNodeClick(topNode)}
                    >
                      <span
                        className="legend-swatch"
                        style={{ backgroundColor: getCommunityColor(community.id, Math.max(data.communities.length, 1)) }}
                      />
                      <span className="min-w-0 truncate">{community.label}</span>
                      <span className="legend-count">{community.size}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="graph-legend-detail my-2">
                <div className="depth-ramp" aria-hidden="true" />
                <div className="depth-ramp-scale"><span>1 hop</span><span>3 hops</span></div>
              </div>
            )}
            <div className="legend-row mt-1">
              <span className="legend-swatch legend-swatch-focus" aria-hidden="true" />
              <span>Focus</span>
            </div>
            <p className="legend-hint">Hover for a summary, click to inspect, shift-click two nodes for a path, scroll to zoom.</p>
          </div>
        )}
      </div>

      {communityLabels.map((community) => (
        <div
          key={community.id}
          className="community-label"
          style={{ left: community.x, top: community.y }}
        >
          <span className="legend-swatch" style={{ backgroundColor: community.color }} />
          {community.label} <span className="legend-count font-mono">({community.size})</span>
        </div>
      ))}

      {hoveredNode && (
        <div
          ref={tooltipRef}
          className="node-tooltip"
          style={{
            transform: `translate3d(${tooltipPositionRef.current.x + 15}px, ${tooltipPositionRef.current.y + 15}px, 0)`,
          }}
        >
          <h4>{hoveredNode.title}</h4>
          {hoveredSummary.data?.extract ? (
            <p>{hoveredSummary.data.extract.slice(0, 200)}...</p>
          ) : (
            <p className="text-paper-dim">Click for details</p>
          )}
          <div className="node-tooltip-meta">
            <span>Depth {hoveredNode.depth >= 0 ? hoveredNode.depth : '?'}</span>
            <span>PageRank {hoveredNode.pagerank.toFixed(4)}</span>
          </div>
        </div>
      )}
    </div>
  );
}

function getDepthColor(depth: number, maxDepth: number): string {
  if (depth < 0) return NODE_NEUTRAL;
  const ratio = Math.min(1, Math.max(0, depth / Math.max(maxDepth, 1)));
  // One teal hue (182), moving lightness from light (near root) to deep.
  const lightness = 0.86 - ratio * 0.31;
  const chroma = 0.06 + Math.sin(ratio * Math.PI) * 0.025;
  return oklch(lightness, chroma, 182);
}

function getNodeColor(
  node: WikiNode,
  seedId: string,
  colorMode: 'community' | 'depth',
  communityCount: number,
  maxDepth: number,
): string {
  if (node.id === seedId) return NODE_ROOT;
  return colorMode === 'community'
    ? getCommunityColor(node.communityId, Math.max(communityCount, 1))
    : getDepthColor(node.depth, maxDepth);
}
