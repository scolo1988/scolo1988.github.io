import { inkOn } from './color';
import { dotColor } from './generate';
import { labelFor } from './labels';
import type { Artwork, RenderMode, TemplateStyle } from './types';

export const TEMPLATE_STROKE = '#3a3a3a';
export const TEMPLATE_PAPER = '#ffffff';
export const DIMMED_ALPHA = 0.12;
export const TINT_ALPHA = 0.4;

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** Dot indices per palette slot, slots in ascending order (-1 first for B&W). */
export function groupBySlot(art: Artwork, onlySlot: number | null = null): Map<number, number[]> {
  const groups = new Map<number, number[]>();
  for (let i = 0; i < art.dots.count; i++) {
    const id = art.dots.paletteId[i];
    if (onlySlot !== null && id !== onlySlot) continue;
    let list = groups.get(id);
    if (!list) groups.set(id, (list = []));
    list.push(i);
  }
  return new Map([...groups.entries()].sort((a, b) => a[0] - b[0]));
}

export interface DrawOptions {
  mode: RenderMode;
  /** Pixels per millimetre. */
  scale: number;
  offsetX: number;
  offsetY: number;
  transparent: boolean;
  highlight: number | null;
  templateStyle: TemplateStyle;
  outlineMm: number;
  /** Labels smaller than this on screen are skipped. */
  minLabelPx: number;
  /** Skip dots outside this pixel area. */
  viewport?: { width: number; height: number };
  onlySlot?: number | null;
}

/** Draw dots batched into one path per palette slot. Returns the number of dots drawn. */
export function drawArtwork(ctx: Ctx, art: Artwork, o: DrawOptions): number {
  const { scale, offsetX, offsetY } = o;
  const outlined = o.mode !== 'artwork';
  const w = art.layout.widthMm * scale;
  const h = art.layout.heightMm * scale;
  if (o.transparent) ctx.clearRect(offsetX, offsetY, w, h);
  else {
    ctx.fillStyle = outlined ? TEMPLATE_PAPER : art.background;
    ctx.fillRect(offsetX, offsetY, w, h);
  }

  const vw = o.viewport?.width ?? Infinity;
  const vh = o.viewport?.height ?? Infinity;
  const visible = (x: number, y: number, r: number) => x + r >= 0 && y + r >= 0 && x - r <= vw && y - r <= vh;
  const groups = groupBySlot(art, o.onlySlot ?? null);
  const lineWidth = Math.max(0.6, o.outlineMm * scale);
  // Below ~10px per dot, full-strength outlines drown the colors; fade them until zoomed in.
  const strokeFade = Math.min(1, Math.max(0.25, (art.maxDiameterMm * scale - 2) / 8));
  let drawn = 0;

  for (const [slot, indices] of groups) {
    const color = indices.length ? dotColor(art, indices[0]) : art.foreground;
    const alpha = o.highlight !== null && slot !== o.highlight ? DIMMED_ALPHA : 1;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    for (const i of indices) {
      const x = offsetX + art.dots.x[i] * scale;
      const y = offsetY + art.dots.y[i] * scale;
      const r = (art.dots.d[i] / 2) * scale;
      if (!visible(x, y, r)) continue;
      ctx.moveTo(x + r, y);
      ctx.arc(x, y, r, 0, Math.PI * 2);
      drawn++;
    }
    if (!outlined) {
      ctx.fillStyle = color;
      ctx.fill();
      continue;
    }
    const colored = art.isColor && o.templateStyle !== 'plain';
    if (colored && (o.templateStyle === 'tinted' || o.templateStyle === 'filled')) {
      ctx.globalAlpha = alpha * (o.templateStyle === 'filled' ? 1 : TINT_ALPHA);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.globalAlpha = alpha;
    }
    const coloredStroke = colored && o.templateStyle === 'colored-outline';
    ctx.strokeStyle = coloredStroke ? color : TEMPLATE_STROKE;
    ctx.lineWidth = lineWidth;
    const hasFill = colored && (o.templateStyle === 'tinted' || o.templateStyle === 'filled');
    if (hasFill) ctx.globalAlpha = alpha * strokeFade;
    ctx.stroke();
    ctx.globalAlpha = alpha;
  }

  if (o.mode === 'numbered' && art.isColor) drawLabels(ctx, art, o, groups, visible);
  ctx.globalAlpha = 1;
  return drawn;
}

function drawLabels(
  ctx: Ctx,
  art: Artwork,
  o: DrawOptions,
  groups: Map<number, number[]>,
  visible: (x: number, y: number, r: number) => boolean,
) {
  const filled = o.templateStyle === 'filled';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let font = '';
  for (const [slot, indices] of groups) {
    if (slot < 0) continue;
    ctx.globalAlpha = o.highlight !== null && slot !== o.highlight ? DIMMED_ALPHA : 1;
    ctx.fillStyle = filled && indices.length ? inkOn(dotColor(art, indices[0]), TEMPLATE_STROKE) : TEMPLATE_STROKE;
    for (const i of indices) {
      const d = art.dots.d[i];
      const label = labelFor(d, slot, 1);
      const px = label.fontMm * o.scale;
      if (px < o.minLabelPx) continue;
      const x = o.offsetX + art.dots.x[i] * o.scale;
      const y = o.offsetY + art.dots.y[i] * o.scale;
      if (!visible(x, y, (d / 2) * o.scale)) continue;
      const next = `${px.toFixed(1)}px Helvetica, Arial, sans-serif`;
      if (next !== font) ctx.font = font = next;
      ctx.fillText(label.text, x, y + px * 0.04);
    }
  }
}
