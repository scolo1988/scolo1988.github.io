import { isHexColor } from '../engine/color';
import { computeLayout } from '../engine/layout';
import { estimateDotCount, MIN_SPACING_MM, solveSpacing } from '../engine/sizing';
import type { ColorMode, DifficultyId, GridType, Settings, Unit } from '../engine/types';

export const SETTINGS_STORAGE_KEY = 'dot-art:settings:v1';
export const MAX_TARGET_DOTS = 150_000;
export const MIN_TARGET_DOTS = 100;
export const MIN_CANVAS_MM = 10;

export const DEFAULT_SETTINGS: Settings = {
  canvas: { widthMm: 600, heightMm: 800, unit: 'mm', lockAspect: true, fit: 'fill', cropX: 0.5, cropY: 0.5, marginMm: 0 },
  dots: {
    difficulty: 'custom',
    targetDotCount: 19200,
    spacingMm: 5,
    gridType: 'square',
    rotationDeg: 45,
    maxDiameterRatio: 0.94,
    minDiameterMm: 0.2,
    bwSizeMode: 'variable',
    colorSizeMode: 'fixed',
    sizeSteps: 'continuous',
    discreteLevels: 6,
    visibleThreshold: 0.03,
    outlineMm: 0.2,
  },
  adjust: { brightness: 0, contrast: 0, gamma: 1, saturation: 0, sharpen: 0, invert: false },
  color: { mode: 'bw', foreground: '#111111', background: '#ffffff', paletteOverrides: {} },
};

export const COLOR_MODES: { value: ColorMode; label: string }[] = [
  { value: 'bw', label: 'B&W' },
  { value: 4, label: '4' },
  { value: 8, label: '8' },
  { value: 16, label: '16' },
  { value: 32, label: '32' },
];

export const DIFFICULTIES: { id: Exclude<DifficultyId, 'custom'>; label: string; targetDotCount: number }[] = [
  { id: 'beginner', label: 'Beginner', targetDotCount: 2_500 },
  { id: 'easy', label: 'Easy', targetDotCount: 5_000 },
  { id: 'standard', label: 'Standard', targetDotCount: 10_000 },
  { id: 'detailed', label: 'Detailed', targetDotCount: 20_000 },
  { id: 'advanced', label: 'Advanced', targetDotCount: 35_000 },
  { id: 'ultra', label: 'Ultra', targetDotCount: 50_000 },
  { id: 'extreme', label: 'Extreme', targetDotCount: 100_000 },
];

// ---------- schema validation ----------

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : {});
const num = (v: unknown, def: number, min = -Infinity, max = Infinity) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def;
const bool = (v: unknown, def: boolean) => (typeof v === 'boolean' ? v : def);
const oneOf = <T>(v: unknown, options: readonly T[], def: T): T => (options.includes(v as T) ? (v as T) : def);
const hex = (v: unknown, def: string) => (isHexColor(v) ? v.toLowerCase() : def);

