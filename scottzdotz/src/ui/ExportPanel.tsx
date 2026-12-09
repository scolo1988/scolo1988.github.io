import { Alert, Button, Progress, Stack, Text } from '@mantine/core';
import { useMemo } from 'react';
import { enlargementFactor, unreadableLabelCount } from '../engine/labels';
import { tilingFor } from '../engine/pdf/pages';
import { pngSize } from '../engine/png-dpi';
import { sizeLabel } from '../state/settings';
import type { Artwork, RenderMode, TemplateStyle } from '../engine/types';
import { Choice, SelectField, SliderField, SwitchField } from './primitives';
import type { Exporter } from './useExporter';

const DPI_OPTIONS = [150, 300, 600] as const;

interface Props {
  artwork: Artwork;
  exporter: Exporter;
  templateStyle: TemplateStyle;
  onTemplateStyle: (s: TemplateStyle) => void;
}

export function ExportPanel({ artwork, exporter: ex, templateStyle, onTemplateStyle }: Props) {
  const { format, pdf, dpi, progress, status } = ex;
  const isColor = artwork.isColor;
  const unreadable = useMemo(() => (isColor ? unreadableLabelCount(artwork) : 0), [artwork, isColor]);
  const enlarge = useMemo(() => (unreadable > 0 ? enlargementFactor(artwork) : 1), [artwork, unreadable]);
  const png = pngSize(artwork.layout.widthMm, artwork.layout.heightMm, dpi);
  const sheetLabel = sizeLabel(artwork.layout.widthMm, artwork.layout.heightMm);
  const tiling = pdf.paper === 'single' ? null : tilingFor(artwork.layout.widthMm, artwork.layout.heightMm, pdf);
  const setPdfOption = ex.setPdfOption;
  const effectivePngMode = ex.pngMode;

  const showTemplateStyle =
    isColor && ((format === 'png' && effectivePngMode !== 'artwork') || (format === 'pdf' && pdf.content === 'template'));

  return (
    <Stack gap="sm">
      <Choice
        value={format}
        options={[
          { value: 'pdf', label: 'PDF' },
          { value: 'png', label: 'PNG' },
          { value: 'svg', label: 'SVG' },
        ]}
        onChange={ex.setFormat}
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
            onChange={ex.setPngMode}
          />
          <Choice
            label="Resolution (pixels per inch)"
            value={dpi}
            options={DPI_OPTIONS.map((d) => ({ value: d, label: `${d} ppi` }))}
            onChange={ex.setDpi}
          />
          <Text size="xs" c="dimmed" className="tabular">
            {png.width.toLocaleString()} × {png.height.toLocaleString()} px
            {png.reduced && ` · reduced to ${png.dpi} ppi (browser canvas limit); use PDF or SVG for full-size print`}
          </Text>
          <SwitchField label="Transparent background" checked={ex.transparent} onChange={ex.setTransparent} />
        </>
      )}

      {format === 'svg' && (
        <>
          <Choice
            label="Circles"
            value={ex.svgStyle}
            options={[
              { value: 'filled', label: 'Filled' },
              { value: 'outlined', label: 'Outlined' },
            ]}
            onChange={ex.setSvgStyle}
          />
          {isColor && ex.svgStyle === 'outlined' && <SwitchField label="Color numbers" checked={ex.svgNumbers} onChange={ex.setSvgNumbers} />}
          <SwitchField label="Transparent background" checked={ex.transparent} onChange={ex.setTransparent} />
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
            label="Pages"
            tip="One sheet prints the whole canvas on a single page of exactly that size. Tiled splits a big canvas across smaller sheets at actual size, to trim and tape together."
            value={pdf.paper}
            options={[
              { value: 'single', label: `One ${sheetLabel} sheet` },
              { value: 'letter', label: 'Tiled on Letter (8.5 × 11)' },
              { value: 'folio', label: 'Tiled on 8.5 × 13' },
              { value: 'legal', label: 'Tiled on Legal (8.5 × 14)' },
              { value: 'a4', label: 'Tiled on A4' },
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
            { value: 'filled', label: 'Full color' },
            { value: 'tinted', label: 'Light color tint' },
            { value: 'colored-outline', label: 'Colored outlines' },
            { value: 'plain', label: 'Plain outlines' },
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
        <Button onClick={() => void ex.run()}>Download {format.toUpperCase()}</Button>
      )}

      {status && (
        <Text size="xs" c={status.kind === 'error' ? 'red' : 'dimmed'} role="status">
          {status.text}
        </Text>
      )}
    </Stack>
  );
}
