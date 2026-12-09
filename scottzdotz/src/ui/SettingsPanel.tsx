import { Accordion, Button, SimpleGrid, Stack, Text, UnstyledButton } from '@mantine/core';
import { activeSizeMode, isColorMode } from '../engine/generate';
import type { ColorMode, Settings, SizeMode } from '../engine/types';
import {
  COLOR_MODES,
  DIFFICULTIES,
  estimatedDots,
  fromUnit,
  matchPreset,
  MAX_DPI,
  MIN_CANVAS_MM,
  MIN_DPI,
  roundTo,
  setCanvasSize,
  setDifficulty,
  setDotsPerInch,
  setLockAspect,
  setMargin,
  setSizePreset,
  setSpacing,
  SIZE_PRESETS,
  dpiToSpacing,
  spacingToDpi,
  swapOrientation,
  toUnit,
  unitDecimals,
  type ImageSize,
} from '../state/settings';
import type { Update } from '../state/useDotArt';
import { Choice, ColorField, CommitNumber, percent, SelectField, signedPercent, SliderField, SwitchField } from './primitives';

interface Props {
  settings: Settings;
  update: Update;
  imageSize: ImageSize | null;
}

const DEFAULT_OPEN = ['color', 'canvas', 'difficulty'];

export function SettingsPanel({ settings, update, imageSize }: Props) {
  const { canvas, dots, adjust, color } = settings;
  const isColor = isColorMode(color.mode);
  const sizeMode = activeSizeMode(settings);
  const unit = canvas.unit;
  const decimals = unitDecimals[unit];
  const shown = (mm: number) => roundTo(toUnit(mm, unit), decimals);
  const preset = matchPreset(canvas.widthMm, canvas.heightMm);
  const landscape = canvas.widthMm > canvas.heightMm;
  const dpi = spacingToDpi(dots.spacingMm);
  const dotsAt = (spacingMm: number) => estimatedDots({ ...settings, dots: { ...dots, spacingMm } }, imageSize);

  const patchDots = (key: string, patch: Partial<Settings['dots']>) =>
    update(key, (s) => ({ ...s, dots: { ...s.dots, ...patch } }));
  const patchAdjust = (key: string, patch: Partial<Settings['adjust']>) =>
    update(key, (s) => ({ ...s, adjust: { ...s.adjust, ...patch } }));
  const patchColor = (key: string, patch: Partial<Settings['color']>) =>
    update(key, (s) => ({ ...s, color: { ...s.color, ...patch } }));
  const patchCanvas = (key: string, patch: Partial<Settings['canvas']>) =>
    update(key, (s) => ({ ...s, canvas: { ...s.canvas, ...patch } }));
  const setSizeMode = (mode: SizeMode) =>
    patchDots('sizeMode', isColor ? { colorSizeMode: mode } : { bwSizeMode: mode });

  return (
    <Accordion multiple defaultValue={DEFAULT_OPEN} variant="default" chevronPosition="right">
      <Accordion.Item value="color">
        <Accordion.Control>Color mode</Accordion.Control>
        <Accordion.Panel>
          <Stack gap="sm">
            <Choice<ColorMode>
              tip="Black & white makes a halftone. A color count makes a numbered dot-painting palette."
              label="Colors"
              value={color.mode}
              options={COLOR_MODES}
              onChange={(mode) => patchColor('colorMode', { mode })}
            />
            {isColor ? (
              <>
                <ColorField
                  label="Background"
                  tip="Canvas color behind the dots. Not counted in the palette."
                  value={color.background}
                  onChange={(background) => patchColor('background', { background })}
                />
                <Choice<SizeMode>
                  label="Dot size"
                  tip="Fixed: every dot is the maximum size. Variable: dots that contrast more with the background are larger."
                  value={sizeMode}
                  options={[
                    { value: 'fixed', label: 'Fixed' },
                    { value: 'variable', label: 'Variable' },
                  ]}
                  onChange={setSizeMode}
                />
              </>
            ) : (
              <>
                <SimpleGrid cols={2} spacing="xs">
                  <ColorField label="Dots" value={color.foreground} onChange={(foreground) => patchColor('foreground', { foreground })} />
                  <ColorField label="Background" value={color.background} onChange={(background) => patchColor('background', { background })} />
                </SimpleGrid>
                <SwitchField
                  label="Invert tones"
                  tip="Light areas get large dots instead of dark areas."
                  checked={adjust.invert}
                  onChange={(invert) => patchAdjust('invert', { invert })}
                />
              </>
            )}
          </Stack>
        </Accordion.Panel>
      </Accordion.Item>

      <Accordion.Item value="canvas">
        <Accordion.Control>Size</Accordion.Control>
        <Accordion.Panel>
          <Stack gap="sm">
            <SelectField
              label="Paper / canvas size"
              tip="Standard sizes print 1:1 on that sheet. The photo fills the sheet; use Crop to choose what's kept."
              value={preset?.id ?? 'custom'}
              options={[...SIZE_PRESETS.map((p) => ({ value: p.id, label: p.label })), { value: 'custom', label: 'Custom size' }]}
              onChange={(id) => id !== 'custom' && update('size', (s) => setSizePreset(s, id, imageSize))}
            />
            {canvas.widthMm !== canvas.heightMm && (
              <Choice
                label="Orientation"
                value={landscape ? 'landscape' : 'portrait'}
                options={[
                  { value: 'portrait', label: 'Portrait' },
                  { value: 'landscape', label: 'Landscape' },
                ]}
                onChange={(o) => (o === 'landscape') !== landscape && update('orientation', swapOrientation)}
              />
            )}
            <Choice
              label="Units"
              value={unit}
              options={[
                { value: 'mm', label: 'mm' },
                { value: 'cm', label: 'cm' },
                { value: 'in', label: 'in' },
              ]}
              onChange={(u) => patchCanvas('unit', { unit: u })}
            />
            <SimpleGrid cols={2} spacing="xs">
              <CommitNumber
                label="Width"
                value={shown(canvas.widthMm)}
                min={shown(MIN_CANVAS_MM)}
                decimals={decimals}
                suffix={unit}
                onCommit={(v) => update('width', (s) => setCanvasSize(s, { widthMm: fromUnit(v, unit) }, imageSize))}
              />
              <CommitNumber
                label="Height"
                value={shown(canvas.heightMm)}
                min={shown(MIN_CANVAS_MM)}
                decimals={decimals}
                suffix={unit}
                onCommit={(v) => update('height', (s) => setCanvasSize(s, { heightMm: fromUnit(v, unit) }, imageSize))}
              />
            </SimpleGrid>
            <SwitchField
              label="Custom: match photo proportions"
              checked={canvas.lockAspect}
              onChange={(v) => update('lockAspect', (s) => setLockAspect(s, v, imageSize))}
            />
            <Choice
              label="Image placement"
              tip="Fit shows the whole image (may leave empty bands). Fill covers the canvas, trimming the overflow evenly. Crop covers the canvas around a focal point you choose."
              value={canvas.fit}
              options={[
                { value: 'fit', label: 'Fit' },
                { value: 'fill', label: 'Fill' },
                { value: 'crop', label: 'Crop' },
              ]}
              onChange={(fit) => patchCanvas('fit', { fit })}
            />
            {canvas.fit === 'crop' && (
              <SimpleGrid cols={2} spacing="xs">
                <SliderField label="Focus X" value={canvas.cropX} min={0} max={1} step={0.01} format={percent} onChange={(cropX) => patchCanvas('cropX', { cropX })} />
                <SliderField label="Focus Y" value={canvas.cropY} min={0} max={1} step={0.01} format={percent} onChange={(cropY) => patchCanvas('cropY', { cropY })} />
              </SimpleGrid>
            )}
          </Stack>
        </Accordion.Panel>
      </Accordion.Item>

      <Accordion.Item value="difficulty">
        <Accordion.Control>Difficulty</Accordion.Control>
        <Accordion.Panel>
          <Stack gap="sm">
            <SimpleGrid cols={2} spacing={6}>
              {DIFFICULTIES.map((d) => (
                <UnstyledButton
                  key={d.id}
                  className="difficulty"
                  data-active={dots.difficulty === d.id || undefined}
                  aria-pressed={dots.difficulty === d.id}
                  onClick={() => update('difficulty', (s) => setDifficulty(s, d.id))}
                >
                  <Text size="xs" fw={dots.difficulty === d.id ? 700 : 500}>
                    {d.label} · {d.dotsPerInch}/in
                  </Text>
                  <Text size="xs" c="dimmed" className="tabular">
                    ≈{dotsAt(dpiToSpacing(d.dotsPerInch)).toLocaleString()} dots
                  </Text>
                </UnstyledButton>
              ))}
              <div className="difficulty" data-custom data-active={dots.difficulty === 'custom' || undefined}>
                <Text size="xs" fw={dots.difficulty === 'custom' ? 700 : 500}>
                  Custom
                </Text>
                <Text size="xs" c="dimmed">
                  any density below
                </Text>
              </div>
            </SimpleGrid>
            <CommitNumber
              label="Dots per inch"
              tip="How many dots fit along one inch of a row. Density stays the same whatever the paper size, so bigger sheets get more dots."
              value={roundTo(dpi, 2)}
              min={MIN_DPI}
              max={roundTo(MAX_DPI, 1)}
              decimals={2}
              suffix="/in"
              onCommit={(v) => update('dpi', (s) => setDotsPerInch(s, v))}
            />
            <Text size="xs" c="dimmed" className="tabular">
              Dots {shown(dots.spacingMm)} {unit} apart · ≈{estimatedDots(settings, imageSize).toLocaleString()} dots on this canvas
            </Text>
          </Stack>
        </Accordion.Panel>
      </Accordion.Item>

      <Accordion.Item value="adjust">
        <Accordion.Control>Image adjustments</Accordion.Control>
        <Accordion.Panel>
          <Stack gap="sm">
            <SliderField label="Brightness" value={adjust.brightness} min={-1} max={1} step={0.01} format={signedPercent} onChange={(brightness) => patchAdjust('brightness', { brightness })} />
            <SliderField label="Contrast" value={adjust.contrast} min={-1} max={1} step={0.01} format={signedPercent} onChange={(contrast) => patchAdjust('contrast', { contrast })} />
            <SliderField
              label="Gamma"
              tip="Above 1 lightens midtones, below 1 darkens them."
              value={adjust.gamma}
              min={0.2}
              max={3}
              step={0.01}
              format={(v) => v.toFixed(2)}
              onChange={(gamma) => patchAdjust('gamma', { gamma })}
            />
            {isColor && (
              <SliderField label="Saturation" value={adjust.saturation} min={-1} max={1} step={0.01} format={signedPercent} onChange={(saturation) => patchAdjust('saturation', { saturation })} />
            )}
            <SliderField label="Sharpen" value={adjust.sharpen} min={0} max={2} step={0.05} format={(v) => v.toFixed(2)} onChange={(sharpen) => patchAdjust('sharpen', { sharpen })} />
            {isColor && <SwitchField label="Invert image" checked={adjust.invert} onChange={(invert) => patchAdjust('invert', { invert })} />}
            <Button
              size="xs"
              variant="subtle"
              color="gray"
              onClick={() =>
                update('adjustReset', (s) => ({
                  ...s,
                  adjust: { brightness: 0, contrast: 0, gamma: 1, saturation: 0, sharpen: 0, invert: false },
                }))
              }
            >
              Reset adjustments
            </Button>
          </Stack>
        </Accordion.Panel>
      </Accordion.Item>

      <Accordion.Item value="advanced">
        <Accordion.Control>Advanced</Accordion.Control>
        <Accordion.Panel>
          <Stack gap="sm">
            <CommitNumber
              label="Dot spacing"
              tip="Distance between grid rows/columns: the same setting as dots per inch, in your units."
              value={shown(dots.spacingMm)}
              min={shown(0.5)}
              decimals={decimals + 1}
              suffix={unit}
              onCommit={(v) => update('spacing', (s) => setSpacing(s, fromUnit(v, unit)))}
            />
            <SelectField
              label="Grid"
              tip="Square: rows and columns. Diagonal: a checkerboard (every other point). Staggered: alternate rows shifted half a step (hexagonal packing)."
              value={dots.gridType}
              options={[
                { value: 'square', label: 'Square' },
                { value: 'diagonal', label: 'Diagonal' },
                { value: 'staggered', label: 'Staggered (hex)' },
              ]}
              onChange={(gridType) => patchDots('grid', { gridType })}
            />
            <SliderField label="Grid rotation" value={dots.rotationDeg} min={0} max={90} step={1} format={(v) => `${v}°`} onChange={(rotationDeg) => patchDots('rotation', { rotationDeg })} />
            <SliderField
              label="Max dot size"
              tip="Largest diameter as a share of the distance to the nearest neighbouring dot. Capped below 100% so dots never touch."
              value={dots.maxDiameterRatio}
              min={0.3}
              max={0.99}
              step={0.01}
              format={percent}
              onChange={(maxDiameterRatio) => patchDots('maxRatio', { maxDiameterRatio })}
            />
            {!isColor && (
              <Choice<SizeMode>
                label="Dot size"
                value={sizeMode}
                options={[
                  { value: 'variable', label: 'Variable' },
                  { value: 'fixed', label: 'Fixed' },
                ]}
                onChange={setSizeMode}
              />
            )}
            {sizeMode === 'variable' && (
              <>
                <CommitNumber
                  label="Min dot diameter"
                  value={shown(dots.minDiameterMm)}
                  min={0}
                  decimals={decimals + 1}
                  suffix={unit}
                  onCommit={(v) => patchDots('minD', { minDiameterMm: fromUnit(v, unit) })}
                />
                <Choice
                  label="Size steps"
                  tip="Discrete snaps sizes to a few levels, handy when painting with a set of dotting tools."
                  value={dots.sizeSteps}
                  options={[
                    { value: 'continuous', label: 'Continuous' },
                    { value: 'discrete', label: 'Discrete' },
                  ]}
                  onChange={(sizeSteps) => patchDots('steps', { sizeSteps })}
                />
                {dots.sizeSteps === 'discrete' && (
                  <SliderField label="Levels" value={dots.discreteLevels} min={2} max={12} step={1} onChange={(discreteLevels) => patchDots('levels', { discreteLevels })} />
                )}
              </>
            )}
            <SliderField
              label="Visibility threshold"
              tip="Tones lighter than this get no dot at all."
              value={dots.visibleThreshold}
              min={0}
              max={0.5}
              step={0.01}
              format={percent}
              onChange={(visibleThreshold) => patchDots('threshold', { visibleThreshold })}
            />
            <CommitNumber
              label="Template outline"
              tip="Line thickness of the printed circles."
              value={roundTo(dots.outlineMm, 2)}
              min={0.05}
              max={2}
              decimals={2}
              suffix="mm"
              onCommit={(outlineMm) => patchDots('outline', { outlineMm })}
            />
            <CommitNumber
              label="Margin"
              tip="Blank border around the artwork."
              value={shown(canvas.marginMm)}
              min={0}
              decimals={decimals}
              suffix={unit}
              onCommit={(v) => update('margin', (s) => setMargin(s, fromUnit(v, unit), imageSize))}
            />
          </Stack>
        </Accordion.Panel>
      </Accordion.Item>
    </Accordion>
  );
}
