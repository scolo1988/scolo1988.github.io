import { Alert, Button, Progress, Stack, Text } from '@mantine/core';
import { useMemo, useState, type RefObject } from 'react';
import type { ExportRequest } from '../engine/export';
import { enlargementFactor, unreadableLabelCount } from '../engine/labels';
import { DEFAULT_PDF_OPTIONS, tilingFor, type PdfOptions } from '../engine/pdf/pages';
import { pngSize } from '../engine/png-dpi';
import type { Artwork, RenderMode, TemplateStyle } from '../engine/types';
import type { EngineClient } from '../workers/engine-client';
import { Choice, PanelTitle, SelectField, SliderField, SwitchField } from './primitives';

const DPI_OPTIONS = [150, 300, 600] as const;

interface Props {
  artwork: Artwork;
  engine: RefObject<EngineClient | null>;
  outlineMm: number;
  templateStyle: TemplateStyle;
  onTemplateStyle: (s: TemplateStyle) => void;
}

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

export function ExportPanel({ artwork, engine, outlineMm, templateStyle, onTemplateStyle }: Props) {
  const [format, setFormat] = useState<'pdf' | 'png' | 'svg'>('pdf');
  const [pngMode, setPngMode] = useState<RenderMode>('artwork');
  const [dpi, setDpi] = useState<number>(300);
  const [transparent, setTransparent] = useState(false);
  const [svgStyle, setSvgStyle] = useState<'filled' | 'outlined'>('filled');
  const [svgNumbers, setSvgNumbers] = useState(false);
  const [pdf, setPdf] = useState<PdfOptions>(DEFAULT_PDF_OPTIONS);
  const [progress, setProgress] = useState<{ fraction: number; label: string } | null>(null);
  const [status, setStatus] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const isColor = artwork.isColor;
  const unreadable = useMemo(() => (isColor ? unreadableLabelCount(artwork) : 0), [artwork, isColor]);
  const enlarge = useMemo(() => (unreadable > 0 ? enlargementFactor(artwork) : 1), [artwork, unreadable]);
  const png = pngSize(artwork.layout.widthMm, artwork.layout.heightMm, dpi);
  const tiling = pdf.paper === 'single' ? null : tilingFor(artwork.layout.widthMm, artwork.layout.heightMm, pdf);
  const setPdfOption = <K extends keyof PdfOptions>(key: K, value: PdfOptions[K]) => setPdf((o) => ({ ...o, [key]: value }));
  const effectivePngMode: RenderMode = !isColor && pngMode === 'numbered' ? 'template' : pngMode;

  const showTemplateStyle =
    isColor && ((format === 'png' && effectivePngMode !== 'artwork') || (format === 'pdf' && pdf.content === 'template'));

  const run = async () => {
    const client = engine.current;
    if (!client) return;
    let request: ExportRequest;
    if (format === 'png') request = { format, mode: effectivePngMode, dpi, transparent, templateStyle, outlineMm };
    else if (format === 'svg')
      request = { format, style: svgStyle, numbered: isColor && svgStyle === 'outlined' && svgNumbers, transparent, outlineMm, onlySlot: null };
    else request = { format, options: { ...pdf, templateStyle, outlineMm, numbered: isColor && pdf.numbered } };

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

  return (
    <Stack gap="sm">
      <PanelTitle>Export</PanelTitle>
      <Choice
        value={format}
        options={[
          { value: 'pdf', label: 'PDF' },
          { value: 'png', label: 'PNG' },
          { value: 'svg', label: 'SVG' },
        ]}
        onChange={setFormat}
      />

      {format === 'png' && (
        <>
          <Choice<RenderMode>
            label="Content"
            value={effectivePngMode}
            options={[
              { value: 'artwork', label: 'Artwork' },
              { value: 'template', label: 'Template' },
              ...(isColor ? [{ value: 'numbered' as const, label: 'Numbered' }] : []),
            ]}
            onChange={setPngMode}
          />
          <Choice
            label="Resolution"
            value={dpi}
            options={DPI_OPTIONS.map((d) => ({ value: d, label: `${d} DPI` }))}
            onChange={setDpi}
          />
          <Text size="xs" c="dimmed" className="tabular">
            {png.width.toLocaleString()} × {png.height.toLocaleString()} px
            {png.reduced && ` · reduced to ${png.dpi} DPI (browser canvas limit); use PDF or SVG for full-size print`}
          </Text>
          <SwitchField label="Transparent background" checked={transparent} onChange={setTransparent} />
        </>
      )}

      {format === 'svg' && (
        <>
          <Choice
            label="Circles"
            value={svgStyle}
            options={[
              { value: 'filled', label: 'Filled' },
              { value: 'outlined', label: 'Outlined' },
            ]}
            onChange={setSvgStyle}
          />
          {isColor && svgStyle === 'outlined' && <SwitchField label="Color numbers" checked={svgNumbers} onChange={setSvgNumbers} />}
          <SwitchField label="Transparent background" checked={transparent} onChange={setTransparent} />
          <Text size="xs" c="dimmed">
            Vector circles in millimetres, grouped by color.
          </Text>
        </>
      )}

      {format === 'pdf' && (
        <>
          <Choice
            label="Content"
            value={pdf.content}
            options={[
              { value: 'template', label: 'Template' },
              { value: 'artwork', label: 'Finished art' },
            ]}
            onChange={(v) => setPdfOption('content', v)}
          />
          <SelectField
            label="Paper"
            tip="Letter and A4 split the artwork across pages at actual size. Single page makes one sheet the size of the canvas for large-format printers."
            value={pdf.paper}
            options={[
              { value: 'letter', label: 'US Letter (tiled)' },
              { value: 'a4', label: 'A4 (tiled)' },
              { value: 'single', label: 'Single large page' },
            ]}
            onChange={(v) => setPdfOption('paper', v)}
          />
          {tiling && (
            <>
              <Text size="xs" c="dimmed">
                {tiling.tiles.length} pages ({tiling.cols} × {tiling.rows},{' '}
                {tiling.pageWidthMm > tiling.pageHeightMm ? 'landscape' : 'portrait'}) per section
              </Text>
              <SliderField
                label="Page margin"
                value={pdf.marginMm}
                min={5}
                max={25}
                step={1}
                format={(v) => `${v} mm`}
                onChange={(v) => setPdfOption('marginMm', v)}
              />
              <SliderField
                label="Overlap"
                tip="Shared strip between neighbouring pages for trimming and taping."
                value={pdf.overlapMm}
                min={0}
                max={30}
                step={1}
                format={(v) => `${v} mm`}
                onChange={(v) => setPdfOption('overlapMm', v)}
              />
              <SwitchField label="Alignment marks" checked={pdf.alignmentMarks} onChange={(v) => setPdfOption('alignmentMarks', v)} />
              <SwitchField label="Page numbers" checked={pdf.pageNumbers} onChange={(v) => setPdfOption('pageNumbers', v)} />
            </>
          )}
          <SwitchField label="Cover sheet" checked={pdf.coverSheet} onChange={(v) => setPdfOption('coverSheet', v)} />
          {pdf.content === 'template' && (
            <>
              <SwitchField label="Finished reference page" checked={pdf.includeReference} onChange={(v) => setPdfOption('includeReference', v)} />
              {isColor && (
                <>
                  <SwitchField label="Numbered circles" checked={pdf.numbered} onChange={(v) => setPdfOption('numbered', v)} />
                  {!pdf.coverSheet && (
                    <SwitchField label="Color legend page" checked={pdf.includeLegend} onChange={(v) => setPdfOption('includeLegend', v)} />
                  )}
                  <SwitchField
                    label="Separate page set per color"
                    checked={pdf.perColorTemplates}
                    onChange={(v) => setPdfOption('perColorTemplates', v)}
                  />
                  {unreadable > 0 && (
                    <SwitchField
                      label={`Enlarged numbered reference (×${enlarge})`}
                      tip="Some dots are too small to print a legible number inside. This adds a scaled-up numbered copy."
                      checked={pdf.enlargedReference}
                      onChange={(v) => setPdfOption('enlargedReference', v)}
                    />
                  )}
                </>
              )}
            </>
          )}
        </>
      )}

      {showTemplateStyle && (
        <SelectField<TemplateStyle>
          label="Template circles"
          value={templateStyle}
          options={[
            { value: 'plain', label: 'Plain outlines' },
            { value: 'tinted', label: 'Light color tint' },
            { value: 'colored-outline', label: 'Colored outlines' },
          ]}
          onChange={onTemplateStyle}
        />
      )}

      {isColor && unreadable > 0 && (
        <Alert color="yellow" variant="light" p="xs">
          <Text size="xs">
            {unreadable.toLocaleString()} dots are too small for a readable number at actual size. Use the enlarged reference
            (PDF) or the legend.
          </Text>
        </Alert>
      )}

      {progress ? (
        <Stack gap={4} role="progressbar" aria-valuenow={Math.round(progress.fraction * 100)} aria-valuemin={0} aria-valuemax={100}>
          <Progress value={Math.max(3, progress.fraction * 100)} size="sm" animated />
          <Text size="xs" c="dimmed">
            {progress.label}
          </Text>
        </Stack>
      ) : (
        <Button onClick={run}>Download {format.toUpperCase()}</Button>
      )}

      {status && (
        <Text size="xs" c={status.kind === 'error' ? 'red' : 'dimmed'} role="status">
          {status.text}
        </Text>
      )}
    </Stack>
  );
}
