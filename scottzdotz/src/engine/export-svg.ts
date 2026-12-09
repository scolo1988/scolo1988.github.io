import { escapeXml, fmt } from './format';
import { dotColor } from './generate';
import { labelFor, slotNumber } from './labels';
import { groupBySlot, TEMPLATE_PAPER, TEMPLATE_STROKE } from './render-canvas';
import type { Artwork } from './types';

export interface SvgOptions {
  style: 'filled' | 'outlined';
  numbered: boolean;
  transparent: boolean;
  outlineMm: number;
  onlySlot: number | null;
}

/** SVG in millimetres with one group per palette color. */
export function exportSvg(art: Artwork, o: SvgOptions): string {
  const w = fmt(art.layout.widthMm);
  const h = fmt(art.layout.heightMm);
  const outlined = o.style === 'outlined';
  const out = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}">`,
  ];
  if (!o.transparent)
    out.push(`<rect id="background" width="${w}" height="${h}" fill="${outlined ? TEMPLATE_PAPER : art.background}"/>`);

  const groups = groupBySlot(art, o.onlySlot);
  for (const [slot, indices] of groups) {
    const color = dotColor(art, indices[0]);
    const id = slot >= 0 ? `color-${slotNumber(slot)}` : 'dots';
    const paint = outlined
      ? `fill="none" stroke="${TEMPLATE_STROKE}" stroke-width="${fmt(o.outlineMm)}"`
      : `fill="${color}"`;
    out.push(`<g id="${id}" data-color="${escapeXml(color)}" ${paint}>`);
    for (const i of indices)
      out.push(`<circle cx="${fmt(art.dots.x[i])}" cy="${fmt(art.dots.y[i])}" r="${fmt(art.dots.d[i] / 2)}"/>`);
    out.push('</g>');
  }

  if (o.numbered && art.isColor) {
    out.push(
      `<g id="numbers" fill="${TEMPLATE_STROKE}" font-family="Helvetica, Arial, sans-serif" text-anchor="middle" dominant-baseline="central">`,
    );
    for (const [slot, indices] of groups) {
      if (slot < 0) continue;
      for (const i of indices) {
        const label = labelFor(art.dots.d[i], slot, 1);
        out.push(
          `<text x="${fmt(art.dots.x[i])}" y="${fmt(art.dots.y[i])}" font-size="${fmt(label.fontMm)}">${label.text}</text>`,
        );
      }
    }
    out.push('</g>');
  }
  out.push('</svg>');
  return out.join('\n');
}
