import { Accordion, ColorSwatch, Group, Stack, Table, Text } from '@mantine/core';
import type { ArtStats } from '../engine/stats';
import type { Unit } from '../engine/types';
import { formatLength } from '../state/settings';
import { PanelTitle } from './primitives';

export function StatsPanel({ stats, unit, ms }: { stats: ArtStats; unit: Unit; ms: number | null }) {
  const len = (mm: number) => formatLength(mm, unit);
  const rows: [string, string][] = [
    ['Total dots', stats.dotCount.toLocaleString()],
    ['Canvas', `${len(stats.widthMm)} × ${len(stats.heightMm)}`],
    ['Spacing', len(stats.spacingMm)],
    ['Min diameter', len(stats.minDiameterMm)],
    ['Max diameter', len(stats.maxDiameterMm)],
    ['Avg diameter', len(stats.avgDiameterMm)],
    ['Colors', String(stats.colorCount)],
    ['Ink coverage', `${stats.coveragePct.toFixed(1)}%`],
  ];
  return (
    <Stack gap="xs">
      <PanelTitle>Statistics</PanelTitle>
      <Table fz="xs" verticalSpacing={2} horizontalSpacing={0} withRowBorders={false}>
        <Table.Tbody>
          {rows.map(([k, v]) => (
            <Table.Tr key={k}>
              <Table.Td c="dimmed">{k}</Table.Td>
              <Table.Td ta="right" fw={500} className="tabular">
                {v}
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      {stats.perColor.length > 1 && (
        <Accordion variant="contained" chevronPosition="right">
          <Accordion.Item value="per-color">
            <Accordion.Control fz="xs" py={4}>
              Dots per color
            </Accordion.Control>
            <Accordion.Panel>
              <Stack gap={4}>
                {stats.perColor.map((c) => (
                  <Group key={c.id} gap="xs" wrap="nowrap">
                    <ColorSwatch color={c.color} size={12} radius={2} />
                    <Text size="xs" w={28} className="tabular">
                      #{c.number}
                    </Text>
                    <Text size="10px" ff="monospace" c="dimmed">
                      {c.color.toUpperCase()}
                    </Text>
                    <Text size="xs" ml="auto" className="tabular">
                      {c.count.toLocaleString()}
                    </Text>
                  </Group>
                ))}
              </Stack>
            </Accordion.Panel>
          </Accordion.Item>
        </Accordion>
      )}
      {ms !== null && (
        <Text size="10px" c="dimmed">
          Generated in {Math.round(ms)} ms
        </Text>
      )}
    </Stack>
  );
}
