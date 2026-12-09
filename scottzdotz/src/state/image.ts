import type { RGBAImage } from '../engine/types';

export const ACCEPTED_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
/** Longest side of the on-screen copy. */
const DISPLAY_MAX = 2400;
/** Longest side of the copy the engine samples. */
const WORKING_MAX = 1400;

export interface LoadedImage {
  name: string;
  /** Unique per load; the engine caches against it. */
  key: string;
  width: number;
  height: number;
  working: RGBAImage;
  display: HTMLCanvasElement;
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

export async function loadImageFile(file: File): Promise<LoadedImage> {
  if (!ACCEPTED_TYPES.includes(file.type)) throw new Error('Please choose a PNG, JPG or WebP image.');
  const { source, w, h, close } = await decode(file);
  if (!w || !h) throw new Error('That image appears to be empty.');
  const display = downscale(source, w, h, DISPLAY_MAX);
  const working = readPixels(downscale(display, display.width, display.height, WORKING_MAX));
  close?.();
  return { name: file.name, key: `${file.name}:${file.size}:${file.lastModified}:${Date.now()}`, width: w, height: h, working, display };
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

  return { name: 'Sample sunset', key: 'sample', width: W, height: H, working: readPixels(canvas), display: canvas };
}

export function imageToCanvas(img: RGBAImage): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
  return canvas;
}
