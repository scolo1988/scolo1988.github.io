import { inkOn, tintHex } from '../color';
import { dotColor } from '../generate';
import { enlargementFactor, labelFor, slotNumber } from '../labels';
import { groupBySlot, TEMPLATE_PAPER, TEMPLATE_STROKE, TINT_ALPHA } from '../render-canvas';
import type { ArtStats } from '../stats';
import type { Artwork, Rect, TemplateStyle } from '../types';
import { bestTiling, PAPER_SIZES, singlePage, type Paper, type Tile, type Tiling } from './tiling';
import { PdfPage, writePdf, type PageContent } from './writer';

export interface PdfOptions {
  content: 'artwork' | 'template';
  paper: Paper;
  marginMm: number;
  overlapMm: number;
  alignmentMarks: boolean;
  pageNumbers: boolean;
  coverSheet: boolean;
  includeReference: boolean;
  includeLegend: boolean;
  perColorTemplates: boolean;
  enlargedReference: boolean;
  numbered: boolean;
  templateStyle: TemplateStyle;
  outlineMm: number;
  compress: boolean;
}

export const DEFAULT_PDF_OPTIONS: PdfOptions = {
  content: 'template',
  paper: 'single',
  marginMm: 10,
  overlapMm: 10,
  alignmentMarks: true,
  pageNumbers: true,
  coverSheet: true,
  includeReference: true,
  includeLegend: true,
  perColorTemplates: false,
  enlargedReference: false,
  numbered: true,
  templateStyle: 'filled',
  outlineMm: 0.2,
  compress: true,
};

const MUTED = '#6b6b6b';
const FAINT = '#9a9a9a';
const INK = '#222222';
const TITLE = '#111111';
const SCALE_BAR_MM = 20;

export function tilingFor(widthMm: number, heightMm: number, o: Pick<PdfOptions, 'paper' | 'marginMm' | 'overlapMm'>): Tiling {
  return o.paper === 'single' ? singlePage(widthMm, heightMm) : bestTiling(widthMm, heightMm, o.paper, o.marginMm, o.overlapMm);
}

interface DotPass {
  mode: 'artwork' | 'template';
  numbered: boolean;
  templateStyle: TemplateStyle;
  outlineMm: number;
  onlySlot: number | null;
  /** Only dots touching this artwork-space window are written. */
  window: Rect | null;
}

/** Write dots in artwork millimetres; `scale` is the current CTM scale so outlines keep their printed width. */
function drawDots(page: PdfPage, art: Artwork, o: DotPass, scale: number): number {
  const inWindow = (i: number) => {
    if (!o.window) return true;
    const r = art.dots.d[i] / 2;
    const x = art.dots.x[i];
    const y = art.dots.y[i];
    return x + r >= o.window.x && x - r <= o.window.x + o.window.w && y + r >= o.window.y && y - r <= o.window.y + o.window.h;
  };
  const groups = groupBySlot(art, o.onlySlot);
  let drawn = 0;
  for (const [, indices] of groups) {
    const color = dotColor(art, indices[0]);
    let any = false;
    for (const i of indices) {
      if (!inWindow(i)) continue;
      page.circle(art.dots.x[i], art.dots.y[i], art.dots.d[i] / 2);
      any = true;
      drawn++;
    }
    if (!any) continue;
    if (o.mode === 'artwork') {
      page.fillColor(color).fill();
      continue;
    }
    const colored = art.isColor && o.templateStyle !== 'plain';
    page.lineWidth(o.outlineMm / scale);
    page.strokeColor(colored && o.templateStyle === 'colored-outline' ? color : TEMPLATE_STROKE);
    if (colored && o.templateStyle === 'filled') page.fillColor(color).fillAndStroke();
    else if (colored && o.templateStyle === 'tinted') page.fillColor(tintHex(color, TINT_ALPHA)).fillAndStroke();
    else page.stroke();
  }
  if (o.mode === 'template' && o.numbered && art.isColor) {
    for (const [slot, indices] of groups) {
      if (slot < 0) continue;
      const filled = o.templateStyle === 'filled' && indices.length > 0;
      page.fillColor(filled ? inkOn(dotColor(art, indices[0]), TEMPLATE_STROKE) : TEMPLATE_STROKE);
      for (const i of indices) {
        if (!inWindow(i)) continue;
        const label = labelFor(art.dots.d[i], slot, 1);
        page.centeredText(label.text, art.dots.x[i], art.dots.y[i], label.fontMm);
      }
    }
  }
  return drawn;
}

