import { hexToOklab, labDist2, oklabToRgb, rgbToHex, rgbToOklab, type Lab } from './color';
import type { PaletteEntry, RGBAImage } from './types';

const BITS = 5;
const SHIFT = 8 - BITS;
const MAX_ITERATIONS = 40;

export interface WeightedLab {
  lab: Lab;
  weight: number;
}

/** Bin opaque pixels into 5-bit-per-channel buckets; each bucket keeps its mean color and pixel count. */
export function binPixels(img: RGBAImage, minAlpha = 128): WeightedLab[] {
  const bins = new Map<number, { r: number; g: number; b: number; n: number }>();
  const { data } = img;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < minAlpha) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const key = ((r >> SHIFT) << (2 * BITS)) | ((g >> SHIFT) << BITS) | (b >> SHIFT);
    const bin = bins.get(key);
    if (bin) {
      bin.r += r;
      bin.g += g;
      bin.b += b;
      bin.n += 1;
    } else {
      bins.set(key, { r, g, b, n: 1 });
    }
  }
  // Sorting by key makes the result independent of pixel order.
  return [...bins.entries()]
    .sort((p, q) => p[0] - q[0])
    .map(([, v]) => ({ lab: rgbToOklab(v.r / v.n, v.g / v.n, v.b / v.n), weight: v.n }));
}

export function nearestIndex(lab: Lab, centers: Lab[]): number {
  let best = -1;
  let bestD = Infinity;
  for (let i = 0; i < centers.length; i++) {
    const d = labDist2(lab, centers[i]);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

/** Deterministic weighted k-means++ seeding: start at the heaviest bin, then take the farthest-weighted point. */
export function seedCenters(points: WeightedLab[], k: number): Lab[] {
  let first = 0;
  for (let i = 1; i < points.length; i++) if (points[i].weight > points[first].weight) first = i;
  const centers = [points[first].lab];
  const dist = points.map((p) => labDist2(p.lab, centers[0]));
  while (centers.length < k) {
    let pick = -1;
    let bestScore = 0;
    for (let i = 0; i < points.length; i++) {
      const score = points[i].weight * dist[i];
      if (score > bestScore) {
        bestScore = score;
        pick = i;
      }
    }
    if (pick < 0) break;
    const c = points[pick].lab;
    centers.push(c);
    for (let i = 0; i < points.length; i++) dist[i] = Math.min(dist[i], labDist2(points[i].lab, c));
  }
  return centers;
}

export function kmeans(points: WeightedLab[], k: number): Lab[] {
  if (points.length === 0 || k <= 0) return [];
  let centers = seedCenters(points, Math.min(k, points.length));
  const assignment = new Int32Array(points.length);
  for (let iter = 0; iter < MAX_ITERATIONS; iter++) {
    let reassigned = iter === 0;
    for (let i = 0; i < points.length; i++) {
      const c = nearestIndex(points[i].lab, centers);
      if (c !== assignment[i]) {
        assignment[i] = c;
        reassigned = true;
      }
    }
    const acc = centers.map(() => ({ L: 0, a: 0, b: 0, w: 0 }));
    for (let i = 0; i < points.length; i++) {
      const s = acc[assignment[i]];
      const { lab, weight } = points[i];
      s.L += lab.L * weight;
      s.a += lab.a * weight;
      s.b += lab.b * weight;
      s.w += weight;
    }
    const next = acc.filter((s) => s.w > 0).map((s) => ({ L: s.L / s.w, a: s.a / s.w, b: s.b / s.w }));
    const moved = next.length !== centers.length || next.some((c, i) => labDist2(c, centers[i]) > 1e-10);
    centers = next;
    if (!reassigned && !moved) break;
  }
  return centers.sort((p, q) => q.L - p.L || q.a - p.a || q.b - p.b);
}

/** Extract an n-color palette as hex strings, lightest first. */
export function extractPalette(img: RGBAImage, n: number): string[] {
  return kmeans(binPixels(img), n).map((lab) => rgbToHex(oklabToRgb(lab)));
}

export const buildPalette = (extracted: string[], overrides: Record<number, string>): PaletteEntry[] =>
  extracted.map((hex, id) => ({ id, extracted: hex, color: overrides[id] ?? hex }));

/** Dots are matched against the extracted colors, so overrides only recolor. */
export const paletteLabs = (palette: PaletteEntry[]): Lab[] => palette.map((p) => hexToOklab(p.extracted));

export function withOverride(
  overrides: Record<number, string>,
  id: number,
  color: string | null,
): Record<number, string> {
  const next = { ...overrides };
  if (color === null) delete next[id];
  else next[id] = color.toLowerCase();
  return next;
}
