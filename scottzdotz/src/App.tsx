import {
  ActionIcon,
  AppShell,
  Button,
  Group,
  Notification,
  Paper,
  SegmentedControl,
  Stack,
  Text,
  Tooltip,
  useComputedColorScheme,
  useMantineColorScheme,
} from '@mantine/core';
import { useEffect, useState, type DragEvent, type ReactNode } from 'react';
import { isColorMode } from './engine/generate';
import { withOverride } from './engine/palette';
import type { TemplateStyle } from './engine/types';
import { useDotArt } from './state/useDotArt';
import { ExportPanel } from './ui/ExportPanel';
import { PalettePanel } from './ui/PalettePanel';
import { SettingsPanel } from './ui/SettingsPanel';
import { StatsPanel } from './ui/StatsPanel';
import { Viewer, type CompareMode, type ViewMode } from './ui/Viewer';

function HeaderButton({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <Tooltip label={label}>
      <ActionIcon variant="subtle" color="gray" size="lg" aria-label={label} onClick={onClick} disabled={disabled} fz="lg">
        {children}
      </ActionIcon>
    </Tooltip>
  );
}

function Logo() {
  return (
    <svg viewBox="0 0 24 24" width={20} height={20} aria-hidden>
      {[0, 1, 2].flatMap((row) =>
        [0, 1, 2].map((col) => (
          <circle key={`${row}${col}`} cx={5 + col * 7} cy={5 + row * 7} r={1.2 + ((row + col) % 3) * 0.9} fill="currentColor" />
        )),
      )}
    </svg>
  );
}

export function App() {
  const dot = useDotArt();
  const { settings, artwork, stats } = dot;
  const isColor = isColorMode(settings.color.mode);
  const [view, setView] = useState<ViewMode>('artwork');
  const [compare, setCompare] = useState<CompareMode>('off');
  const [highlight, setHighlight] = useState<number | null>(null);
  const [templateStyle, setTemplateStyle] = useState<TemplateStyle>('plain');
  const [dragging, setDragging] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const { setColorScheme } = useMantineColorScheme();
  const scheme = useComputedColorScheme('light');

  const mode: ViewMode = !isColor && view === 'numbered' ? 'template' : view;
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
    { value: 'original', label: 'Original' },
    { value: 'adjusted', label: 'Adjusted' },
    { value: 'artwork', label: 'Dots' },
    { value: 'template', label: 'Template' },
    ...(isColor ? [{ value: 'numbered' as const, label: 'Numbered' }] : []),
  ];

  return (
    <AppShell header={{ height: 48 }} padding={0}>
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
              <Text fw={600}>Photo Dot Art</Text>
            </Group>
            <Group gap={2} ml="auto" wrap="nowrap">
              <HeaderButton label="Undo (Ctrl/⌘+Z)" onClick={undo} disabled={!dot.canUndo}>
                ↶
              </HeaderButton>
              <HeaderButton label="Redo (Ctrl/⌘+Shift+Z)" onClick={redo} disabled={!dot.canRedo}>
                ↷
              </HeaderButton>
              <HeaderButton label="Reset all settings" onClick={dot.reset}>
                ⟲
              </HeaderButton>
              <HeaderButton
                label={scheme === 'dark' ? 'Light mode' : 'Dark mode'}
                onClick={() => setColorScheme(scheme === 'dark' ? 'light' : 'dark')}
              >
                {scheme === 'dark' ? '☀' : '☾'}
              </HeaderButton>
            </Group>
          </Group>
        </AppShell.Header>

        <AppShell.Main>
          <div className="layout">
            <aside className="panel panel-left" data-open={settingsOpen || undefined}>
              <SettingsPanel
                settings={settings}
                update={dot.update}
                imageSize={dot.imageSize}
                imageName={dot.image?.name ?? null}
                onFile={(f) => void dot.loadFile(f)}
                onSample={dot.loadSample}
              />
            </aside>

            <main className="center">
              <Group className="toolbar" gap="xs" px="sm" py={6} wrap="wrap">
                <SegmentedControl size="xs" value={mode} data={views} onChange={(v) => setView(v as ViewMode)} />
                <SegmentedControl
                  size="xs"
                  value={compare}
                  data={[
                    { value: 'off', label: 'Single' },
                    { value: 'side', label: 'Side by side' },
                    { value: 'slider', label: 'Before/after' },
                  ]}
                  onChange={(v) => setCompare(v as CompareMode)}
                />
                <Button
                  className="settings-toggle"
                  size="compact-xs"
                  variant="default"
                  ml="auto"
                  onClick={() => setSettingsOpen((o) => !o)}
                  aria-expanded={settingsOpen}
                >
                  {settingsOpen ? 'Hide settings' : 'Settings'}
                </Button>
              </Group>
              <div className="stage-wrap checkerboard">
                <Viewer
                  artwork={artwork}
                  original={dot.image?.display ?? null}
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
            </main>

            <aside className="panel panel-right">
              <Stack gap="lg" p="md">
                {artwork && stats ? (
                  <>
                    {isColor && (
                      <PalettePanel
                        artwork={artwork}
                        stats={stats}
                        overrides={settings.color.paletteOverrides}
                        highlight={activeHighlight}
                        onHighlight={setHighlight}
                        onReplace={replaceColor}
                      />
                    )}
                    <ExportPanel
                      artwork={artwork}
                      engine={dot.engine}
                      outlineMm={settings.dots.outlineMm}
                      templateStyle={templateStyle}
                      onTemplateStyle={setTemplateStyle}
                    />
                    <StatsPanel stats={stats} unit={settings.canvas.unit} ms={dot.lastMs} />
                  </>
                ) : (
                  <Text size="sm" c="dimmed">
                    Generating…
                  </Text>
                )}
              </Stack>
            </aside>
          </div>
        </AppShell.Main>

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