/** Scaled-down finished artwork inside `box`; returns the scale used. */
function drawPreview(page: PdfPage, art: Artwork, box: Rect): number {
  const s = Math.min(box.w / art.layout.widthMm, box.h / art.layout.heightMm);
  const w = art.layout.widthMm * s;
  const h = art.layout.heightMm * s;
  const x = box.x + (box.w - w) / 2;
  page.save().translate(x, box.y, s);
  page.fillColor(art.background).rect(0, 0, art.layout.widthMm, art.layout.heightMm).fill();
  drawDots(page, art, { mode: 'artwork', numbered: false, templateStyle: 'plain', outlineMm: 0, onlySlot: null, window: null }, s);
  page.restore();
  page.strokeColor(FAINT).lineWidth(0.2).rect(x, box.y, w, h).stroke();
  return s;
}

/** Legend rows in up to 4 columns; returns the y below the last row. */
function drawLegend(page: PdfPage, art: Artwork, stats: ArtStats, x: number, y: number, width: number, bottom: number): number {
  const rowH = 7;
  const perCol = Math.max(1, Math.floor((bottom - y) / rowH));
  const cols = Math.min(4, Math.ceil(stats.perColor.length / perCol));
  const colW = width / Math.max(1, cols);
  stats.perColor.forEach((c, i) => {
    const col = Math.floor(i / perCol);
    if (col >= cols) return;
    const cx = x + col * colW;
    const cy = y + (i % perCol) * rowH;
    if (art.isColor) {
      page.strokeColor(TEMPLATE_STROKE).lineWidth(0.25).circle(cx + 2.5, cy + 2.5, 2.5).stroke();
      page.fillColor(TEMPLATE_STROKE).centeredText(String(c.number), cx + 2.5, cy + 2.5, 2.6);
    }
    const sx = cx + (art.isColor ? 7 : 0);
    page.fillColor(c.color).strokeColor(FAINT).lineWidth(0.2).rect(sx, cy, 9, 5).fillAndStroke();
    page.fillColor(INK).text(c.color.toUpperCase(), sx + 11, cy + 3.8, 3);
    page.fillColor(MUTED).text(`${c.count.toLocaleString('en-US')} dots`, sx + 29, cy + 3.8, 3);
  });
  return y + Math.min(stats.perColor.length, perCol) * rowH;
}

/** Size for the cover, reference and legend pages: the canvas sheet itself, unless it's poster-sized. */
const sheetSize = (paper: Paper, art: Artwork) => {
  if (paper !== 'single') return PAPER_SIZES[paper];
  const { widthMm: w, heightMm: h } = art.layout;
  if (Math.max(w, h) > 432 || Math.min(w, h) < 120) return PAPER_SIZES.letter;
  return { w: Math.min(w, h), h: Math.max(w, h) };
};

function summaryLines(s: ArtStats): string[] {
  const f = (v: number) => v.toFixed(1);
  return [
    `Size: ${f(s.widthMm)} × ${f(s.heightMm)} mm (${f(s.widthMm / 25.4)} × ${f(s.heightMm / 25.4)} in)`,
    `Dots: ${s.dotCount.toLocaleString('en-US')} · spacing ${s.spacingMm.toFixed(2)} mm`,
    `Dot diameter: ${s.minDiameterMm.toFixed(2)} – ${s.maxDiameterMm.toFixed(2)} mm (average ${s.avgDiameterMm.toFixed(2)} mm)`,
    `Colors: ${s.colorCount} · coverage ${s.coveragePct.toFixed(1)}%`,
  ];
}

