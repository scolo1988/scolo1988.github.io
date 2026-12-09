import { adjustImage } from './adjust';
import { hexToOklab, packRgb, relativeLuminance, rgbToOklab } from './color';
import { makeGrid, neighborDistance } from './grid';
import { computeLayout } from './layout';
import { buildPalette, extractPalette, nearestIndex, paletteLabs } from './palette';
import { SummedAreaSampler } from './sampler';
import { dotDiameter, MAX_NEIGHBOR_FILL, type SizeParams } from './sizing';
import type { AdjustSettings, Artwork, ColorMode, RGBAImage, Settings, SizeMode } from './types';

/** Color-mode samples less opaque than this get no dot. */
const MIN_COLOR_ALPHA = 0.5;
/** OKLab lightness gap that counts as full contrast. */
const FULL_CONTRAST_L = 0.8;

export const isColorMode = (mode: ColorMode): mode is Exclude<ColorMode, 'bw'> => mode !== 'bw';
export const activeSizeMode = (s: Settings): SizeMode =>
  isColorMode(s.color.mode) ? s.dots.colorSizeMode : s.dots.bwSizeMode;

/** Adjusted image, sampler and palette survive between runs while their inputs are unchanged. */
export interface EngineCache {
  imageKey: string;
  adjustKey: string;
  adjusted: RGBAImage | null;
  sampler: SummedAreaSampler | null;
  paletteKey: string;
  extracted: string[];
}

export const createCache = (): EngineCache => ({
  imageKey: '',
  adjustKey: '',
  adjusted: null,
  sampler: null,
  paletteKey: '',
  extracted: [],
});

function prepare(cache: EngineCache, imageKey: string, image: RGBAImage, adjust: AdjustSettings) {
  const adjustKey = JSON.stringify(adjust);
  if (cache.imageKey !== imageKey || cache.adjustKey !== adjustKey || !cache.adjusted || !cache.sampler) {
    cache.adjusted = adjustImage(image, adjust);
    cache.sampler = new SummedAreaSampler(cache.adjusted);
    cache.imageKey = imageKey;
    cache.adjustKey = adjustKey;
    cache.paletteKey = '';
  }
  return { adjusted: cache.adjusted, sampler: cache.sampler };
}

function paletteFor(cache: EngineCache, adjusted: RGBAImage, colors: number): string[] {
  const key = `${cache.imageKey}|${cache.adjustKey}|${colors}`;
  if (cache.paletteKey !== key) {
    cache.extracted = extractPalette(adjusted, colors);
    cache.paletteKey = key;
  }
  return cache.extracted;
}

export function generate(settings: Settings, image: RGBAImage, imageKey: string, cache = createCache()): Artwork {
  const { canvas, dots, color } = settings;
  const isColor = isColorMode(color.mode);
  const { adjusted, sampler } = prepare(cache, imageKey, image, settings.adjust);
  const layout = computeLayout(canvas, image.width, image.height);

  const spacing = Math.max(0.1, dots.spacingMm);
  const neighbor = neighborDistance(spacing, dots.gridType);
  const maxD = Math.min(dots.maxDiameterRatio, MAX_NEIGHBOR_FILL) * neighbor;
  const minD = Math.min(dots.minDiameterMm, maxD);
  const sizeMode = activeSizeMode(settings);
  const grid = makeGrid({
    region: layout.region,
    spacing,
    grid: dots.gridType,
    rotationDeg: dots.rotationDeg,
    inset: maxD / 2,
  });

  const palette = isColor ? buildPalette(paletteFor(cache, adjusted, color.mode as number), color.paletteOverrides) : [];
  const labs = paletteLabs(palette);
  const backgroundL = hexToOklab(color.background).L;
  const pxPerMm = image.width / layout.image.w;
  const radiusPx = (spacing / 2) * pxPerMm;
  const sizing: SizeParams = {
    sizeMode,
    sizeSteps: dots.sizeSteps,
    discreteLevels: dots.discreteLevels,
    minDiameter: minD,
    maxDiameter: maxD,
    threshold: dots.visibleThreshold,
    neighborDistance: neighbor,
  };

  const n = grid.count;
  const xs = new Float32Array(n);
  const ys = new Float32Array(n);
  const ds = new Float32Array(n);
  const lum = new Float32Array(n);
  const src = new Uint32Array(n);
  const pid = new Int16Array(n);
  let count = 0;

  for (let i = 0; i < n; i++) {
    const px = (grid.x[i] - layout.image.x) * pxPerMm;
    const py = (grid.y[i] - layout.image.y) * pxPerMm;
    const s = sampler.sample(px, py, radiusPx);
    const luminance = relativeLuminance(s.r, s.g, s.b);
    let tone: number;
    let slot = -1;
    if (isColor) {
      if (s.alpha < MIN_COLOR_ALPHA || labs.length === 0) continue;
      slot = nearestIndex(rgbToOklab(s.r, s.g, s.b), labs);
      tone = sizeMode === 'fixed' ? 1 : Math.min(1, Math.abs(backgroundL - labs[slot].L) / FULL_CONTRAST_L);
    } else {
      tone = (1 - luminance) * s.alpha;
    }
    const d = dotDiameter(tone, sizing);
    if (d <= 0) continue;
    xs[count] = grid.x[i];
    ys[count] = grid.y[i];
    ds[count] = d;
    lum[count] = luminance;
    src[count] = packRgb(s.r, s.g, s.b);
    pid[count] = slot;
    count++;
  }

  return {
    dots: {
      count,
      x: xs.slice(0, count),
      y: ys.slice(0, count),
      d: ds.slice(0, count),
      luminance: lum.slice(0, count),
      sourceColor: src.slice(0, count),
      paletteId: pid.slice(0, count),
    },
    layout,
    palette,
    spacingMm: spacing,
    neighborMm: neighbor,
    maxDiameterMm: maxD,
    minDiameterMm: minD,
    gridPositions: n,
    isColor,
    foreground: color.foreground,
    background: color.background,
  };
}

/** Fill color of dot i. */
export const dotColor = (art: Artwork, i: number): string => {
  const id = art.dots.paletteId[i];
  return id >= 0 ? art.palette[id].color : art.foreground;
};

export const applyPaletteOverrides = (art: Artwork, overrides: Record<number, string>): Artwork => ({
  ...art,
  palette: art.palette.map((p) => ({ ...p, color: overrides[p.id] ?? p.extracted })),
});

export const artworkBuffers = (art: Artwork): ArrayBuffer[] =>
  [art.dots.x, art.dots.y, art.dots.d, art.dots.luminance, art.dots.sourceColor, art.dots.paletteId].map(
    (a) => a.buffer as ArrayBuffer,
  );
