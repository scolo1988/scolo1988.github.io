import type { AdjustSettings, RGBAImage } from './types';

export const isIdentityAdjust = (a: AdjustSettings): boolean =>
  a.brightness === 0 &&
  a.contrast === 0 &&
  a.gamma === 1 &&
  a.saturation === 0 &&
  a.sharpen === 0 &&
  !a.invert;

/** Tone curve LUT: brightness offset, contrast around mid-gray, then gamma. */
export function buildToneLut(a: AdjustSettings): Uint8ClampedArray {
  const c = Math.max(-0.99, Math.min(0.99, a.contrast));
  const factor = (1 + c) / (1 - c);
  const gamma = Math.max(0.05, a.gamma);
  const lut = new Uint8ClampedArray(256);
  for (let i = 0; i < 256; i++) {
    let v = i + a.brightness * 128;
    v = (v - 128) * factor + 128;
    v = Math.max(0, Math.min(255, v));
    lut[i] = Math.round(255 * (v / 255) ** (1 / gamma));
  }
  return lut;
}

/** 3×3 unsharp mask in place: v + amount·(v − boxBlur(v)). */
export function sharpenInPlace(img: RGBAImage, amount: number): void {
  const { width: w, height: h, data } = img;
  const src = data.slice();
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - 1);
    const y1 = Math.min(h - 1, y + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - 1);
      const x1 = Math.min(w - 1, x + 1);
      const i = (y * w + x) * 4;
      for (let ch = 0; ch < 3; ch++) {
        const blur =
          (src[(y0 * w + x0) * 4 + ch] +
            src[(y0 * w + x) * 4 + ch] +
            src[(y0 * w + x1) * 4 + ch] +
            src[(y * w + x0) * 4 + ch] +
            src[i + ch] +
            src[(y * w + x1) * 4 + ch] +
            src[(y1 * w + x0) * 4 + ch] +
            src[(y1 * w + x) * 4 + ch] +
            src[(y1 * w + x1) * 4 + ch]) /
          9;
        data[i + ch] = src[i + ch] + amount * (src[i + ch] - blur);
      }
    }
  }
}

export function adjustImage(img: RGBAImage, a: AdjustSettings): RGBAImage {
  const out: RGBAImage = { width: img.width, height: img.height, data: new Uint8ClampedArray(img.data) };
  if (isIdentityAdjust(a)) return out;
  const lut = buildToneLut(a);
  const sat = 1 + a.saturation;
  const d = out.data;
  for (let i = 0; i < d.length; i += 4) {
    let r = lut[d[i]];
    let g = lut[d[i + 1]];
    let b = lut[d[i + 2]];
    if (sat !== 1) {
      const gray = 0.299 * r + 0.587 * g + 0.114 * b;
      r = gray + (r - gray) * sat;
      g = gray + (g - gray) * sat;
      b = gray + (b - gray) * sat;
    }
    d[i] = r;
    d[i + 1] = g;
    d[i + 2] = b;
  }
  if (a.sharpen > 0) sharpenInPlace(out, a.sharpen);
  if (a.invert) {
    for (let i = 0; i < d.length; i += 4) {
      d[i] = 255 - d[i];
      d[i + 1] = 255 - d[i + 1];
      d[i + 2] = 255 - d[i + 2];
    }
  }
  return out;
}
