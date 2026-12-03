import { Accordion, Badge, Button, Group, Select, Table, Text } from '@mantine/core';
import { useState } from 'react';
import type { Episode, Format, PurchaseDto } from '../../api/types';
import { FORMAT_LABELS, formatLabel } from '../../lib/format';

const FORMAT_OPTIONS = Object.entries(FORMAT_LABELS).map(([value, label]) => ({ value, label }));

export function SeasonsPanel({ episodes, purchases, partialSeasons, onMarkSeason, onExtend, busy }: {
  episodes: Episode[]; purchases: PurchaseDto[]; partialSeasons: number[];
  onMarkSeason: (season: number, format: Format) => void; onExtend: (season: number) => void; busy: boolean;
}) {
  const [format, setFormat] = useState<string | null>(null);
  const active = episodes.filter((e) => !e.removed);
  const seasons = [...new Set(active.map((e) => e.season))].sort((a, b) => a - b);
  const formatsOf = (id: number) => purchases.filter((p) => p.episodeIds.includes(id)).map((p) => formatLabel(p.format as Format));

  return (
    <Accordion multiple variant="separated">
      {seasons.map((s) => {
        const eps = active.filter((e) => e.season === s);
        const owned = eps.filter((e) => formatsOf(e.id).length > 0).length;
        return (
          <Accordion.Item key={s} value={String(s)}>
            <Accordion.Control>
              <Group gap="xs">
                <Text fw={500}>{s === 0 ? 'Specials' : `Season ${s}`}</Text>
                <Badge variant="light">{owned}/{eps.length}</Badge>
                {partialSeasons.includes(s) && <Badge color="yellow" variant="light">partial</Badge>}
              </Group>
            </Accordion.Control>
            <Accordion.Panel>
              <Group mb="xs" align="flex-end">
                <Select size="xs" aria-label="Format" placeholder="Format" data={FORMAT_OPTIONS} value={format} onChange={setFormat} />
                <Button size="xs" disabled={!format} loading={busy} onClick={() => format && onMarkSeason(s, format as Format)}>Mark season owned</Button>
                {partialSeasons.includes(s) && <Button size="xs" variant="default" loading={busy} onClick={() => onExtend(s)}>Extend</Button>}
              </Group>
              <Table>
                <Table.Tbody>
                  {eps.map((e) => {
                    const f = formatsOf(e.id);
                    return (
                      <Table.Tr key={e.id}>
                        <Table.Td w={60}>{e.episode}</Table.Td>
                        <Table.Td>{e.name}</Table.Td>
                        <Table.Td>{f.length ? f.join(', ') : '—'}</Table.Td>
                      </Table.Tr>
                    );
                  })}
                </Table.Tbody>
              </Table>
            </Accordion.Panel>
          </Accordion.Item>
        );
      })}
    </Accordion>
  );
}
