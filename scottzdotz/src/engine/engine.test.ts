import { describe, expect, it } from 'vitest';
import { hexToOklab, hexToRgb } from './color';
import { fmt } from './format';
import { makeGrid } from './grid';
import { createCache, generate } from './generate';
import { computeLayout } from './layout';
import { binPixels, extractPalette, kmeans } from './palette';
import { bestTiling, tileLayout, tilesAlong } from './pdf/tiling';
import { PdfPage, PT_PER_MM, writePdf } from './pdf/writer';
import { buildPdfPages, DEFAULT_PDF_OPTIONS } from './pdf/pages';
import { computeStats } from './stats';
import { crc32, injectPhys, physChunk, pngSize } from './png-dpi';
import { dotDiameter, estimateDotCount, snapToLevels, solveSpacing, type SizeParams } from './sizing';
import type { GridType, RGBAImage } from './types';
import { DEFAULT_SETTINGS, sanitizeSettings } from '../state/settings';
import { historyReducer, initHistory } from '../state/history';

const region = { x: 0, y: 0, w: 100, h: 100 };

/** Deterministic test image: horizontal hue ramp over a vertical lightness ramp. */
function testImage(w = 64, h = 48): RGBAImage {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      data[i] = Math.round((x / (w - 1)) * 255);
      data[i + 1] = Math.round((y / (h - 1)) * 255);
      data[i + 2] = Math.round(((x + y) / (w + h - 2)) * 255);
      data[i + 3] = 255;
    }
  return { width: w, height: h, data };
}

describe('grid', () => {
  it('counts points per grid type in a 100 mm square at 10 mm spacing', () => {
    const count = (grid: GridType) => makeGrid({ region, spacing: 10, grid, rotationDeg: 0, inset: 0 }).count;
    expect(count('square')).toBe(121); // 11 × 11
    expect(count('diagonal')).toBe(61); // checkerboard of 11 × 11, center included
    expect(count('staggered')).toBe(115); // 5 even rows × 11 + 6 odd rows × 10
  });

  it('respects the inset', () => {
    const g = makeGrid({ region, spacing: 10, grid: 'square', rotationDeg: 0, inset: 5 });
    expect(g.count).toBe(81); // edges at 0 and 100 drop out
    for (let i = 0; i < g.count; i++) {
      expect(g.x[i]).toBeGreaterThanOrEqual(5);
      expect(g.x[i]).toBeLessThanOrEqual(95);
    }
  });

  it('keeps density under rotation', () => {
    const flat = makeGrid({ region, spacing: 2, grid: 'square', rotationDeg: 0, inset: 0 }).count;
    const turned = makeGrid({ region, spacing: 2, grid: 'square', rotationDeg: 45, inset: 0 }).count;
    expect(Math.abs(turned - flat) / flat).toBeLessThan(0.05);
  });

  it('returns nothing when the inset swallows the region', () => {
    expect(makeGrid({ region, spacing: 10, grid: 'square', rotationDeg: 0, inset: 60 }).count).toBe(0);
  });
});

describe('spacing solver', () => {
  const grids: GridType[] = ['square', 'diagonal', 'staggered'];
  for (const grid of grids) {
    for (const targetDotCount of [2_500, 10_000, 35_000, 100_000]) {
      it(`${grid}: actual grid within ±5% of ${targetDotCount}`, () => {
        const ratio = DEFAULT_SETTINGS.dots.maxDiameterRatio;
        const s = solveSpacing(600, 800, targetDotCount, grid, ratio);
        const neighbor = grid === 'diagonal' ? s * Math.SQRT2 : s;
        for (const rotationDeg of [0, 45]) {
          const n = makeGrid({
            region: { x: 0, y: 0, w: 600, h: 800 },
            spacing: s,
            grid,
            rotationDeg,
            inset: (Math.min(ratio, 0.995) * neighbor) / 2,
          }).count;
          expect(Math.abs(n - targetDotCount) / targetDotCount).toBeLessThan(0.05);
        }
      });
    }
  }

  it('estimate and solver agree', () => {
    const s = solveSpacing(300, 400, 12_000, 'staggered', 0.9);
    expect(estimateDotCount(300, 400, s, 'staggered', 0.9)).toBeCloseTo(12_000, -1);
  });

  it('never goes below 0.5 mm', () => {
    expect(solveSpacing(10, 10, 150_000, 'square', 0.9)).toBe(0.5);
  });
});

