export type GridType = 'square' | 'diagonal' | 'staggered';
export type FitMode = 'fit' | 'fill' | 'crop';
export type Unit = 'mm' | 'cm' | 'in';
export type ColorMode = 'bw' | 4 | 8 | 16 | 32;
export type SizeMode = 'fixed' | 'variable';
export type SizeSteps = 'continuous' | 'discrete';
export type DifficultyId =
  | 'beginner'
  | 'easy'
  | 'standard'
  | 'detailed'
  | 'advanced'
  | 'ultra'
  | 'extreme'
  | 'custom';

export interface CanvasSettings {
  widthMm: number;
  heightMm: number;
  unit: Unit;
  lockAspect: boolean;
  fit: FitMode;
  cropX: number;
  cropY: number;
  marginMm: number;
}

export interface DotSettings {
  difficulty: DifficultyId;
  targetDotCount: number;
  spacingMm: number;
  gridType: GridType;
  rotationDeg: number;
  maxDiameterRatio: number;
  minDiameterMm: number;
  bwSizeMode: SizeMode;
  colorSizeMode: SizeMode;
  sizeSteps: SizeSteps;
  discreteLevels: number;
  visibleThreshold: number;
  outlineMm: number;
}

export interface AdjustSettings {
  brightness: number;
  contrast: number;
  gamma: number;
  saturation: number;
  sharpen: number;
  invert: boolean;
}

export interface ColorSettings {
  mode: ColorMode;
  foreground: string;
  background: string;
  /** Palette slot id → replacement hex. Applied without re-extracting. */
  paletteOverrides: Record<number, string>;
}

export interface Settings {
  canvas: CanvasSettings;
  dots: DotSettings;
  adjust: AdjustSettings;
  color: ColorSettings;
}

export interface RGBAImage {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Layout {
  widthMm: number;
  heightMm: number;
  /** Where the full image lands on the canvas (may overflow for fill/crop). */
  image: Rect;
  /** Area that receives dots. */
  region: Rect;
}

export interface PaletteEntry {
  id: number;
  extracted: string;
  color: string;
}

export interface DotArrays {
  count: number;
  x: Float32Array;
  y: Float32Array;
  d: Float32Array;
  luminance: Float32Array;
  sourceColor: Uint32Array;
  /** Palette slot, or -1 in black & white mode. */
  paletteId: Int16Array;
}

export interface Artwork {
  dots: DotArrays;
  layout: Layout;
  palette: PaletteEntry[];
  spacingMm: number;
  neighborMm: number;
  maxDiameterMm: number;
  minDiameterMm: number;
  gridPositions: number;
  isColor: boolean;
  foreground: string;
  background: string;
}

export type RenderMode = 'artwork' | 'template' | 'numbered';
export type TemplateStyle = 'filled' | 'tinted' | 'colored-outline' | 'plain';
