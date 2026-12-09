import type { Artwork } from './types';

/** Smallest printed number height considered readable. */
export const MIN_LABEL_MM = 1.6;

export const slotNumber = (paletteId: number): number => paletteId + 1;

export const labelFontSize = (diameter: number, text: string): number =>
  diameter * (text.length <= 1 ? 0.62 : 0.46);

export function labelFor(diameter: number, paletteId: number, scale: number) {
  const text = String(slotNumber(paletteId));
  const fontMm = labelFontSize(diameter, text) * scale;
  return { text, fontMm, readable: fontMm >= MIN_LABEL_MM };
}

export function unreadableLabelCount(art: Artwork): number {
  let n = 0;
  for (let i = 0; i < art.dots.count; i++) {
    const id = art.dots.paletteId[i];
    if (id >= 0 && !labelFor(art.dots.d[i], id, 1).readable) n++;
  }
  return n;
}

/** Scale (rounded up to 0.1) at which every label reaches the readable size. */
export function enlargementFactor(art: Artwork): number {
  let f = 1;
  for (let i = 0; i < art.dots.count; i++) {
    const id = art.dots.paletteId[i];
    if (id < 0) continue;
    const size = labelFontSize(art.dots.d[i], String(slotNumber(id)));
    if (size > 0) f = Math.max(f, MIN_LABEL_MM / size);
  }
  return Math.ceil(f * 10) / 10;
}
