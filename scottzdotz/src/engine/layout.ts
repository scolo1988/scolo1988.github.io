import type { CanvasSettings, Layout, Rect } from './types';

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** Place an image of the given pixel size on the canvas according to the fit mode. */
export function computeLayout(canvas: CanvasSettings, imageW: number, imageH: number): Layout {
  const { widthMm, heightMm } = canvas;
  const margin = Math.max(0, Math.min(canvas.marginMm, widthMm / 2 - 1, heightMm / 2 - 1));
  const inner: Rect = { x: margin, y: margin, w: widthMm - 2 * margin, h: heightMm - 2 * margin };
  const iw = imageW > 0 ? imageW : inner.w;
  const ih = imageH > 0 ? imageH : inner.h;

  if (canvas.fit === 'fit') {
    const s = Math.min(inner.w / iw, inner.h / ih);
    const w = iw * s;
    const h = ih * s;
    const image = { x: inner.x + (inner.w - w) / 2, y: inner.y + (inner.h - h) / 2, w, h };
    return { widthMm, heightMm, image, region: { ...image } };
  }

  const s = Math.max(inner.w / iw, inner.h / ih);
  const w = iw * s;
  const h = ih * s;
  const fx = canvas.fit === 'crop' ? clamp01(canvas.cropX) : 0.5;
  const fy = canvas.fit === 'crop' ? clamp01(canvas.cropY) : 0.5;
  const image = { x: inner.x - (w - inner.w) * fx, y: inner.y - (h - inner.h) * fy, w, h };
  return { widthMm, heightMm, image, region: inner };
}
