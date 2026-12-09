import { Accordion, Button, FileButton, Group, SimpleGrid, Stack, Text, UnstyledButton } from '@mantine/core';
import { activeSizeMode, isColorMode } from '../engine/generate';
import type { ColorMode, Settings, SizeMode } from '../engine/types';
import { ACCEPTED_TYPES } from '../state/image';
import {
  COLOR_MODES,
  DIFFICULTIES,
  estimatedDots,
  fromUnit,
  MAX_TARGET_DOTS,
  MIN_CANVAS_MM,
  MIN_TARGET_DOTS,
  roundTo,
  setCanvasSize,
  setDifficulty,
  setGrid,
  setLockAspect,
  setMargin,
  setMaxRatio,
  setSpacing,
  setTargetCount,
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
  imageName: string | null;
  onFile: (file: File) => void;
  onSample: () => void;
}

const DEFAULT_OPEN = ['image', 'color', 'canvas', 'difficulty'];

export function SettingsPanel({ settings, update, imageSize, imageName, onFile, onSample }: Props) {
  const { canvas, dots, adjust, color } = settings;
  const isColor = isColorMode(color.mode);
  const sizeMode = activeSizeMode(settings);
  const unit = canvas.unit;
  const decimals = unitDecimals[unit];
  const shown = (mm: number) => roundTo(toUnit(mm, unit), decimals);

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
      <Accordion.Item value="image">
        <Accordion.Control>Image</Accordion.Control>
        <Accordion.Panel>
          <Stack gap="xs">
            <Text size="xs" c="dimmed" truncate="end" title={imageName ?? undefined}>
              {imageName ?? 'No image'}
              {imageSize && ` · ${imageSize.width}×${imageSize.height}px working copy`}
            </Text>
            <Group gap="xs" grow>
              <FileButton onChange={(f) => f && onFile(f)} accept={ACCEPTED_TYPES.join(',')}>
                {(props) => (
                  <Button size="xs" {...props}>
                    Upload photo
                  </Button>
                )}
              </FileButton>
              <Button size="xs" variant="default" onClick={onSample}>
                Use sample
              </Button>
            </Group>
            <Text size="xs" c="dimmed">
              PNG, JPG or WebP. You can also drop a file anywhere.
            </Text>
          </Stack>
        </Accordion.Panel>
      </Accordion.Item>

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
        <Accordion.Control>Canvas size</Accordion.Control>
        <Accordion.Panel>
          <Stack gap="sm">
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
              label="Lock to image proportions"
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
                  onClick={() => update('difficulty', (s) => setDifficulty(s, d.id, imageSize))}
                >
                  <Text size="xs" fw={dots.difficulty === d.id ? 700 : 500}>
                    {d.label}
                  </Text>
                  <Text size="xs" c="dimmed" className="tabular">
                    {d.targetDotCount.toLocaleString()} dots
                  </Text>
                </UnstyledButton>
              ))}
              <div className="difficulty" data-custom data-active={dots.difficulty === 'custom' || undefined}>
                <Text size="xs" fw={dots.difficulty === 'custom' ? 700 : 500}>
                  Custom
                </Text>
                <Text size="xs" c="dimmed">
                  {MIN_TARGET_DOTS}–{MAX_TARGET_DOTS.toLocaleString()}
                </Text>
              </div>
            </SimpleGrid>
            <CommitNumber
              label="Target dot count"
              tip="Spacing is calculated so the canvas holds about this many dots. Color count is set separately."
              value={dots.targetDotCount}
              min={MIN_TARGET_DOTS}
              max={MAX_TARGET_DOTS}
              decimals={0}
              onCommit={(v) => update('target', (s) => setTargetCount(s, v, imageSize))}
            />
            <Text size="xs" c="dimmed" className="tabular">
              Spacing {shown(dots.spacingMm)} {unit} · ≈{estimatedDots(settings, imageSize).toLocaleString()} grid points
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
              tip="Distance between grid rows/columns. Changing this switches difficulty to Custom."
              value={shown(dots.spacingMm)}
              min={shown(0.5)}
              decimals={decimals + 1}
              suffix={unit}
              onCommit={(v) => update('spacing', (s) => setSpacing(s, fromUnit(v, unit), imageSize))}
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
              onChange={(g) => update('grid', (s) => setGrid(s, g, imageSize))}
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
              onChange={(r) => update('maxRatio', (s) => setMaxRatio(s, r, imageSize))}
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
