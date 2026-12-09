import { Anchor, ColorSwatch, Group, Stack, Text, UnstyledButton } from '@mantine/core';
import type { ArtStats } from '../engine/stats';
import type { Artwork } from '../engine/types';
import { PanelTitle } from './primitives';

interface Props {
  artwork: Artwork;
  stats: ArtStats;
  overrides: Record<number, string>;
  highlight: number | null;
  onHighlight: (id: number | null) => void;
  /** null restores the extracted color. */
  onReplace: (id: number, color: string | null) => void;
}

export function PalettePanel({ artwork, stats, overrides, highlight, onHighlight, onReplace }: Props) {
  const counts = new Map(stats.perColor.map((c) => [c.id, c.count]));
  const hasOverrides = Object.keys(overrides).length > 0;
  return (
    <Stack gap="xs">
      <PanelTitle
        right={
          hasOverrides && (
            <Anchor component="button" size="xs" onClick={() => Object.keys(overrides).forEach((id) => onReplace(Number(id), null))}>
              Restore extracted
            </Anchor>
          )
        }
      >
        Palette · {artwork.palette.length} colors
      </PanelTitle>
      <Group gap={6}>
        {artwork.palette.map((p) => {
          const n = p.id + 1;
          const active = highlight === p.id;
          const replaced = overrides[p.id] !== undefined;
          return (
            <div key={p.id} className="swatch" data-active={active || undefined}>
              <label className="swatch-color" title={`Replace color ${n}`}>
                <ColorSwatch color={p.color} size={28} radius="sm" />
                <input
                  type="color"
                  value={p.color}
                  aria-label={`Replace color ${n}`}
                  onChange={(e) => onReplace(p.id, e.target.value)}
                />
                {replaced && <span className="swatch-original" style={{ background: p.extracted }} title="Original extracted color" />}
              </label>
              <UnstyledButton
                onClick={() => onHighlight(active ? null : p.id)}
                aria-pressed={active}
                title={active ? 'Show all colors' : `Highlight color ${n} in the preview`}
              >
                <Text size="xs" fw={700} className="tabular" lh={1.2}>
                  #{n}
                </Text>
                <Text size="10px" c="dimmed" className="tabular" lh={1.2}>
                  {(counts.get(p.id) ?? 0).toLocaleString()}
                </Text>
              </UnstyledButton>
              {replaced && (
                <UnstyledButton aria-label={`Restore color ${n}`} title="Restore extracted color" onClick={() => onReplace(p.id, null)}>
                  <Text size="xs" c="dimmed">
                    ↺
                  </Text>
                </UnstyledButton>
              )}
            </div>
          );
        })}
      </Group>
      <Text size="11px" c="dimmed">
        Click a swatch to replace it; click its number to highlight those dots.
      </Text>
    </Stack>
  );
}