describe('dot sizing', () => {
  const base: SizeParams = {
    sizeMode: 'variable',
    sizeSteps: 'continuous',
    discreteLevels: 6,
    minDiameter: 0.2,
    maxDiameter: 4,
    threshold: 0.03,
    neighborDistance: 5,
  };

  it('gives no dot for zero or sub-threshold tone', () => {
    expect(dotDiameter(0, base)).toBe(0);
    expect(dotDiameter(0.02, base)).toBe(0);
    expect(dotDiameter(-1, base)).toBe(0);
  });

  it('reaches max diameter at full tone and interpolates area', () => {
    expect(dotDiameter(1, base)).toBeCloseTo(4);
    expect(dotDiameter(2, base)).toBeCloseTo(4); // clamped
    const half = dotDiameter(0.5, base);
    expect(half * half).toBeCloseTo(0.2 ** 2 + (16 - 0.2 ** 2) * 0.5);
  });

  it('caps the max so neighbors never touch', () => {
    expect(dotDiameter(1, { ...base, maxDiameter: 10 })).toBeCloseTo(5 * 0.995);
  });

  it('clamps min to max', () => {
    expect(dotDiameter(0.04, { ...base, minDiameter: 9 })).toBeCloseTo(4);
  });

  it('fixed mode is all-or-nothing at max(threshold, 0.5)', () => {
    const fixed = { ...base, sizeMode: 'fixed' as const };
    expect(dotDiameter(0.49, fixed)).toBe(0);
    expect(dotDiameter(0.5, fixed)).toBeCloseTo(4);
    expect(dotDiameter(0.6, { ...fixed, threshold: 0.7 })).toBe(0);
  });

  it('discrete mode snaps to N levels and never to zero', () => {
    expect(snapToLevels(0.01, 4)).toBe(0.25);
    expect(snapToLevels(0.6, 4)).toBe(0.5);
    expect(snapToLevels(1, 4)).toBe(1);
    const sizes = new Set<number>();
    for (let t = 0.05; t <= 1; t += 0.01) sizes.add(Number(dotDiameter(t, { ...base, sizeSteps: 'discrete', discreteLevels: 4 }).toFixed(6)));
    expect(sizes.size).toBe(4);
  });
});

describe('palette', () => {
  it('is deterministic and independent of pixel order', () => {
    const img = testImage();
    const a = extractPalette(img, 8);
    const b = extractPalette(img, 8);
    expect(a).toEqual(b);
    expect(a).toHaveLength(8);

    const px = img.data.length / 4;
    const reversed = new Uint8ClampedArray(img.data.length);
    for (let i = 0; i < px; i++) reversed.set(img.data.subarray(i * 4, i * 4 + 4), (px - 1 - i) * 4);
    expect(extractPalette({ ...img, data: reversed }, 8)).toEqual(a);
  });

  it('sorts lightest first and caps at the number of distinct bins', () => {
    const two: RGBAImage = { width: 2, height: 1, data: new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255]) };
    expect(extractPalette(two, 4)).toEqual(['#ffffff', '#000000']);
    expect(kmeans(binPixels(two), 0)).toEqual([]);
  });
});

describe('generate', () => {
  it('produces matching typed arrays and stays deterministic', () => {
    const img = testImage();
    const settings = { ...DEFAULT_SETTINGS, canvas: { ...DEFAULT_SETTINGS.canvas, widthMm: 160, heightMm: 120 } };
    const a = generate(settings, img, 'k', createCache());
    const b = generate(settings, img, 'k', createCache());
    expect(a.dots.count).toBeGreaterThan(0);
    expect(a.dots.x).toHaveLength(a.dots.count);
    expect(a.dots.paletteId.every((p) => p === -1)).toBe(true);
    expect(Array.from(a.dots.d)).toEqual(Array.from(b.dots.d));
  });

  it('assigns palette slots in color mode', () => {
    const img = testImage();
    const settings = {
      ...DEFAULT_SETTINGS,
      canvas: { ...DEFAULT_SETTINGS.canvas, widthMm: 160, heightMm: 120 },
      color: { ...DEFAULT_SETTINGS.color, mode: 8 as const },
    };
    const art = generate(settings, img, 'k');
    expect(art.palette).toHaveLength(8);
    const stats = computeStats(art);
    expect(stats.perColor.reduce((n, c) => n + c.count, 0)).toBe(art.dots.count);
  });

  it('fit layout contains the whole image', () => {
    const l = computeLayout({ ...DEFAULT_SETTINGS.canvas, widthMm: 200, heightMm: 100, fit: 'fit' }, 100, 100);
    expect(l.image).toEqual({ x: 50, y: 0, w: 100, h: 100 });
  });
});

