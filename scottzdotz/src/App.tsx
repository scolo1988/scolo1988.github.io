import {
  ActionIcon,
  Anchor,
  AppShell,
  Button,
  Drawer,
  FileButton,
  Group,
  Menu,
  Notification,
  Paper,
  Progress,
  SegmentedControl,
  Stack,
  Tabs,
  Text,
  Title,
  Tooltip,
  useComputedColorScheme,
  useMantineColorScheme,
} from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { useEffect, useState, type DragEvent, type ReactNode } from 'react';
import { isIdentityAdjust } from './engine/adjust';
import { isColorMode } from './engine/generate';
import { withOverride } from './engine/palette';
import type { TemplateStyle } from './engine/types';
import { ACCEPTED_TYPES } from './state/image';
import { sizeLabel, spacingToDpi } from './state/settings';
import { useDotArt } from './state/useDotArt';
import { CropModal } from './ui/CropModal';
import { ExportPanel } from './ui/ExportPanel';
import { PalettePanel } from './ui/PalettePanel';
import { Choice } from './ui/primitives';
import { SettingsPanel } from './ui/SettingsPanel';
import { StatsPanel } from './ui/StatsPanel';
import { FORMAT_LABELS, useExporter, type ExportFormat } from './ui/useExporter';
import { Viewer, type CompareMode, type ViewMode } from './ui/Viewer';

const ACCEPT = ACCEPTED_TYPES.join(',');
type DrawerTab = 'settings' | 'export' | 'palette' | 'stats';

function HeaderButton({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <Tooltip label={label}>
      <ActionIcon variant="subtle" color="gray" size="lg" aria-label={label} onClick={onClick} disabled={disabled} fz="lg">
        {children}
      </ActionIcon>
    </Tooltip>
  );
}

function Logo({ size = 20 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden>
      {[0, 1, 2].flatMap((row) =>
        [0, 1, 2].map((col) => (
          <circle key={`${row}${col}`} cx={5 + col * 7} cy={5 + row * 7} r={1.2 + ((row + col) % 3) * 0.9} fill="currentColor" />
        )),
      )}
    </svg>
  );
}

function EmptyState({ onFile, onSample }: { onFile: (f: File) => void; onSample: () => void }) {
  return (
    <div className="empty">
      <Paper className="empty-card" radius="lg" p="xl" withBorder>
        <Stack align="center" gap="md">
          <Text c="indigo">
            <Logo size={56} />
          </Text>
          <Title order={2} ta="center">
            Turn a photo into dot art
          </Title>
          <Text c="dimmed" ta="center" maw={380}>
            Upload a photo, tweak the preview, then download a printable template or the finished art.
          </Text>
          <FileButton onChange={(f) => f && onFile(f)} accept={ACCEPT}>
            {(props) => (
              <Button {...props} size="lg" radius="xl" px={36}>
                Upload photo
              </Button>
            )}
          </FileButton>
          <Text size="sm" c="dimmed">
            or drop an image anywhere · PNG, JPG or WebP
          </Text>
          <Anchor component="button" size="sm" onClick={onSample}>
            Try a sample image
          </Anchor>
          <Text size="xs" c="dimmed" ta="center">
            Everything runs in your browser. Your photo is never uploaded anywhere.
          </Text>
        </Stack>
      </Paper>
    </div>
  );
}

