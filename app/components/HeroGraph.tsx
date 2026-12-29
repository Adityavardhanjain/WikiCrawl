'use client';

import { useEffect, useMemo, useState } from 'react';
import type { ExploreTopic } from '@/lib/exploreTopics';
import type { ExploreGraphData } from '@/lib/exploreData';

interface HeroGraphProps {
  topic: ExploreTopic;
  streak: number;
  disabled?: boolean;
  onOpen: (slug: string) => void;
}

interface Placed {
  id: string;
  title: string;
  x: number;
  y: number;
  r: number;
  community: number;
  isSeed: boolean;
  label: boolean;
}

// Colour tokens are bare "L C H" triplets, so they must be wrapped in oklch(). Used via style, not attributes, so var() resolves.
const token = (name: string) => `oklch(var(--${name}))`;
const PALETTE = [token('teal'), token('lime'), token('coral-light'), token('teal-light'), token('paper-muted')];

/** Deterministic concentric layout: no physics at load time, so it paints instantly. */
function place(graph: ExploreGraphData): { nodes: Placed[]; edges: [Placed, Placed][] } {
  const seed = graph.nodes.find((node) => node.id === graph.seedId);
  const others = graph.nodes
    .filter((node) => node.id !== graph.seedId)
    .sort((a, b) => a.communityId - b.communityId || b.pagerank - a.pagerank);
  const inner = Math.min(9, Math.ceil(others.length * 0.42));
  const labelled = new Set([...others].sort((a, b) => b.pagerank - a.pagerank).slice(0, 6).map((node) => node.id));

  const placed: Placed[] = [];
  if (seed) placed.push({ id: seed.id, title: seed.title, x: 50, y: 50, r: 4.2, community: 0, isSeed: true, label: true });
  others.forEach((node, index) => {
    const ring = index < inner ? 0 : 1;
    const count = ring === 0 ? inner : others.length - inner;
    const slot = ring === 0 ? index : index - inner;
    const angle = (slot / Math.max(count, 1)) * Math.PI * 2 + (ring === 0 ? -Math.PI / 2 : -Math.PI / 2 + 0.28);
    const radius = ring === 0 ? 22 : 38;
    placed.push({
      id: node.id,
      title: node.title,
      x: 50 + Math.cos(angle) * radius,
      y: 50 + Math.sin(angle) * radius * 0.92,
      r: 1.6 + Math.min(1, node.pagerank * 9) * 1.7,
      community: node.communityId,
      isSeed: false,
      label: labelled.has(node.id),
    });
  });

  const byId = new Map(placed.map((node) => [node.id, node]));
  const edges = graph.edges
    .map((edge) => [byId.get(edge.source), byId.get(edge.target)] as const)
    .filter((pair): pair is [Placed, Placed] => Boolean(pair[0] && pair[1]));
  return { nodes: placed, edges };
}

export function HeroGraph({ topic, streak, disabled = false, onOpen }: HeroGraphProps) {
  const [graph, setGraph] = useState<ExploreGraphData | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setGraph(null);
    fetch(`/api/explore/${encodeURIComponent(topic.slug)}`, { signal: controller.signal })
      .then((response) => (response.ok ? response.json() as Promise<ExploreGraphData> : null))
      .then((data) => { if (data && Array.isArray(data.nodes)) setGraph(data); })
      .catch(() => undefined);
    return () => controller.abort();
  }, [topic.slug]);

  const layout = useMemo(() => (graph ? place(graph) : null), [graph]);
  const communityColor = (community: number) => PALETTE[Math.abs(community) % PALETTE.length];

  return (
    <button
      type="button"
      className="hero-card"
      disabled={disabled}
      onClick={() => onOpen(topic.slug)}
      aria-label={`Open today's rabbit hole: ${topic.title}`}
    >
      <span className="hero-card-head">
        <span className="eyebrow text-lime">Today&apos;s rabbit hole</span>
        {streak >= 2 && <span className="hero-streak">{streak}-day streak</span>}
      </span>

      <span className="hero-plot" aria-hidden="true">
        <svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet">
          <g className="hero-ring">
            <circle cx="50" cy="50" r="22" />
            <circle cx="50" cy="50" r="38" />
          </g>
          {layout && (
            <>
              <g className="hero-edges">
                {layout.edges.map(([from, to], index) => (
                  <line key={index} x1={from.x} y1={from.y} x2={to.x} y2={to.y} />
                ))}
              </g>
              {layout.nodes.map((node, index) => (
                <g key={node.id} className={node.isSeed ? 'hero-seed' : 'hero-node'} style={{ animationDelay: `${(index % 9) * 0.45}s` }}>
                  <circle cx={node.x} cy={node.y} r={node.r} style={{ fill: node.isSeed ? token('coral') : communityColor(node.community) }} />
                  {node.label && (
                    <text x={node.x} y={node.y + (node.isSeed ? -6.4 : node.y < 50 ? -3.4 : 5.8)} textAnchor="middle">
                      {node.title.length > 20 ? `${node.title.slice(0, 19)}…` : node.title}
                    </text>
                  )}
                </g>
              ))}
            </>
          )}
        </svg>
        {!layout && <span className="hero-skeleton skeleton" />}
      </span>

      <span className="hero-card-body">
        <span className="hero-title">{topic.title}</span>
        <span className="hero-desc">{topic.description}</span>
        <span className="hero-cta">
          Open this map <span aria-hidden="true">↗</span>
        </span>
        <span className="hero-note">{streak >= 2 ? 'Come back tomorrow to keep the streak going.' : 'A new curated topic every day.'}</span>
      </span>
    </button>
  );
}
