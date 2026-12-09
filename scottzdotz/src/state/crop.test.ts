import { describe, expect, it } from 'vitest';
import { fitRatio, FULL, MIN, resize } from './crop';

const close = (a: number, b: number) => expect(a).toBeCloseTo(b, 6);

describe('crop math', () => {
  it('fitRatio picks the largest centred rect', () => {
    const c = fitRatio(0.5, FULL);
    close(c.w, 0.5);
    close(c.h, 1);
    close(c.x, 0.25);
    const wide = fitRatio(2, FULL);
    close(wide.w, 1);
    close(wide.h, 0.5);
    close(wide.y, 0.25);
  });

  it('fitRatio stays inside the image near an edge', () => {
    const c = fitRatio(1, { x: 0.9, y: 0, w: 0.1, h: 0.1 });
    expect(c.x).toBeGreaterThanOrEqual(0);
    expect(c.x + c.w).toBeLessThanOrEqual(1 + 1e-9);
  });

  it('resizing a corner keeps the opposite corner fixed', () => {
    const start = { x: 0.2, y: 0.2, w: 0.5, h: 0.5 };
    const se = resize(start, 'se', 0.1, -0.1, null);
    expect(se).toEqual({ x: 0.2, y: 0.2, w: 0.6, h: 0.4 });
    const nw = resize(start, 'nw', 0.1, 0.1, null);
    close(nw.x, 0.3);
    close(nw.x + nw.w, 0.7);
    close(nw.y + nw.h, 0.7);
  });

  it('resize clamps to the image and a minimum size', () => {
    const big = resize({ x: 0.5, y: 0.5, w: 0.2, h: 0.2 }, 'se', 5, 5, null);
    close(big.x + big.w, 1);
    close(big.y + big.h, 1);
    const tiny = resize({ x: 0.5, y: 0.5, w: 0.2, h: 0.2 }, 'se', -5, -5, null);
    close(tiny.w, MIN);
    close(tiny.h, MIN);
  });

  it('resize honours a locked ratio without leaving the image', () => {
    const c = resize({ x: 0.1, y: 0.1, w: 0.2, h: 0.2 }, 'se', 0.5, 0.1, 1);
    close(c.w / c.h, 1);
    const edge = resize({ x: 0.6, y: 0.1, w: 0.2, h: 0.2 }, 'se', 0.9, 0.9, 1);
    close(edge.w / edge.h, 1);
    expect(edge.x + edge.w).toBeLessThanOrEqual(1 + 1e-9);
    expect(edge.y + edge.h).toBeLessThanOrEqual(1 + 1e-9);
  });
});