describe('pdf tiling', () => {
  it('counts tiles with overlap', () => {
    expect(tilesAlong(100, 195.9, 10)).toBe(1);
    expect(tilesAlong(600, 195.9, 10)).toBe(Math.ceil(590 / 185.9));
  });

  it('picks the orientation with fewer pages and covers the artwork exactly', () => {
    const t = bestTiling(600, 800, 'letter', 10, 10);
    expect(t.tiles).toHaveLength(15); // landscape 3 × 5 beats portrait 4 × 4
    expect(t.pageWidthMm).toBeCloseTo(279.4);
    const last = t.tiles[t.tiles.length - 1];
    expect(last.x + last.w).toBeCloseTo(600);
    expect(last.y + last.h).toBeCloseTo(800);
    for (const tile of t.tiles) {
      expect(tile.w).toBeLessThanOrEqual(t.pageWidthMm - 20 + 1e-9);
      expect(tile.h).toBeLessThanOrEqual(t.pageHeightMm - 20 + 1e-9);
    }
  });

  it('neighbors share exactly the overlap', () => {
    const t = tileLayout(500, 300, 210, 297, 10, 12);
    expect(t.tiles[1].x - (t.tiles[0].x + t.tiles[0].w)).toBeCloseTo(-12);
  });
});

describe('pdf writer', () => {
  it('maps millimetres to points so a 20 mm bar is 20 mm', async () => {
    expect(20 * PT_PER_MM).toBeCloseTo(56.693, 3);
    const page = new PdfPage(215.9, 279.4);
    page.line(0, 0, 20, 0);
    const bytes = await writePdf([{ widthMm: 215.9, heightMm: 279.4, content: page.toString() }], {
      title: 't',
      compress: false,
    });
    const text = new TextDecoder('latin1').decode(bytes);
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text).toContain('/MediaBox [0 0 612 792]');
    expect(text).toContain('2.835 0 0 -2.835 0 792 cm');
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
    const xrefAt = Number(text.match(/startxref\n(\d+)/)![1]);
    expect(text.slice(xrefAt, xrefAt + 4)).toBe('xref');
  });

  it('builds the page list from options', () => {
    const img = testImage();
    const art = generate({ ...DEFAULT_SETTINGS, color: { ...DEFAULT_SETTINGS.color, mode: 4 } }, img, 'k');
    const stats = computeStats(art);
    const tiles = bestTiling(art.layout.widthMm, art.layout.heightMm, 'letter', 10, 10).tiles.length;
    const pages = buildPdfPages(art, stats, { ...DEFAULT_PDF_OPTIONS, paper: 'letter' });
    expect(pages).toHaveLength(2 + tiles); // cover + reference + tiles
    expect(pages[2].content).toContain('Print at 100% \\(actual size\\)');
  });

  it('prints a standard-size canvas on one sheet of that size by default', () => {
    const letter = { ...DEFAULT_SETTINGS, canvas: { ...DEFAULT_SETTINGS.canvas, widthMm: 215.9, heightMm: 330.2 } };
    const art = generate({ ...letter, color: { ...letter.color, mode: 4 } }, testImage(), 'k');
    const pages = buildPdfPages(art, computeStats(art), DEFAULT_PDF_OPTIONS);
    expect(pages).toHaveLength(3); // cover + reference + the sheet
    for (const p of pages) expect([p.widthMm, p.heightMm]).toEqual([215.9, 330.2]);
  });

  it('fills template dots with their colors, numbers in readable ink', () => {
    const art = generate({ ...DEFAULT_SETTINGS, color: { ...DEFAULT_SETTINGS.color, mode: 4 } }, testImage(), 'k');
    const stats = computeStats(art);
    const opts = { ...DEFAULT_PDF_OPTIONS, coverSheet: false, includeReference: false, numbered: true, compress: false };
    const tile = (style: typeof opts.templateStyle) =>
      buildPdfPages(art, stats, { ...opts, templateStyle: style }).map((p) => p.content).join('\n');
    const filled = tile('filled');
    const plain = tile('plain');
    const fills = (t: string) => (t.match(/ B\n|\nB\n/g) ?? []).length;
    expect(fills(filled)).toBeGreaterThan(fills(plain));
    const { r, g, b } = hexToRgb(art.palette[0].color);
    expect(filled).toContain(`${fmt(r / 255)} ${fmt(g / 255)} ${fmt(b / 255)} rg`);
    const dark = art.palette.find((p) => hexToOklab(p.color).L <= 0.62);
    if (dark) expect(filled).toContain('1 1 1 rg');
  });
});

