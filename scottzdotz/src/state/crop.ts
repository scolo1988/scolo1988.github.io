import type { Crop } from './image';

export const FULL: Crop = { x: 0, y: 0, w: 1, h: 1 };
export const MIN = 0.05;
export type Corner = 'nw' | 'ne' | 'sw' | 'se';

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Largest crop of `ratio` (w/h in fraction units) centred on `around`. */
export function fitRatio(ratio: number, around: Crop): Crop {
  let w = 1;
  let h = w / ratio;
  if (h > 1) {
    h = 1;
    w = ratio;
  }
  const cx = around.x + around.w / 2;
  const cy = around.y + around.h / 2;
  return { x: clamp(cx - w / 2, 0, 1 - w), y: clamp(cy - h / 2, 0, 1 - h), w, h };
}

export function resize(c: Crop, corner: Corner, dx: number, dy: number, ratio: number | null): Crop {
  const sx = corner.includes('w') ? -1 : 1;
  const sy = corner.includes('n') ? -1 : 1;
  // The opposite corner stays put.
  const ax = sx > 0 ? c.x : c.x + c.w;
  const ay = sy > 0 ? c.y : c.y + c.h;
  const maxW = sx > 0 ? 1 - ax : ax;
  const maxH = sy > 0 ? 1 - ay : ay;
  let w = clamp(c.w + sx * dx, MIN, maxW);
  let h = clamp(c.h + sy * dy, MIN, maxH);
  if (ratio) {
    if (w / h > ratio) h = w / ratio;
    else w = h * ratio;
    if (w > maxW) [w, h] = [maxW, maxW / ratio];
    if (h > maxH) [w, h] = [maxH * ratio, maxH];
  }
  return { x: sx > 0 ? ax : ax - w, y: sy > 0 ? ay : ay - h, w, h };
}