function coverPage(art: Artwork, stats: ArtStats, paper: Paper, title: string): PageContent {
  const { w, h } = sheetSize(paper, art);
  const page = new PdfPage(w, h);
  const m = 15;
  page.fillColor(TITLE).text(title, m, m + 6, 8, 'left', true);
  const legendRows = art.isColor ? Math.min(stats.perColor.length, 16) : 1;
  const previewH = Math.max(60, h - m * 2 - 50 - legendRows * 3.5);
  const box = { x: m, y: m + 14, w: w - 2 * m, h: previewH };
  drawPreview(page, art, box);
  let y = box.y + Math.min(box.h, (art.layout.heightMm * box.w) / art.layout.widthMm) + 9;
  for (const line of summaryLines(stats)) {
    page.fillColor(INK).text(line, m, y, 3.4);
    y += 5.5;
  }
  drawLegend(page, art, stats, m, y + 2, w - 2 * m, h - m);
  return { widthMm: w, heightMm: h, content: page.toString() };
}

function referencePage(art: Artwork, paper: Paper): PageContent {
  const { w, h } = sheetSize(paper, art);
  const page = new PdfPage(w, h);
  const m = 15;
  page.fillColor(TITLE).text('Finished artwork reference', m, m + 5, 6, 'left', true);
  const s = drawPreview(page, art, { x: m, y: m + 12, w: w - 2 * m, h: h - 2 * m - 20 });
  page.fillColor(MUTED).text(`Shown at ${(s * 100).toFixed(1)}% of actual size`, m, h - m, 3.2);
  return { widthMm: w, heightMm: h, content: page.toString() };
}

function legendPage(art: Artwork, stats: ArtStats, paper: Paper): PageContent {
  const { w, h } = sheetSize(paper, art);
  const page = new PdfPage(w, h);
  const m = 15;
  page.fillColor(TITLE).text('Color legend', m, m + 5, 6, 'left', true);
  page.fillColor(MUTED).text('Paint each numbered circle with the matching color.', m, m + 12, 3.4);
  drawLegend(page, art, stats, m, m + 20, w - 2 * m, h - m);
  return { widthMm: w, heightMm: h, content: page.toString() };
}

function cornerCrops(page: PdfPage, x: number, y: number, w: number, h: number) {
  const gap = 1.5;
  const len = 5;
  page.strokeColor(TEMPLATE_STROKE).lineWidth(0.2);
  for (const [cx, cy, sx, sy] of [
    [x, y, -1, -1],
    [x + w, y, 1, -1],
    [x, y + h, -1, 1],
    [x + w, y + h, 1, 1],
  ]) {
    page.line(cx + sx * gap, cy, cx + sx * (gap + len), cy);
    page.line(cx, cy + sy * gap, cx, cy + sy * (gap + len));
  }
}

function registrationTarget(page: PdfPage, x: number, y: number) {
  page.strokeColor(TEMPLATE_STROKE).lineWidth(0.2).circle(x, y, 1.6).stroke();
  page.line(x - 3, y, x + 3, y).line(x, y - 3, x, y + 3);
}

/** Dashed ticks and targets where the next page's overlap begins. */
function overlapMarks(page: PdfPage, t: Tiling, tile: Tile) {
  const m = t.marginMm;
  const vx = tile.col + 1 < t.cols ? tile.w - t.overlapMm : null;
  const hy = tile.row + 1 < t.rows ? tile.h - t.overlapMm : null;
  page.dash(1.2, 1.2).strokeColor(FAINT).lineWidth(0.2);
  if (vx !== null) {
    page.line(m + vx, m - 6, m + vx, m - 1);
    page.line(m + vx, m + tile.h + 1, m + vx, m + tile.h + 6);
  }
  if (hy !== null) {
    page.line(m - 6, m + hy, m - 1, m + hy);
    page.line(m + tile.w + 1, m + hy, m + tile.w + 6, m + hy);
  }
  page.dash(0, 0);
  if (vx !== null) registrationTarget(page, m + vx, m / 2);
  if (hy !== null) registrationTarget(page, m / 2, m + hy);
}

interface TileSet {
  label: string;
  scale: number;
  onlySlot: number | null;
  mode: 'artwork' | 'template';
  numbered: boolean;
}

