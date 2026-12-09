import { useState, type RefObject } from 'react';
import type { ExportRequest } from '../engine/export';
import { DEFAULT_PDF_OPTIONS, type PdfOptions } from '../engine/pdf/pages';
import type { Artwork, RenderMode, TemplateStyle } from '../engine/types';
import type { EngineClient } from '../workers/engine-client';

export type ExportFormat = 'pdf' | 'png' | 'svg';

export const FORMAT_LABELS: Record<ExportFormat, string> = {
  pdf: 'PDF · printable template',
  png: 'PNG · image',
  svg: 'SVG · vector',
};

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const sizeLabel = (bytes: number) => (bytes > 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : `${Math.ceil(bytes / 1e3)} KB`);

/** Export options and the running export, shared by the Download button and the Export tab. */
export function useExporter(
  artwork: Artwork | null,
  engine: RefObject<EngineClient | null>,
  outlineMm: number,
  templateStyle: TemplateStyle,
) {
  const [format, setFormat] = useState<ExportFormat>('pdf');
  const [pngMode, setPngMode] = useState<RenderMode>('artwork');
  const [dpi, setDpi] = useState<number>(300);
  const [transparent, setTransparent] = useState(false);
  const [svgStyle, setSvgStyle] = useState<'filled' | 'outlined'>('filled');
  const [svgNumbers, setSvgNumbers] = useState(false);
  const [pdf, setPdf] = useState<PdfOptions>(DEFAULT_PDF_OPTIONS);
  const [progress, setProgress] = useState<{ fraction: number; label: string } | null>(null);
  const [status, setStatus] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const isColor = artwork?.isColor ?? false;
  const effectivePngMode: RenderMode = !isColor && pngMode === 'numbered' ? 'template' : pngMode;
  const setPdfOption = <K extends keyof PdfOptions>(key: K, value: PdfOptions[K]) => setPdf((o) => ({ ...o, [key]: value }));

  const run = async (as: ExportFormat = format) => {
    const client = engine.current;
    if (!client || !artwork || progress) return;
    setFormat(as);
    let request: ExportRequest;
    if (as === 'png') request = { format: as, mode: effectivePngMode, dpi, transparent, templateStyle, outlineMm };
    else if (as === 'svg')
      request = { format: as, style: svgStyle, numbered: isColor && svgStyle === 'outlined' && svgNumbers, transparent, outlineMm, onlySlot: null };
    else request = { format: as, options: { ...pdf, templateStyle, outlineMm, numbered: isColor && pdf.numbered } };

    setStatus(null);
    setProgress({ fraction: 0, label: 'Starting' });
    try {
      const result = await client.export(artwork, request, (fraction, label) => setProgress({ fraction, label }));
      download(result.blob, result.filename);
      setStatus({ kind: 'ok', text: `Saved ${result.filename} (${sizeLabel(result.blob.size)}).${result.note ? ` ${result.note}` : ''}` });
    } catch (err) {
      setStatus({ kind: 'error', text: err instanceof Error ? err.message : 'Export failed.' });
    } finally {
      setProgress(null);
    }
  };

  return {
    format,
    setFormat,
    pngMode: effectivePngMode,
    setPngMode,
    dpi,
    setDpi,
    transparent,
    setTransparent,
    svgStyle,
    setSvgStyle,
    svgNumbers,
    setSvgNumbers,
    pdf,
    setPdfOption,
    progress,
    status,
    dismissStatus: () => setStatus(null),
    run,
  };
}

export type Exporter = ReturnType<typeof useExporter>;
