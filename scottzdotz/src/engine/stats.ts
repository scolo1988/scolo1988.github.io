import { dotColor } from './generate';
import type { Artwork } from './types';

export interface ColorCount {
  id: number;
  number: number;
  color: string;
  count: number;
}

export interface ArtStats {
  dotCount: number;
  widthMm: number;
  heightMm: number;
  minDiameterMm: number;
  maxDiameterMm: number;
  avgDiameterMm: number;
  spacingMm: number;
  colorCount: number;
  perColor: ColorCount[];
  coveragePct: number;
}

export function computeStats(art: Artwork): ArtStats {
  const { dots } = art;
  let min = Infinity;
  let max = 0;
  let sum = 0;
  let inkArea = 0;
  for (let i = 0; i < dots.count; i++) {
    const d = dots.d[i];
    if (d < min) min = d;
    if (d > max) max = d;
    sum += d;
    inkArea += (Math.PI * d * d) / 4;
  }

  const byId = new Map<number, ColorCount>();
  if (art.isColor) for (const p of art.palette) byId.set(p.id, { id: p.id, number: p.id + 1, color: p.color, count: 0 });
  else byId.set(-1, { id: -1, number: 1, color: art.foreground, count: 0 });
  for (let i = 0; i < dots.count; i++) {
    const id = dots.paletteId[i];
    const entry = byId.get(id);
    if (entry) entry.count++;
    else byId.set(id, { id, number: id + 1, color: dotColor(art, i), count: 1 });
  }

  const perColor = [...byId.values()];
  const area = art.layout.widthMm * art.layout.heightMm;
  return {
    dotCount: dots.count,
    widthMm: art.layout.widthMm,
    heightMm: art.layout.heightMm,
    minDiameterMm: dots.count ? min : 0,
    maxDiameterMm: max,
    avgDiameterMm: dots.count ? sum / dots.count : 0,
    spacingMm: art.spacingMm,
    colorCount: perColor.filter((c) => c.count > 0).length,
    perColor,
    coveragePct: area > 0 ? (inkArea / area) * 100 : 0,
  };
}
