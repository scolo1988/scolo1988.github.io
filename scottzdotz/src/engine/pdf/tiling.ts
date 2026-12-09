export type Paper = 'letter' | 'a4' | 'legal' | 'folio' | 'single';

export const PAPER_SIZES = {
  letter: { w: 215.9, h: 279.4, label: 'US Letter' },
  a4: { w: 210, h: 297, label: 'A4' },
  legal: { w: 215.9, h: 355.6, label: 'US Legal' },
  folio: { w: 215.9, h: 330.2, label: '8.5 × 13 in' },
} as const;

export interface Tile {
  index: number;
  row: number;
  col: number;
  /** Top-left of this tile within the artwork, mm. */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Tiling {
  pageWidthMm: number;
  pageHeightMm: number;
  marginMm: number;
  overlapMm: number;
  cols: number;
  rows: number;
  tiles: Tile[];
}

/** Pages needed to cover `length` when each page shows `printable` and neighbors share `overlap`. */
export const tilesAlong = (length: number, printable: number, overlap: number): number =>
  length <= printable ? 1 : Math.ceil((length - overlap) / (printable - overlap));

export function tileLayout(
  artW: number,
  artH: number,
  pageW: number,
  pageH: number,
  margin: number,
  overlap: number,
): Tiling {
  const printW = pageW - 2 * margin;
  const printH = pageH - 2 * margin;
  const ov = Math.max(0, Math.min(overlap, printW / 2, printH / 2));
  const cols = tilesAlong(artW, printW, ov);
  const rows = tilesAlong(artH, printH, ov);
  const tiles: Tile[] = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const x = col * (printW - ov);
      const y = row * (printH - ov);
      tiles.push({ index: tiles.length, row, col, x, y, w: Math.min(printW, artW - x), h: Math.min(printH, artH - y) });
    }
  }
  return { pageWidthMm: pageW, pageHeightMm: pageH, marginMm: margin, overlapMm: ov, cols, rows, tiles };
}

/** Portrait or landscape, whichever needs fewer pages (portrait on ties). */
export function bestTiling(
  artW: number,
  artH: number,
  paper: Exclude<Paper, 'single'>,
  margin: number,
  overlap: number,
): Tiling {
  const { w, h } = PAPER_SIZES[paper];
  const portrait = tileLayout(artW, artH, w, h, margin, overlap);
  const landscape = tileLayout(artW, artH, h, w, margin, overlap);
  return landscape.tiles.length < portrait.tiles.length ? landscape : portrait;
}

export const singlePage = (w: number, h: number): Tiling => ({
  pageWidthMm: w,
  pageHeightMm: h,
  marginMm: 0,
  overlapMm: 0,
  cols: 1,
  rows: 1,
  tiles: [{ index: 0, row: 0, col: 0, x: 0, y: 0, w, h }],
});
