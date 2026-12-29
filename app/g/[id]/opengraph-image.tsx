import { ImageResponse } from 'next/og';
import { decodeSharedGraph } from '@/lib/shareGraph';
import { SHARE_ID_PATTERN, loadSharedGraph } from '@/lib/sharedGraphStore';
import { getCommunityColor } from '@/lib/graphAnalysis';
import { mixOver, oklch } from '@/lib/color';
import type { CrawlResult } from '@/types/graph';

export const alt = 'An interactive map of connected Wikipedia pages';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

const BG = oklch(0.185, 0.012, 150);
const PAPER = oklch(0.95, 0.01, 150);
const MUTED = oklch(0.78, 0.014, 150);
const LIME = oklch(0.92, 0.15, 122);
const TEAL = oklch(0.78, 0.08, 182);
const CORAL = oklch(0.72, 0.14, 35);
// Edges are pre-mixed with the background (opaque) so crossings never stack darker.
const EDGE = mixOver(BG, oklch(0.7, 0.014, 150), 0.38);

const PLOT = { x: 640, y: 40, width: 520, height: 550 };
const MAX_NODES = 140;
const MAX_EDGES = 420;
// Immutable content, so the CDN can keep it forever and the function almost never runs.
const IMAGE_HEADERS = { 'Cache-Control': 'public, max-age=31536000, s-maxage=31536000, immutable' };

function quantile(sorted: number[], q: number): number {
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(q * (sorted.length - 1))))];
}

function layout(graph: CrawlResult) {
  const nodes = [...graph.nodes].sort((a, b) => b.pagerank - a.pagerank).slice(0, MAX_NODES);
  const raw = nodes.map((node, index) => {
    const saved = graph.positions[node.id];
    if (saved) return { node, x: saved.x, y: saved.y };
    const angle = (index / nodes.length) * Math.PI * 2;
    return { node, x: Math.cos(angle), y: Math.sin(angle) };
  });
  const xs = raw.map((p) => p.x).sort((a, b) => a - b);
  const ys = raw.map((p) => p.y).sort((a, b) => a - b);
  // Quantile clamp so a few far-flung outliers don't squash everything else.
  const [minX, maxX, minY, maxY] = [quantile(xs, 0.03), quantile(xs, 0.97), quantile(ys, 0.03), quantile(ys, 0.97)];
  const spanX = Math.max(maxX - minX, 1e-6);
  const spanY = Math.max(maxY - minY, 1e-6);
  const scale = Math.min(PLOT.width / spanX, PLOT.height / spanY) * 0.92;
  const offsetX = PLOT.x + (PLOT.width - spanX * scale) / 2;
  const offsetY = PLOT.y + (PLOT.height - spanY * scale) / 2;
  const place = (p: { x: number; y: number }) => ({
    x: Math.min(PLOT.x + PLOT.width, Math.max(PLOT.x, offsetX + (p.x - minX) * scale)),
    y: Math.min(PLOT.y + PLOT.height, Math.max(PLOT.y, offsetY + (p.y - minY) * scale)),
  });
  const points = new Map(raw.map((p) => [p.node.id, { ...place(p), node: p.node }]));
  const edges = graph.edges
    .filter((edge) => points.has(edge.source) && points.has(edge.target))
    .slice(0, MAX_EDGES)
    .map((edge) => ({ from: points.get(edge.source)!, to: points.get(edge.target)! }));
  return { points: [...points.values()], edges };
}

function fallbackImage() {
  return new ImageResponse(
    <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: 72, background: BG, color: PAPER, fontFamily: 'Arial, sans-serif' }}>
      <div style={{ color: TEAL, fontFamily: 'monospace', fontSize: 22, letterSpacing: 2 }}>WIKIPEDIA, MAPPED</div>
      <div style={{ marginTop: 28, fontSize: 72, fontWeight: 600, lineHeight: 1.05 }}>A shared WikiCrawl map</div>
    </div>,
    { ...size, headers: { 'Cache-Control': 'public, max-age=300, s-maxage=300' } },
  );
}

/** Never throws: any problem simply means "use the generic card". */
async function loadGraph(id: string): Promise<CrawlResult | null> {
  try {
    const stored = SHARE_ID_PATTERN.test(id) ? await loadSharedGraph(id) : null;
    return stored ? (await decodeSharedGraph(stored.encoded)).graph : null;
  } catch {
    return null;
  }
}

export default async function SharedGraphImage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const graph = await loadGraph(id);
  if (!graph) return fallbackImage();

  const { points, edges } = layout(graph);
  const communityCount = Math.max(graph.communities.length, 1);
  const title = graph.seedId.length > 44 ? `${graph.seedId.slice(0, 43)}…` : graph.seedId;

  return new ImageResponse(
      <div style={{ width: '100%', height: '100%', display: 'flex', position: 'relative', background: BG, color: PAPER, fontFamily: 'Arial, sans-serif' }}>
        <svg width={size.width} height={size.height} viewBox={`0 0 ${size.width} ${size.height}`} style={{ position: 'absolute', left: 0, top: 0 }}>
          {edges.map((edge, index) => (
            <line key={index} x1={edge.from.x} y1={edge.from.y} x2={edge.to.x} y2={edge.to.y} stroke={EDGE} strokeWidth={1.2} />
          ))}
          {points.map((point) => {
            const isSeed = point.node.id === graph.seedId;
            const radius = isSeed ? 13 : 3.5 + Math.min(1, point.node.pagerank * 10) * 6;
            return <circle key={point.node.id} cx={point.x} cy={point.y} r={radius} fill={isSeed ? CORAL : getCommunityColor(point.node.communityId, communityCount)} />;
          })}
        </svg>
        <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', width: 560, padding: '56px 0 56px 64px' }}>
          <div style={{ color: TEAL, fontFamily: 'monospace', fontSize: 22, letterSpacing: 2 }}>WIKIPEDIA, MAPPED</div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <div style={{ fontSize: title.length > 24 ? 60 : 78, fontWeight: 600, lineHeight: 1.06 }}>{title}</div>
            <div style={{ marginTop: 22, color: MUTED, fontSize: 28, lineHeight: 1.4 }}>
              {`${graph.nodes.length} pages · ${graph.edges.length} connections`}
            </div>
          </div>
          <div style={{ display: 'flex', color: LIME, fontFamily: 'monospace', fontSize: 20 }}>WIKICRAWL · EXPLORE THIS MAP</div>
        </div>
      </div>,
      { ...size, headers: IMAGE_HEADERS },
    );
}
