import { DENSITY, neighborDistance } from './grid';
import type { GridType, SizeMode, SizeSteps } from './types';

/** Dots never quite touch their nearest neighbor. */
export const MAX_NEIGHBOR_FILL = 0.995;
export const MIN_SPACING_MM = 0.5;

export interface SizeParams {
  sizeMode: SizeMode;
  sizeSteps: SizeSteps;
  discreteLevels: number;
  minDiameter: number;
  maxDiameter: number;
  threshold: number;
  neighborDistance: number;
}

/** Snap a 0–1 tone to N levels (never to zero). */
export const snapToLevels = (tone: number, levels: number): number => {
  const n = Math.max(2, Math.round(levels));
  return Math.max(1, Math.round(tone * n)) / n;
};

/** Diameter for a tone in 0–1; 0 means no dot. Variable size interpolates area, not diameter. */
export function dotDiameter(tone: number, p: SizeParams): number {
  const t = Math.max(0, Math.min(1, tone));
  const max = Math.min(p.maxDiameter, p.neighborDistance * MAX_NEIGHBOR_FILL);
  const min = Math.min(p.minDiameter, max);
  if (p.sizeMode === 'fixed') return t >= Math.max(p.threshold, 0.5) ? max : 0;
  if (t < p.threshold || t <= 0) return 0;
  const s = p.sizeSteps === 'discrete' ? snapToLevels(t, p.discreteLevels) : t;
  return Math.sqrt(min * min + (max * max - min * min) * s);
}

/** Inset per side, in multiples of spacing, from keeping whole dots inside the region. */
const insetFactor = (grid: GridType, maxRatio: number) =>
  Math.min(maxRatio, MAX_NEIGHBOR_FILL) * neighborDistance(1, grid);

/** Expected grid points for a region, accounting for the edge inset. */
export function estimateDotCount(w: number, h: number, spacing: number, grid: GridType, maxRatio: number): number {
  if (spacing <= 0) return 0;
  const k = insetFactor(grid, maxRatio) * spacing;
  return (Math.max(0, w - k) * Math.max(0, h - k) * DENSITY[grid]) / (spacing * spacing);
}

/** Spacing that puts about `target` grid points in a w×h region. */
export function solveSpacing(w: number, h: number, target: number, grid: GridType, maxRatio: number): number {
  const density = DENSITY[grid];
  const k = insetFactor(grid, maxRatio);
  const t = Math.max(1, target);
  let s = Math.sqrt((w * h * density) / t);
  // The inset shrinks the usable area as spacing grows; a few fixed-point steps converge.
  for (let i = 0; i < 8; i++) {
    const area = Math.max(1e-6, w - k * s) * Math.max(1e-6, h - k * s);
    s = Math.sqrt((area * density) / t);
  }
  return Math.max(MIN_SPACING_MM, s);
}