/** Accept anything (e.g. parsed localStorage); return valid settings, defaulting field by field. */
export function sanitizeSettings(input: unknown): Settings {
  const D = DEFAULT_SETTINGS;
  const c = obj(obj(input).canvas);
  const d = obj(obj(input).dots);
  const a = obj(obj(input).adjust);
  const k = obj(obj(input).color);
  const overrides: Record<number, string> = {};
  for (const [id, v] of Object.entries(obj(k.paletteOverrides)))
    if (/^\d+$/.test(id) && isHexColor(v)) overrides[Number(id)] = v.toLowerCase();

  return {
    canvas: {
      widthMm: num(c.widthMm, D.canvas.widthMm, MIN_CANVAS_MM, 10_000),
      heightMm: num(c.heightMm, D.canvas.heightMm, MIN_CANVAS_MM, 10_000),
      unit: oneOf<Unit>(c.unit, ['mm', 'cm', 'in'], D.canvas.unit),
      lockAspect: bool(c.lockAspect, D.canvas.lockAspect),
      fit: oneOf(c.fit, ['fit', 'fill', 'crop'] as const, D.canvas.fit),
      cropX: num(c.cropX, D.canvas.cropX, 0, 1),
      cropY: num(c.cropY, D.canvas.cropY, 0, 1),
      marginMm: num(c.marginMm, D.canvas.marginMm, 0, 1_000),
    },
    dots: {
      difficulty: oneOf<DifficultyId>(d.difficulty, [...DIFFICULTIES.map((x) => x.id), 'custom'], D.dots.difficulty),
      targetDotCount: Math.round(num(d.targetDotCount, D.dots.targetDotCount, MIN_TARGET_DOTS, MAX_TARGET_DOTS)),
      spacingMm: num(d.spacingMm, D.dots.spacingMm, MIN_SPACING_MM, 1_000),
      gridType: oneOf<GridType>(d.gridType, ['square', 'diagonal', 'staggered'], D.dots.gridType),
      rotationDeg: num(d.rotationDeg, D.dots.rotationDeg, 0, 90),
      maxDiameterRatio: num(d.maxDiameterRatio, D.dots.maxDiameterRatio, 0.3, 0.99),
      minDiameterMm: num(d.minDiameterMm, D.dots.minDiameterMm, 0, 1_000),
      bwSizeMode: oneOf(d.bwSizeMode, ['fixed', 'variable'] as const, D.dots.bwSizeMode),
      colorSizeMode: oneOf(d.colorSizeMode, ['fixed', 'variable'] as const, D.dots.colorSizeMode),
      sizeSteps: oneOf(d.sizeSteps, ['continuous', 'discrete'] as const, D.dots.sizeSteps),
      discreteLevels: Math.round(num(d.discreteLevels, D.dots.discreteLevels, 2, 12)),
      visibleThreshold: num(d.visibleThreshold, D.dots.visibleThreshold, 0, 0.5),
      outlineMm: num(d.outlineMm, D.dots.outlineMm, 0.05, 2),
    },
    adjust: {
      brightness: num(a.brightness, 0, -1, 1),
      contrast: num(a.contrast, 0, -1, 1),
      gamma: num(a.gamma, 1, 0.2, 3),
      saturation: num(a.saturation, 0, -1, 1),
      sharpen: num(a.sharpen, 0, 0, 2),
      invert: bool(a.invert, false),
    },
    color: {
      mode: oneOf<ColorMode>(k.mode, COLOR_MODES.map((m) => m.value), D.color.mode),
      foreground: hex(k.foreground, D.color.foreground),
      background: hex(k.background, D.color.background),
      paletteOverrides: overrides,
    },
  };
}

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    return raw ? sanitizeSettings(JSON.parse(raw)) : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

// ---------- units ----------

const MM_PER_UNIT: Record<Unit, number> = { mm: 1, cm: 10, in: 25.4 };
export const toUnit = (mm: number, unit: Unit) => mm / MM_PER_UNIT[unit];
export const fromUnit = (v: number, unit: Unit) => v * MM_PER_UNIT[unit];
export const unitDecimals: Record<Unit, number> = { mm: 1, cm: 2, in: 3 };
export const roundTo = (v: number, decimals: number) => Math.round(v * 10 ** decimals) / 10 ** decimals;
export const formatLength = (mm: number, unit: Unit) =>
  `${Number(toUnit(mm, unit).toFixed(unit === 'mm' ? 1 : 2))} ${unit}`;

// ---------- settings operations (difficulty ↔ spacing ↔ canvas) ----------

export interface ImageSize {
  width: number;
  height: number;
}

const region = (s: Settings, img: ImageSize | null) => computeLayout(s.canvas, img?.width ?? 0, img?.height ?? 0).region;

export function solvedSpacing(s: Settings, img: ImageSize | null): number {
  const r = region(s, img);
  const raw = solveSpacing(r.w, r.h, s.dots.targetDotCount, s.dots.gridType, s.dots.maxDiameterRatio);
  return Math.max(MIN_SPACING_MM, Math.round(raw * 100) / 100);
}

export function estimatedDots(s: Settings, img: ImageSize | null): number {
  const r = region(s, img);
  return Math.round(estimateDotCount(r.w, r.h, s.dots.spacingMm, s.dots.gridType, s.dots.maxDiameterRatio));
}

