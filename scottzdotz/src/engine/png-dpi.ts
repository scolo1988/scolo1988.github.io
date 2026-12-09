import { mmToPx } from './format';

export const MAX_CANVAS_SIDE = 16384;
export const MAX_CANVAS_PIXELS = 140_000_000;

export interface PngSize {
  dpi: number;
  width: number;
  height: number;
  reduced: boolean;
}

/** Pixel size for a print at `dpi`, lowering DPI to fit browser canvas limits. */
export function pngSize(widthMm: number, heightMm: number, dpi: number): PngSize {
  const w = mmToPx(widthMm, dpi);
  const h = mmToPx(heightMm, dpi);
  const factor = Math.min(1, MAX_CANVAS_SIDE / Math.max(w, h), Math.sqrt(MAX_CANVAS_PIXELS / (w * h)));
  const out = factor < 1 ? Math.floor(dpi * factor) : dpi;
  return {
    dpi: out,
    width: Math.max(1, Math.round(mmToPx(widthMm, out))),
    height: Math.max(1, Math.round(mmToPx(heightMm, out))),
    reduced: factor < 1,
  };
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Byte offset just past the IHDR chunk: 8-byte signature + 25-byte IHDR. */
const AFTER_IHDR = 33;

/** pHYs chunk declaring `dpi` as pixels per metre. */
export function physChunk(dpi: number): Uint8Array {
  const ppm = Math.round(dpi / 0.0254);
  const chunk = new Uint8Array(21);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, 9);
  chunk.set([0x70, 0x48, 0x59, 0x73], 4); // "pHYs"
  view.setUint32(8, ppm);
  view.setUint32(12, ppm);
  chunk[16] = 1; // unit: metre
  view.setUint32(17, crc32(chunk.subarray(4, 17)));
  return chunk;
}

/** Insert a pHYs chunk right after IHDR so print software uses the intended DPI. */
export function injectPhys(png: Uint8Array, dpi: number): Uint8Array {
  const chunk = physChunk(dpi);
  const out = new Uint8Array(png.length + chunk.length);
  out.set(png.subarray(0, AFTER_IHDR), 0);
  out.set(chunk, AFTER_IHDR);
  out.set(png.subarray(AFTER_IHDR), AFTER_IHDR + chunk.length);
  return out;
}