describe('png pHYs', () => {
  it('computes standard CRC-32', () => {
    expect(crc32(new TextEncoder().encode('IEND'))).toBe(0xae426082);
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });

  it('writes a valid pHYs chunk after IHDR', () => {
    const chunk = physChunk(300);
    const view = new DataView(chunk.buffer);
    expect(view.getUint32(0)).toBe(9);
    expect(new TextDecoder().decode(chunk.subarray(4, 8))).toBe('pHYs');
    expect(view.getUint32(8)).toBe(11811);
    expect(chunk[16]).toBe(1);
    expect(view.getUint32(17)).toBe(crc32(chunk.subarray(4, 17)));

    const fakePng = new Uint8Array(45).map((_, i) => i);
    const out = injectPhys(fakePng, 300);
    expect(out).toHaveLength(66);
    expect(Array.from(out.subarray(0, 33))).toEqual(Array.from(fakePng.subarray(0, 33)));
    expect(Array.from(out.subarray(33, 54))).toEqual(Array.from(chunk));
    expect(Array.from(out.subarray(54))).toEqual(Array.from(fakePng.subarray(33)));
  });

  it('reduces DPI to fit canvas limits', () => {
    expect(pngSize(100, 100, 300)).toEqual({ dpi: 300, width: 1181, height: 1181, reduced: false });
    const big = pngSize(2000, 2000, 600);
    expect(big.reduced).toBe(true);
    expect(Math.max(big.width, big.height)).toBeLessThanOrEqual(16384);
    expect(big.width * big.height).toBeLessThanOrEqual(140_000_000);
  });
});

describe('settings + history', () => {
  it('sanitizes bad input field by field', () => {
    const s = sanitizeSettings({ canvas: { widthMm: -5, unit: 'ft' }, dots: { gridType: 'hex', rotationDeg: 400 }, color: { mode: 7, foreground: 'red', paletteOverrides: { 2: '#ABCDEF', x: '#000000' } } });
    expect(s.canvas.widthMm).toBe(10);
    expect(s.canvas.unit).toBe(DEFAULT_SETTINGS.canvas.unit);
    expect(s.dots.gridType).toBe('square');
    expect(s.dots.rotationDeg).toBe(90);
    expect(s.color.mode).toBe('bw');
    expect(s.color.foreground).toBe('#111111');
    expect(s.color.paletteOverrides).toEqual({ 2: '#abcdef' });
    expect(sanitizeSettings(null)).toEqual(DEFAULT_SETTINGS);
  });

  it('merges rapid edits to one control and caps history', () => {
    let h = initHistory(0);
    h = historyReducer(h, { type: 'set', key: 'a', at: 0, next: 1 });
    h = historyReducer(h, { type: 'set', key: 'a', at: 300, next: 2 });
    h = historyReducer(h, { type: 'set', key: 'a', at: 1200, next: 3 });
    expect(h.history.past).toEqual([0, 2]); // 1 and 2 merged into one step
    h = historyReducer(h, { type: 'undo' });
    expect(h.history.present).toBe(2);
    h = historyReducer(h, { type: 'redo' });
    expect(h.history.present).toBe(3);
    for (let i = 0; i < 150; i++) h = historyReducer(h, { type: 'set', key: `k${i}`, at: i * 1000, next: 10 + i });
    expect(h.history.past).toHaveLength(100);
  });
});
