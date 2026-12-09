import type { GridType, Rect } from './types';

/** Distance to the nearest neighbor, as a multiple of spacing. */
const NEIGHBOR_FACTOR: Record<GridType, number> = { square: 1, diagonal: Math.SQRT2, staggered: 1 };
/** Grid points per spacing² of area. */
export const DENSITY: Record<GridType, number> = { square: 1, diagonal: 0.5, staggered: 2 / Math.sqrt(3) };

export const neighborDistance = (spacing: number, grid: GridType): number => spacing * NEIGHBOR_FACTOR[grid];

const rowStep = (spacing: number, grid: GridType) => (grid === 'staggered' ? (spacing * Math.sqrt(3)) / 2 : spacing);
const rowOffset = (row: number, spacing: number, grid: GridType) =>
  grid === 'staggered' && Math.abs(row % 2) === 1 ? spacing / 2 : 0;

export interface GridParams {
  region: Rect;
  spacing: number;
  grid: GridType;
  rotationDeg: number;
  /** Keep points this far inside the region edges. */
  inset: number;
}

export interface GridPoints {
  count: number;
  x: Float32Array;
  y: Float32Array;
}

/** Lattice centered on the region, rotated about its center, clipped to the inset region. */
export function makeGrid({ region, spacing, grid, rotationDeg, inset }: GridParams): GridPoints {
  const minX = region.x + inset;
  const minY = region.y + inset;
  const maxX = region.x + region.w - inset;
  const maxY = region.y + region.h - inset;
  if (spacing <= 0 || maxX < minX || maxY < minY) return { count: 0, x: new Float32Array(0), y: new Float32Array(0) };

  const cx = region.x + region.w / 2;
  const cy = region.y + region.h / 2;
  const rad = (rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const reach = Math.hypot(region.w, region.h) / 2 + spacing;
  const rows = Math.ceil(reach / rowStep(spacing, grid));
  const cols = Math.ceil(reach / spacing) + 1;

  const xs: number[] = [];
  const ys: number[] = [];
  for (let r = -rows; r <= rows; r++) {
    const v = r * rowStep(spacing, grid);
    const offset = rowOffset(r, spacing, grid);
    for (let c = -cols; c <= cols; c++) {
      if (grid === 'diagonal' && Math.abs(c + r) % 2 === 1) continue;
      const u = c * spacing + offset;
      const x = cx + u * cos - v * sin;
      const y = cy + u * sin + v * cos;
      if (x < minX || x > maxX || y < minY || y > maxY) continue;
      xs.push(x);
      ys.push(y);
    }
  }
  return { count: xs.length, x: Float32Array.from(xs), y: Float32Array.from(ys) };
}
