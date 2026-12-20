/**
 * Small colour helpers for places CSS can't reach (Sigma's WebGL renderer,
 * generated images). Shades are built in OKLCH so a ramp keeps one hue while
 * only lightness and chroma change.
 */

type Rgb = [number, number, number];

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

function linearToSrgb(value: number): number {
  const v = clamp01(value);
  return v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
}

function srgbToLinear(value: number): number {
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function toHex([r, g, b]: Rgb): string {
  return `#${[r, g, b].map((channel) => Math.round(clamp01(channel) * 255).toString(16).padStart(2, '0')).join('')}`;
}

function parseHex(hex: string): Rgb {
  const value = hex.replace('#', '');
  const full = value.length === 3 ? value.split('').map((char) => char + char).join('') : value;
  const int = Number.parseInt(full, 16);
  return [((int >> 16) & 255) / 255, ((int >> 8) & 255) / 255, (int & 255) / 255];
}

/** Converts OKLCH (L 0–1, C ≈ 0–0.37, H in degrees) to an sRGB hex string. */
export function oklch(lightness: number, chroma: number, hue: number): string {
  const h = (hue * Math.PI) / 180;
  const a = chroma * Math.cos(h);
  const b = chroma * Math.sin(h);

  const l_ = lightness + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = lightness - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = lightness - 0.0894841775 * a - 1.291485548 * b;
  const l = l_ ** 3;
  const m = m_ ** 3;
  const s = s_ ** 3;

  return toHex([
    linearToSrgb(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    linearToSrgb(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    linearToSrgb(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ]);
}

/**
 * Composites `foreground` at `alpha` over an opaque `background` and returns
 * the flat result. Drawing many overlapping items with a pre-mixed opaque
 * colour makes them fade as one group instead of stacking darker where they
 * overlap.
 */
export function mixOver(background: string, foreground: string, alpha: number): string {
  const bg = parseHex(background).map(srgbToLinear);
  const fg = parseHex(foreground).map(srgbToLinear);
  const t = clamp01(alpha);
  return toHex(bg.map((channel, index) => linearToSrgb(channel + (fg[index] - channel) * t)) as Rgb);
}