export function App() {
  const dot = useDotArt();
  const { settings, artwork, stats, image } = dot;
  const isColor = isColorMode(settings.color.mode);
  const hasAdjust = !isIdentityAdjust(settings.adjust);
  const [view, setView] = useState<ViewMode>('artwork');
  const [compare, setCompare] = useState<CompareMode>('off');
  const [highlight, setHighlight] = useState<number | null>(null);
  const [templateStyle, setTemplateStyle] = useState<TemplateStyle>('filled');
  const [dragging, setDragging] = useState(false);
  const [drawer, setDrawer] = useState<DrawerTab | null>(null);
  const [cropping, setCropping] = useState(false);
  const exporter = useExporter(artwork, dot.engine, settings.dots.outlineMm, templateStyle);
  const { setColorScheme } = useMantineColorScheme();
  const scheme = useComputedColorScheme('light');
  const narrow = useMediaQuery('(max-width: 40em)');

  let mode: ViewMode = view;
  if (!isColor && view === 'numbered') mode = 'template';
  if (!hasAdjust && view === 'adjusted') mode = 'artwork';
  const tab: DrawerTab | null = drawer === 'palette' && !isColor ? 'settings' : drawer;
  const activeHighlight = isColor && artwork && highlight !== null && highlight < artwork.palette.length ? highlight : null;
  const { undo, redo } = dot;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select')) return;
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z') return;
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void dot.loadFile(file);
  };

  const replaceColor = (id: number, color: string | null) =>
    dot.update(`palette-${id}`, (s) => ({ ...s, color: { ...s.color, paletteOverrides: withOverride(s.color.paletteOverrides, id, color) } }));

  const views: { value: ViewMode; label: string }[] = [
    { value: 'artwork', label: 'Dots' },
    { value: 'template', label: 'Template' },
    ...(isColor ? [{ value: 'numbered' as const, label: 'Numbered' }] : []),
    { value: 'original', label: 'Photo' },
    ...(hasAdjust ? [{ value: 'adjusted' as const, label: 'Adjusted' }] : []),
  ];

  const unit = settings.canvas.unit;
  const summary = stats
    ? [
        `${stats.dotCount.toLocaleString()} dots`,
        sizeLabel(stats.widthMm, stats.heightMm),
        `${Number(spacingToDpi(settings.dots.spacingMm).toFixed(2))} dots/in`,
        isColor ? `${stats.colorCount} colors` : 'black & white',
      ].join(' · ')
    : 'Generating…';

  const download = (as: ExportFormat) => void exporter.run(as);
  const busyExport = exporter.progress !== null;

  return (
    <AppShell header={{ height: 52 }} padding={0}>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(e) => e.currentTarget === e.target && setDragging(false)}
        onDrop={onDrop}
      >
        <AppShell.Header>
          <Group h="100%" px="sm" gap="xs" wrap="nowrap">
            <Group gap={8} wrap="nowrap">
              <Logo />
              <Text fw={600} visibleFrom="xs">
                Photo Dot Art
              </Text>
            </Group>
            <Group gap={2} ml="auto" wrap="nowrap">
              <HeaderButton label="Undo (Ctrl/⌘+Z)" onClick={undo} disabled={!dot.canUndo}>
                ↶
              </HeaderButton>
              <HeaderButton label="Redo (Ctrl/⌘+Shift+Z)" onClick={redo} disabled={!dot.canRedo}>
                ↷
              </HeaderButton>
              <HeaderButton
                label={scheme === 'dark' ? 'Light mode' : 'Dark mode'}
                onClick={() => setColorScheme(scheme === 'dark' ? 'light' : 'dark')}
              >
                {scheme === 'dark' ? '☀' : '☾'}
              </HeaderButton>
              <Button
                variant={drawer ? 'light' : 'default'}
                size="sm"
                ml={6}
                leftSection={<span aria-hidden>⚙</span>}
                onClick={() => setDrawer((d) => (d ? null : 'settings'))}
                aria-expanded={drawer !== null}
              >
                Settings
              </Button>
            </Group>
          </Group>
        </AppShell.Header>

        <AppShell.Main>
          {!image ? (
            <EmptyState onFile={(f) => void dot.loadFile(f)} onSample={dot.loadSample} />
          ) : (
            <div className="work" data-drawer={drawer && !narrow ? true : undefined}>
              <Group className="toolbar" gap="xs" px="sm" py={8} wrap="wrap">
                <FileButton onChange={(f) => f && void dot.loadFile(f)} accept={ACCEPT}>
                  {(props) => (
                    <Button {...props} variant="default" size="xs">
                      Replace photo
                    </Button>
                  )}
                </FileButton>
                <Button variant="default" size="xs" onClick={() => setCropping(true)}>
                  {image.crop ? 'Edit crop' : 'Crop'}
                </Button>
                <Text size="xs" c="dimmed" truncate="end" maw={220} visibleFrom="sm" title={image.name}>
                  {image.name}
                </Text>
                <Group gap="xs" ml="auto" wrap="wrap" justify="flex-end">
                  {isColor && (mode === 'template' || mode === 'numbered') && (
                    <SegmentedControl
                      size="xs"
                      value={templateStyle}
                      data={[
                        { value: 'filled', label: 'Full color' },
                        { value: 'tinted', label: 'Tinted' },
                        { value: 'colored-outline', label: 'Color outline' },
                        { value: 'plain', label: 'Plain' },
                      ]}
                      onChange={(v) => setTemplateStyle(v as TemplateStyle)}
                      aria-label="Template circle style"
                    />
                  )}
                  <SegmentedControl size="xs" value={mode} data={views} onChange={(v) => setView(v as ViewMode)} />
                </Group>
              </Group>

              <div className="stage-wrap checkerboard">
                <Viewer
                  artwork={artwork}
                  original={image.display}
                  adjusted={dot.adjusted}
                  mode={mode}
                  compare={compare}
                  highlight={activeHighlight}
                  templateStyle={templateStyle}
                  outlineMm={settings.dots.outlineMm}
                  busy={dot.generating}
                />
                {dot.error && (
                  <Notification className="error-toast" color="red" title="Something went wrong" onClose={dot.dismissError} role="alert">
                    {dot.error}
                  </Notification>
                )}
              </div>

              <Group className="bottombar" px="md" py="sm" gap="sm" wrap="nowrap">
                <Stack gap={2} miw={0} style={{ flex: 1 }}>
                  <Text size="sm" fw={500} className="tabular" truncate="end">
                    {summary}
                  </Text>
                  {exporter.progress ? (
                    <Group gap="xs" wrap="nowrap">
                      <Progress value={Math.max(3, exporter.progress.fraction * 100)} size="sm" animated style={{ flex: 1, maxWidth: 240 }} />
                      <Text size="xs" c="dimmed" truncate="end">
                        {exporter.progress.label}
                      </Text>
                    </Group>
                  ) : exporter.status ? (
                    <Text size="xs" c={exporter.status.kind === 'error' ? 'red' : 'dimmed'} truncate="end" role="status">
                      {exporter.status.text}
                    </Text>
                  ) : (
                    <Anchor component="button" size="xs" ta="left" onClick={() => setDrawer('settings')}>
                      Adjust colors, size & difficulty
                    </Anchor>
                  )}
                </Stack>

                <Button.Group>
                  <Button size="md" onClick={() => download(exporter.format)} loading={busyExport} disabled={!artwork}>
                    Download {exporter.format.toUpperCase()}
                  </Button>
                  <Menu position="top-end" withinPortal>
                    <Menu.Target>
                      <Button size="md" px={10} disabled={!artwork || busyExport} aria-label="Choose download format" className="split-toggle">
                        ▾
                      </Button>
                    </Menu.Target>
                    <Menu.Dropdown>
                      <Menu.Label>Download as</Menu.Label>
                      {(Object.keys(FORMAT_LABELS) as ExportFormat[]).map((f) => (
                        <Menu.Item key={f} onClick={() => download(f)}>
                          {FORMAT_LABELS[f]}
                        </Menu.Item>
                      ))}
                      <Menu.Divider />
                      <Menu.Item onClick={() => setDrawer('export')}>Export options…</Menu.Item>
                    </Menu.Dropdown>
                  </Menu>
                </Button.Group>
              </Group>
            </div>
          )}
        </AppShell.Main>

        <Drawer
          opened={drawer !== null}
          onClose={() => setDrawer(null)}
          position="right"
          size={narrow ? '100%' : 380}
          title="Settings"
          withOverlay={false}
          lockScroll={false}
          trapFocus={false}
          closeOnClickOutside={false}
          shadow="xl"
          padding={0}
          styles={{ header: { paddingInline: 'var(--mantine-spacing-md)' } }}
        >
          <Tabs value={tab} onChange={(v) => v && setDrawer(v as DrawerTab)} keepMounted={false}>
            <Tabs.List grow px="xs">
              <Tabs.Tab value="settings">Dots</Tabs.Tab>
              <Tabs.Tab value="export">Export</Tabs.Tab>
              {isColor && <Tabs.Tab value="palette">Palette</Tabs.Tab>}
              <Tabs.Tab value="stats">Stats</Tabs.Tab>
            </Tabs.List>

            <Tabs.Panel value="settings">
              <SettingsPanel settings={settings} update={dot.update} imageSize={dot.imageSize} />
              <Stack gap="sm" p="md">
                <Choice<CompareMode>
                  label="Preview comparison"
                  value={compare}
                  options={[
                    { value: 'off', label: 'Off' },
                    { value: 'side', label: 'Side by side' },
                    { value: 'slider', label: 'Before/after' },
                  ]}
                  onChange={setCompare}
                />
                <Button variant="subtle" color="red" size="xs" onClick={dot.reset}>
                  Reset all settings
                </Button>
              </Stack>
            </Tabs.Panel>

            <Tabs.Panel value="export" p="md">
              {artwork ? (
                <ExportPanel artwork={artwork} exporter={exporter} templateStyle={templateStyle} onTemplateStyle={setTemplateStyle} />
              ) : (
                <Text size="sm" c="dimmed">
                  Upload a photo to export.
                </Text>
              )}
            </Tabs.Panel>

            {isColor && (
              <Tabs.Panel value="palette" p="md">
                {artwork && stats ? (
                  <PalettePanel
                    artwork={artwork}
                    stats={stats}
                    overrides={settings.color.paletteOverrides}
                    highlight={activeHighlight}
                    onHighlight={setHighlight}
                    onReplace={replaceColor}
                  />
                ) : (
                  <Text size="sm" c="dimmed">
                    Upload a photo to see its palette.
                  </Text>
                )}
              </Tabs.Panel>
            )}

            <Tabs.Panel value="stats" p="md">
              {stats ? (
                <StatsPanel stats={stats} unit={unit} ms={dot.lastMs} />
              ) : (
                <Text size="sm" c="dimmed">
                  Upload a photo to see stats.
                </Text>
              )}
            </Tabs.Panel>
          </Tabs>
        </Drawer>

        {image && (
          <CropModal
            opened={cropping}
            image={image}
            canvasAspect={settings.canvas.widthMm / settings.canvas.heightMm}
            onClose={() => setCropping(false)}
            onApply={dot.applyCrop}
          />
        )}

        {dragging && (
          <div className="drop-overlay">
            <Paper withBorder radius="lg" px="xl" py="lg" shadow="lg" className="drop-card">
              <Text size="sm" fw={500}>
                Drop a PNG, JPG or WebP to use it
              </Text>
            </Paper>
          </div>
        )}
      </div>
    </AppShell>
  );
}