/** Re-solve spacing from the target count unless difficulty is Custom. */
export const resolveSpacing = (s: Settings, img: ImageSize | null): Settings =>
  s.dots.difficulty === 'custom' ? s : { ...s, dots: { ...s.dots, spacingMm: solvedSpacing(s, img) } };

export function setDifficulty(s: Settings, id: DifficultyId, img: ImageSize | null): Settings {
  const preset = DIFFICULTIES.find((d) => d.id === id);
  if (!preset) return { ...s, dots: { ...s.dots, difficulty: 'custom' } };
  return resolveSpacing({ ...s, dots: { ...s.dots, difficulty: id, targetDotCount: preset.targetDotCount } }, img);
}

export function setTargetCount(s: Settings, count: number, img: ImageSize | null): Settings {
  const target = Math.max(MIN_TARGET_DOTS, Math.min(MAX_TARGET_DOTS, Math.round(count)));
  const next = { ...s, dots: { ...s.dots, targetDotCount: target, difficulty: 'custom' as const } };
  return { ...next, dots: { ...next.dots, spacingMm: solvedSpacing(next, img) } };
}

export function setSpacing(s: Settings, spacingMm: number, img: ImageSize | null): Settings {
  const next = { ...s, dots: { ...s.dots, spacingMm: Math.max(MIN_SPACING_MM, spacingMm), difficulty: 'custom' as const } };
  return { ...next, dots: { ...next.dots, targetDotCount: estimatedDots(next, img) } };
}

export const setGrid = (s: Settings, gridType: GridType, img: ImageSize | null): Settings =>
  resolveSpacing({ ...s, dots: { ...s.dots, gridType } }, img);

export const setMaxRatio = (s: Settings, maxDiameterRatio: number, img: ImageSize | null): Settings =>
  resolveSpacing({ ...s, dots: { ...s.dots, maxDiameterRatio } }, img);

const round1 = (v: number) => Math.round(v * 10) / 10;

/** Set width and/or height; with the aspect lock, the other side follows the image (margins included). */
export function setCanvasSize(
  s: Settings,
  size: { widthMm?: number; heightMm?: number },
  img: ImageSize | null,
): Settings {
  let w = Math.max(MIN_CANVAS_MM, size.widthMm ?? s.canvas.widthMm);
  let h = Math.max(MIN_CANVAS_MM, size.heightMm ?? s.canvas.heightMm);
  if (s.canvas.lockAspect && img && img.width > 0 && img.height > 0) {
    const ratio = img.width / img.height;
    const m2 = 2 * s.canvas.marginMm;
    if (size.widthMm !== undefined) h = w - m2 > 0 ? round1((w - m2) / ratio + m2) : round1(w / ratio);
    else if (size.heightMm !== undefined) w = h - m2 > 0 ? round1((h - m2) * ratio + m2) : round1(h * ratio);
  }
  return resolveSpacing({ ...s, canvas: { ...s.canvas, widthMm: w, heightMm: h } }, img);
}

/** After an image change: follow its proportions if locked, then re-solve spacing. */
export const syncToImage = (s: Settings, img: ImageSize | null): Settings =>
  s.canvas.lockAspect ? setCanvasSize(s, { widthMm: s.canvas.widthMm }, img) : resolveSpacing(s, img);

export function setLockAspect(s: Settings, lockAspect: boolean, img: ImageSize | null): Settings {
  const next = { ...s, canvas: { ...s.canvas, lockAspect } };
  return lockAspect && img ? setCanvasSize(next, { widthMm: next.canvas.widthMm }, img) : next;
}

export const setMargin = (s: Settings, marginMm: number, img: ImageSize | null): Settings =>
  setCanvasSize({ ...s, canvas: { ...s.canvas, marginMm: Math.max(0, marginMm) } }, { widthMm: s.canvas.widthMm }, img);

/** Defaults, keeping the chosen unit, fitted to the current image. */
export const resetSettings = (unit: Unit, img: ImageSize | null): Settings =>
  syncToImage({ ...DEFAULT_SETTINGS, canvas: { ...DEFAULT_SETTINGS.canvas, unit }, color: { ...DEFAULT_SETTINGS.color, paletteOverrides: {} } }, img);
