import { ImageResponse } from 'next/og';
import { oklch } from '@/lib/color';

export const dynamic = 'force-static';

const SIZES = ['180', '192', '512', 'maskable-512'] as const;

export function generateStaticParams() {
  return SIZES.map((size) => ({ size }));
}

const BG = oklch(0.195, 0.012, 150);
const LIME = oklch(0.92, 0.15, 122);
const TEAL = oklch(0.78, 0.08, 182);
const CORAL = oklch(0.72, 0.14, 35);

/** Static PNG app icons, rendered once at build time (no runtime cost). */
export async function GET(_request: Request, { params }: { params: Promise<{ size: string }> }) {
  const { size: raw } = await params;
  if (!SIZES.includes(raw as (typeof SIZES)[number])) return new Response('Not found', { status: 404 });

  const maskable = raw.startsWith('maskable');
  const px = Number.parseInt(raw.replace('maskable-', ''), 10);
  // Maskable icons keep their artwork inside the central safe zone (~80%).
  const art = maskable ? px * 0.56 : px * 0.7;
  const nodes = [
    { x: 50, y: 50, r: 14, fill: CORAL },
    { x: 18, y: 26, r: 9, fill: TEAL },
    { x: 84, y: 30, r: 9, fill: TEAL },
    { x: 24, y: 82, r: 9, fill: LIME },
    { x: 80, y: 80, r: 9, fill: LIME },
  ];

  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: BG, borderRadius: maskable ? 0 : px * 0.22 }}>
        <svg width={art} height={art} viewBox="0 0 100 100">
          {nodes.slice(1).map((node, index) => (
            <line key={index} x1={50} y1={50} x2={node.x} y2={node.y} stroke={oklch(0.6, 0.014, 150)} strokeWidth={3} />
          ))}
          {nodes.map((node, index) => (
            <circle key={index} cx={node.x} cy={node.y} r={node.r} fill={node.fill} />
          ))}
        </svg>
      </div>
    ),
    { width: px, height: px, headers: { 'Cache-Control': 'public, max-age=31536000, immutable' } },
  );
}
