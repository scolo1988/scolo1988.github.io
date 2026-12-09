import { isHexColor } from '../engine/color';
import { computeLayout } from '../engine/layout';
import { estimateDotCount, MIN_SPACING_MM } from '../engine/sizing';
import type { ColorMode, DifficultyId, GridType, Settings, Unit } from '../engine/types';

export const SETTINGS_STORAGE_KEY = 'dot-art:settings:v2';
export const MIN_CANVAS_MM = 10;
export const MM_PER_INCH = 25.4;
/** Density bounds: 0.5 mm spacing is the engine floor. */
export const MIN_DPI = 0.5;
export const MAX_DPI = MM_PER_INCH / MIN_SPACING_MM;

export const dpiToSpacing = (dpi: number) => MM_PER_INCH / dpi;
export const spacingToDpi = (spacingMm: number) => MM_PER_INCH / spacingMm;

export const DEFAULT_SETTINGS: Settings = {
  canvas: { widthMm: 215.9, heightMm: 279.4, unit: 'in', lockAspect: false, fit: 'fill', cropX: 0.5, cropY: 0.5, marginMm: 0 },
  dots: {
    difficulty: 'standard',
    spacingMm: dpiToSpacing(4),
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

/** Dot density presets, in dots per inch along a row. Same density at any canvas size. */
export const DIFFICULTIES: { id: Exclude<DifficultyId, 'custom'>; label: string; dotsPerInch: number }[] = [
  { id: 'beginner', label: 'Beginner', dotsPerInch: 2 },
  { id: 'easy', label: 'Easy', dotsPerInch: 3 },
  { id: 'standard', label: 'Standard', dotsPerInch: 4 },
  { id: 'detailed', label: 'Detailed', dotsPerInch: 5 },
  { id: 'advanced', label: 'Advanced', dotsPerInch: 6 },
  { id: 'ultra', label: 'Ultra', dotsPerInch: 8 },
  { id: 'extreme', label: 'Extreme', dotsPerInch: 10 },
];

/** Standard print sizes, portrait (w ≤ h), in mm. */
export const SIZE_PRESETS: { id: string; label: string; w: number; h: number }[] = [
  { id: 'letter', label: 'Letter · 8.5 × 11 in', w: 215.9, h: 279.4 },
  { id: 'folio', label: 'Folio · 8.5 × 13 in', w: 215.9, h: 330.2 },
  { id: 'legal', label: 'Legal · 8.5 × 14 in', w: 215.9, h: 355.6 },
  { id: 'tabloid', label: 'Tabloid · 11 × 17 in', w: 279.4, h: 431.8 },
  { id: '5x7', label: '5 × 7 in', w: 127, h: 177.8 },
  { id: '8x10', label: '8 × 10 in', w: 203.2, h: 254 },
  { id: '11x14', label: '11 × 14 in', w: 279.4, h: 355.6 },
  { id: '12x12', label: '12 × 12 in', w: 304.8, h: 304.8 },
  { id: '16x20', label: '16 × 20 in', w: 406.4, h: 508 },
  { id: '18x24', label: '18 × 24 in', w: 457.2, h: 609.6 },
  { id: '24x36', label: '24 × 36 in', w: 609.6, h: 914.4 },
  { id: 'a5', label: 'A5 · 148 × 210 mm', w: 148, h: 210 },
  { id: 'a4', label: 'A4 · 210 × 297 mm', w: 210, h: 297 },
  { id: 'a3', label: 'A3 · 297 × 420 mm', w: 297, h: 420 },
];

const near = (a: number, b: number) => Math.abs(a - b) < 0.6;

/** The preset matching this canvas in either orientation, if any. */
export const matchPreset = (widthMm: number, heightMm: number) =>
  SIZE_PRESETS.find((p) => (near(p.w, widthMm) && near(p.h, heightMm)) || (near(p.h, widthMm) && near(p.w, heightMm))) ?? null;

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

export function estimatedDots(s: Settings, img: ImageSize | null): number {
  const r = region(s, img);
  return Math.round(estimateDotCount(r.w, r.h, s.dots.spacingMm, s.dots.gridType, s.dots.maxDiameterRatio));
}

export function setDifficulty(s: Settings, id: DifficultyId): Settings {
  const preset = DIFFICULTIES.find((d) => d.id === id);
  if (!preset) return { ...s, dots: { ...s.dots, difficulty: 'custom' } };
  return { ...s, dots: { ...s.dots, difficulty: id, spacingMm: dpiToSpacing(preset.dotsPerInch) } };
}

/** Custom density; snaps back to a preset when it matches one. */
export function setDotsPerInch(s: Settings, dpi: number): Settings {
  const d = Math.min(MAX_DPI, Math.max(MIN_DPI, dpi));
  const preset = DIFFICULTIES.find((p) => Math.abs(p.dotsPerInch - d) < 1e-6);
  return { ...s, dots: { ...s.dots, difficulty: preset?.id ?? 'custom', spacingMm: dpiToSpacing(d) } };
}

export const setSpacing = (s: Settings, spacingMm: number): Settings => setDotsPerInch(s, spacingToDpi(Math.max(MIN_SPACING_MM, spacingMm)));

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
  return { ...s, canvas: { ...s.canvas, widthMm: w, heightMm: h } };
}

/** Pick a standard size; unlocks the aspect so the photo fills (and trims to) the sheet. */
export function setSizePreset(s: Settings, id: string, img: ImageSize | null): Settings {
  const p = SIZE_PRESETS.find((x) => x.id === id);
  if (!p) return s;
  const landscape = img ? img.width > img.height : s.canvas.widthMm > s.canvas.heightMm;
  const [w, h] = landscape ? [p.h, p.w] : [p.w, p.h];
  return { ...s, canvas: { ...s.canvas, lockAspect: false, widthMm: w, heightMm: h } };
}

export const swapOrientation = (s: Settings): Settings => ({
  ...s,
  canvas: { ...s.canvas, lockAspect: false, widthMm: s.canvas.heightMm, heightMm: s.canvas.widthMm },
});

/** After an image change: follow its proportions if locked; turn a standard sheet to match its orientation. */
export function syncToImage(s: Settings, img: ImageSize | null): Settings {
  if (s.canvas.lockAspect) return setCanvasSize(s, { widthMm: s.canvas.widthMm }, img);
  const { widthMm: w, heightMm: h } = s.canvas;
  if (img && matchPreset(w, h) && w !== h && img.width !== img.height && w > h !== img.width > img.height) return swapOrientation(s);
  return s;
}

export function setLockAspect(s: Settings, lockAspect: boolean, img: ImageSize | null): Settings {
  const next = { ...s, canvas: { ...s.canvas, lockAspect } };
  return lockAspect && img ? setCanvasSize(next, { widthMm: next.canvas.widthMm }, img) : next;
}

export const setMargin = (s: Settings, marginMm: number, img: ImageSize | null): Settings =>
  setCanvasSize({ ...s, canvas: { ...s.canvas, marginMm: Math.max(0, marginMm) } }, { widthMm: s.canvas.widthMm }, img);

/** Defaults, keeping the chosen unit, fitted to the current image. */
export const resetSettings = (unit: Unit, img: ImageSize | null): Settings =>
  syncToImage({ ...DEFAULT_SETTINGS, canvas: { ...DEFAULT_SETTINGS.canvas, unit }, color: { ...DEFAULT_SETTINGS.color, paletteOverrides: {} } }, img);

/** "Letter (8.5 × 11 in)" for standard sizes, otherwise "8.27 × 11.69 in". */
export function sizeLabel(widthMm: number, heightMm: number): string {
  const p = matchPreset(widthMm, heightMm);
  const inches = (mm: number) => Number((mm / MM_PER_INCH).toFixed(2));
  const dims = `${inches(widthMm)} × ${inches(heightMm)} in`;
  if (!p) return dims;
  const name = p.label.split(' · ')[0];
  return name.includes('×') ? `${dims}` : `${name} (${p.id.startsWith('a') ? `${Math.round(widthMm)} × ${Math.round(heightMm)} mm` : dims})`;
}