function tiledPages(art: Artwork, o: PdfOptions, set: TileSet): PageContent[] {
  const s = set.scale;
  const tiling = tilingFor(art.layout.widthMm * s, art.layout.heightMm * s, o);
  const m = tiling.marginMm;
  const tiled = o.paper !== 'single';
  return tiling.tiles.map((tile) => {
    const page = new PdfPage(tiling.pageWidthMm, tiling.pageHeightMm);
    page.save().clipRect(m, m, tile.w, tile.h).translate(m - tile.x, m - tile.y, s);
    page
      .fillColor(set.mode === 'artwork' ? art.background : TEMPLATE_PAPER)
      .rect(0, 0, art.layout.widthMm, art.layout.heightMm)
      .fill();
    drawDots(
      page,
      art,
      {
        mode: set.mode,
        numbered: set.numbered,
        templateStyle: o.templateStyle,
        outlineMm: o.outlineMm,
        onlySlot: set.onlySlot,
        window: { x: tile.x / s, y: tile.y / s, w: tile.w / s, h: tile.h / s },
      },
      s,
    );
    page.restore();

    if (tiled) {
      if (o.alignmentMarks) {
        cornerCrops(page, m, m, tile.w, tile.h);
        overlapMarks(page, tiling, tile);
      }
      const footerY = tiling.pageHeightMm - m / 2 + 1;
      if (o.pageNumbers)
        page
          .fillColor(MUTED)
          .text(
            `${set.label} · Page ${tile.index + 1} of ${tiling.tiles.length} · Row ${tile.row + 1}, Column ${tile.col + 1}`,
            tiling.pageWidthMm / 2,
            footerY,
            2.8,
            'center',
          );
      const barX = tiling.pageWidthMm - m - SCALE_BAR_MM;
      page.strokeColor(TEMPLATE_STROKE).lineWidth(0.3).line(barX, footerY - 1, barX + SCALE_BAR_MM, footerY - 1);
      page.line(barX, footerY - 2, barX, footerY).line(barX + SCALE_BAR_MM, footerY - 2, barX + SCALE_BAR_MM, footerY);
      page.fillColor(MUTED).text(s === 1 ? '20 mm' : '20 mm (scaled)', barX + SCALE_BAR_MM / 2, footerY - 2.4, 2.2, 'center');
      page
        .fillColor(MUTED)
        .text(s === 1 ? 'Print at 100% (actual size)' : `Enlarged ×${s} — not actual size`, m, footerY, 2.6);
    }
    return { widthMm: tiling.pageWidthMm, heightMm: tiling.pageHeightMm, content: page.toString() };
  });
}

export function buildPdfPages(art: Artwork, stats: ArtStats, o: PdfOptions): PageContent[] {
  const pages: PageContent[] = [];
  const template = o.content === 'template';
  const title = template ? 'Dot painting template' : 'Dot artwork';
  if (o.coverSheet) pages.push(coverPage(art, stats, o.paper, title));
  if (o.includeReference && template) pages.push(referencePage(art, o.paper));
  if (o.includeLegend && art.isColor && template && !o.coverSheet) pages.push(legendPage(art, stats, o.paper));

  const numbered = template && o.numbered && art.isColor;
  pages.push(
    ...tiledPages(art, o, {
      label: template ? 'Template' : 'Artwork',
      scale: 1,
      onlySlot: null,
      mode: template ? 'template' : 'artwork',
      numbered,
    }),
  );
  if (template && art.isColor && o.perColorTemplates) {
    for (const c of stats.perColor) {
      if (c.count === 0 || c.id < 0) continue;
      pages.push(
        ...tiledPages(art, o, {
          label: `Color ${slotNumber(c.id)} (${c.color.toUpperCase()})`,
          scale: 1,
          onlySlot: c.id,
          mode: 'template',
          numbered: false,
        }),
      );
    }
  }
  if (numbered && o.enlargedReference) {
    const f = enlargementFactor(art);
    if (f > 1)
      pages.push(
        ...tiledPages(art, o, { label: `Enlarged reference ×${f}`, scale: f, onlySlot: null, mode: 'template', numbered: true }),
      );
  }
  return pages;
}

export async function buildPdf(
  art: Artwork,
  stats: ArtStats,
  o: PdfOptions,
  onProgress?: (fraction: number) => void,
): Promise<Uint8Array> {
  const pages = buildPdfPages(art, stats, o);
  onProgress?.(0.4);
  return writePdf(pages, {
    compress: o.compress,
    title: o.content === 'template' ? 'Dot painting template' : 'Dot artwork',
    onProgress: (f) => onProgress?.(0.4 + f * 0.6),
  });
}
