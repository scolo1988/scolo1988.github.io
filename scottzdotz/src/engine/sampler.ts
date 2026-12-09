import type { RGBAImage } from './types';

export interface Sample {
  r: number;
  g: number;
  b: number;
  /** Mean alpha over the sampled box, 0–1. */
  alpha: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Alpha-weighted box averages in O(1) per sample via summed-area tables. */
export class SummedAreaSampler {
  readonly width: number;
  readonly height: number;
  private readonly stride: number;
  private readonly sr: Float64Array;
  private readonly sg: Float64Array;
  private readonly sb: Float64Array;
  private readonly sa: Float64Array;

  constructor(img: RGBAImage) {
    const { width: w, height: h, data } = img;
    this.width = w;
    this.height = h;
    this.stride = w + 1;
    const size = this.stride * (h + 1);
    this.sr = new Float64Array(size);
    this.sg = new Float64Array(size);
    this.sb = new Float64Array(size);
    this.sa = new Float64Array(size);
    for (let y = 0; y < h; y++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const alpha = data[i + 3] / 255;
        r += data[i] * alpha;
        g += data[i + 1] * alpha;
        b += data[i + 2] * alpha;
        a += alpha;
        const k = (y + 1) * this.stride + (x + 1);
        const above = k - this.stride;
        this.sr[k] = this.sr[above] + r;
        this.sg[k] = this.sg[above] + g;
        this.sb[k] = this.sb[above] + b;
        this.sa[k] = this.sa[above] + a;
      }
    }
  }

  private sum(t: Float64Array, x0: number, y0: number, x1: number, y1: number): number {
    const s = this.stride;
    return t[y1 * s + x1] - t[y0 * s + x1] - t[y1 * s + x0] + t[y0 * s + x0];
  }

  /** Average color in the square of half-size `radius` centered on (x, y), in image pixels. */
  sample(x: number, y: number, radius: number): Sample {
    const r = Math.max(0.5, radius);
    const x0 = clamp(Math.floor(x - r), 0, this.width - 1);
    const y0 = clamp(Math.floor(y - r), 0, this.height - 1);
    const x1 = clamp(Math.ceil(x + r), x0 + 1, this.width);
    const y1 = clamp(Math.ceil(y + r), y0 + 1, this.height);
    const area = (x1 - x0) * (y1 - y0);
    const alphaSum = this.sum(this.sa, x0, y0, x1, y1);
    if (alphaSum <= 1e-9) return { r: 0, g: 0, b: 0, alpha: 0 };
    return {
      r: this.sum(this.sr, x0, y0, x1, y1) / alphaSum,
      g: this.sum(this.sg, x0, y0, x1, y1) / alphaSum,
      b: this.sum(this.sb, x0, y0, x1, y1) / alphaSum,
      alpha: alphaSum / area,
    };
  }
}
