import { exportSvg, type SvgOptions } from './export-svg';
import { mmToPx } from './format';
import { buildPdf, type PdfOptions } from './pdf/pages';
import { injectPhys, pngSize } from './png-dpi';
import { drawArtwork } from './render-canvas';
import { computeStats } from './stats';
import type { Artwork, RenderMode, TemplateStyle } from './types';

export type ExportRequest =
  | {
      format: 'png';
      mode: RenderMode;
      dpi: number;
      transparent: boolean;
      templateStyle: TemplateStyle;
      outlineMm: number;
    }
  | ({ format: 'svg' } & SvgOptions)
  | { format: 'pdf'; options: PdfOptions };

export interface ExportResult {
  blob: Blob;
  filename: string;
  note?: string;
}

export interface DrawingSurface {
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
  toBlob(): Promise<Blob>;
}

export type SurfaceFactory = (width: number, height: number) => DrawingSurface;
export type ProgressFn = (fraction: number, label: string) => void;

const today = () => new Date().toISOString().slice(0, 10);

export const exportBaseName = (art: Artwork, date = today()): string =>
  `dot-art-${Math.round(art.layout.widthMm)}x${Math.round(art.layout.heightMm)}mm-${date}`;

export async function runExport(
  art: Artwork,
  req: ExportRequest,
  makeSurface: SurfaceFactory,
  progress: ProgressFn,
): Promise<ExportResult> {
  const base = exportBaseName(art);

  if (req.format === 'svg') {
    progress(0.2, 'Writing SVG');
    const svg = exportSvg(art, req);
    progress(1, 'Done');
    const variant = req.style === 'outlined' ? (req.numbered ? 'numbered' : 'template') : 'artwork';
    return { blob: new Blob([svg], { type: 'image/svg+xml' }), filename: `${base}-${variant}.svg` };
  }

  if (req.format === 'pdf') {
    progress(0.05, 'Laying out pages');
    const bytes = await buildPdf(art, computeStats(art), req.options, (f) => progress(f, 'Writing PDF'));
    const variant = req.options.content === 'template' ? 'template' : 'artwork';
    const paper = req.options.paper === 'single' ? 'actual-size' : `tiled-${req.options.paper}`;
    return { blob: new Blob([bytes as BlobPart], { type: 'application/pdf' }), filename: `${base}-${variant}-${paper}.pdf` };
  }

  const size = pngSize(art.layout.widthMm, art.layout.heightMm, req.dpi);
  progress(0.1, `Rendering ${size.width.toLocaleString()} × ${size.height.toLocaleString()} px`);
  const surface = makeSurface(size.width, size.height);
  drawArtwork(surface.ctx, art, {
    mode: req.mode,
    scale: mmToPx(1, size.dpi),
    offsetX: 0,
    offsetY: 0,
    transparent: req.transparent,
    highlight: null,
    templateStyle: req.templateStyle,
    outlineMm: req.outlineMm,
    minLabelPx: 0,
  });
  progress(0.7, 'Encoding PNG');
  const png = await surface.toBlob();
  const bytes = injectPhys(new Uint8Array(await png.arrayBuffer()), size.dpi);
  progress(1, 'Done');
  return {
    blob: new Blob([bytes as BlobPart], { type: 'image/png' }),
    filename: `${base}-${req.mode}-${size.dpi}dpi.png`,
    note: size.reduced ? `Reduced to ${size.dpi} DPI to stay within browser canvas limits.` : undefined,
  };
}
