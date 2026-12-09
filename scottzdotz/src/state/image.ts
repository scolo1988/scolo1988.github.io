import type { RGBAImage } from '../engine/types';

export const ACCEPTED_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
/** Longest side of the on-screen copy. */
const DISPLAY_MAX = 2400;
/** Longest side of the copy the engine samples. */
const WORKING_MAX = 1400;

/** Crop rectangle as fractions (0–1) of the uncropped image. */
export interface Crop {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LoadedImage {
  name: string;
  /** Identifies the uncropped upload. */
  baseKey: string;
  /** Unique per upload and crop; the engine caches against it. */
  key: string;
  /** Pixel size after cropping, in original-resolution pixels. */
  width: number;
  height: number;
  working: RGBAImage;
  display: HTMLCanvasElement;
  /** Uncropped display copy, kept so the crop can be changed or removed. */
  source: HTMLCanvasElement;
  sourceWidth: number;
  sourceHeight: number;
  crop: Crop | null;
}

function downscale(source: CanvasImageSource, w: number, h: number, maxSide: number): HTMLCanvasElement {
  const f = Math.min(1, maxSide / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * f));
  canvas.height = Math.max(1, Math.round(h * f));
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

async function decode(file: File): Promise<{ source: CanvasImageSource; w: number; h: number; close?: () => void }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return { source: bmp, w: bmp.width, h: bmp.height, close: () => bmp.close() };
    } catch {
      // Fall through to <img>, which handles a few formats createImageBitmap rejects.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return { source: img, w: img.naturalWidth, h: img.naturalHeight };
  } finally {
    URL.revokeObjectURL(url);
  }
}

const readPixels = (canvas: HTMLCanvasElement): RGBAImage => {
  const data = canvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, canvas.width, canvas.height);
  return { width: data.width, height: data.height, data: data.data };
};

const isFullFrame = (c: Crop) => c.x <= 0 && c.y <= 0 && c.w >= 1 && c.h >= 1;

/** Build display + working copies of `source`, cut to `crop` when given. */
function build(
  name: string,
  baseKey: string,
  source: HTMLCanvasElement,
  sourceWidth: number,
  sourceHeight: number,
  crop: Crop | null,
): LoadedImage {
  const c = crop && !isFullFrame(crop) ? crop : null;
  let display = source;
  if (c) {
    const sx = Math.round(c.x * source.width);
    const sy = Math.round(c.y * source.height);
    const sw = Math.max(1, Math.round(c.w * source.width));
    const sh = Math.max(1, Math.round(c.h * source.height));
    display = document.createElement('canvas');
    display.width = sw;
    display.height = sh;
    display.getContext('2d')!.drawImage(source, sx, sy, sw, sh, 0, 0, sw, sh);
  }
  return {
    name,
    baseKey,
    key: c ? `${baseKey}|crop:${[c.x, c.y, c.w, c.h].map((v) => v.toFixed(4)).join(',')}` : baseKey,
    width: Math.round(sourceWidth * (c?.w ?? 1)),
    height: Math.round(sourceHeight * (c?.h ?? 1)),
    working: readPixels(downscale(display, display.width, display.height, WORKING_MAX)),
    display,
    source,
    sourceWidth,
    sourceHeight,
    crop: c,
  };
}

export const cropImage = (img: LoadedImage, crop: Crop | null): LoadedImage =>
  build(img.name, img.baseKey, img.source, img.sourceWidth, img.sourceHeight, crop);

export async function loadImageFile(file: File): Promise<LoadedImage> {
  if (!ACCEPTED_TYPES.includes(file.type)) throw new Error('Please choose a PNG, JPG or WebP image.');
  const { source, w, h, close } = await decode(file);
  if (!w || !h) throw new Error('That image appears to be empty.');
  const display = downscale(source, w, h, DISPLAY_MAX);
  close?.();
  return build(file.name, `${file.name}:${file.size}:${file.lastModified}:${Date.now()}`, display, w, h, null);
}

/** Procedural 900×1200 sunset: sky gradient, sun, mountains and water. */
export function sampleImage(): LoadedImage {
  const W = 900;
  const H = 1200;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;

  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#1d3a6e');
  sky.addColorStop(0.55, '#f08a4b');
  sky.addColorStop(0.75, '#ffd27a');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = '#fff4d6';
  ctx.beginPath();
  ctx.arc(W * 0.5, H * 0.62, 170, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#2b1d3a';
  ctx.beginPath();
  ctx.moveTo(0, H * 0.72);
  ctx.lineTo(W * 0.28, H * 0.5);
  ctx.lineTo(W * 0.52, H * 0.7);
  ctx.lineTo(W * 0.74, H * 0.46);
  ctx.lineTo(W, H * 0.68);
  ctx.lineTo(W, H);
  ctx.lineTo(0, H);
  ctx.closePath();
  ctx.fill();

  const water = ctx.createLinearGradient(0, H * 0.8, 0, H);
  water.addColorStop(0, '#24506e');
  water.addColorStop(1, '#0c1d2b');
  ctx.fillStyle = water;
  ctx.fillRect(0, H * 0.82, W, H * 0.18);

  return build('Sample sunset', 'sample', canvas, W, H, null);
}

export function imageToCanvas(img: RGBAImage): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
  return canvas;
}
