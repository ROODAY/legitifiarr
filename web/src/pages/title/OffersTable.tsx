import { Anchor, Badge, Button, Chip, Group, Stack, Table, Text } from '@mantine/core';
import { useMemo, useState } from 'react';
import type { Condition, Format } from '@server/domain/types.js';
import type { Offer, PriceSource, Settings } from '../../api/types';
import { FORMAT_LABELS, formatLabel, formatMoney } from '../../lib/format';
import { filterAndSortOffers } from '../../lib/offers';

function describeCoverage(o: Offer): string {
  const c = o.coverage;
  if (!c) return 'Unknown';
  if (c.kind === 'movie') return 'Movie';
  if (c.kind === 'complete_series') return 'Complete series';
  if (c.kind === 'seasons') return `Season${c.seasons.length === 1 ? '' : 's'} ${c.seasons.join(', ')}`;
  return `S${c.season}E${c.episode}`;
}

export function OffersTable({ offers, sources, defaults, kind, onBought, onEditCoverage, onConfirm }: {
  offers: Offer[]; sources: PriceSource[]; defaults: Settings['offerFilters']; kind: 'movie' | 'series';
  onBought: (o: Offer) => void; onEditCoverage: (o: Offer) => void; onConfirm: (o: Offer) => void;
}) {
  const [formats, setFormats] = useState<string[]>(defaults.formats ?? []);
  const [conditions, setConditions] = useState<string[]>(defaults.conditions ?? []);
  const [sourceTypes, setSourceTypes] = useState<string[]>(defaults.sourceTypes ?? []);
  const [showLow, setShowLow] = useState(false);

  const typeBySource = useMemo(() => new Map(sources.map((s) => [s.id, s.type])), [sources]);
  const sourceTypeOptions = [...new Set(sources.map((s) => s.type))];
  const rows = filterAndSortOffers(
    offers,
    { formats: formats as Format[], conditions: conditions as Condition[], sourceTypes, showLowConfidence: showLow },
    (o) => typeBySource.get(o.priceSourceId),
  );

  return (
    <Stack gap="xs">
      <Group gap="xs">
        <Chip.Group multiple value={formats} onChange={setFormats}>
          {Object.entries(FORMAT_LABELS).map(([v, l]) => <Chip key={v} value={v} size="xs">{l}</Chip>)}
        </Chip.Group>
      </Group>
      <Group gap="xs">
        <Chip.Group multiple value={conditions} onChange={setConditions}>
          <Chip value="new" size="xs">New</Chip>
          <Chip value="used" size="xs">Used</Chip>
        </Chip.Group>
        <Chip.Group multiple value={sourceTypes} onChange={setSourceTypes}>
          {sourceTypeOptions.map((t) => <Chip key={t} value={t} size="xs">{t}</Chip>)}
        </Chip.Group>
        <Chip checked={showLow} onChange={setShowLow} size="xs">Show unsure matches</Chip>
      </Group>
      <Table className="legit-table" highlightOnHover>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Listing</Table.Th><Table.Th>Format</Table.Th><Table.Th>Condition</Table.Th>
            <Table.Th>Covers</Table.Th><Table.Th>Price</Table.Th><Table.Th />
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {rows.map((o) => {
            return (
              <Table.Tr key={o.id}>
                <Table.Td>
                  <Anchor href={o.url} target="_blank" rel="noreferrer noopener">{o.listingTitle}</Anchor>
                  <Text size="xs" c="dimmed">{o.store}</Text>
                </Table.Td>
                <Table.Td>{formatLabel(o.format as Format)}</Table.Td>
                <Table.Td>{o.condition ?? '—'}</Table.Td>
                <Table.Td>
                  {kind === 'series' ? describeCoverage(o) : '—'} {o.confidence === 'low' && <Badge size="xs" color={o.userConfirmed ? 'green' : 'yellow'}>{o.userConfirmed ? 'confirmed' : 'unsure'}</Badge>}
                </Table.Td>
                <Table.Td>{formatMoney(o.priceMinor, o.currency)}</Table.Td>
                <Table.Td>
                  <Group gap="xs" wrap="nowrap">
                    <Button size="compact-xs" onClick={() => onBought(o)}>Bought</Button>
                    {kind === 'movie' && o.confidence === 'low' && !o.userConfirmed && (
                      <Button size="compact-xs" variant="default" onClick={() => onConfirm(o)}>Confirm</Button>
                    )}
                    {kind === 'series' && (
                      <Button size="compact-xs" variant="default" onClick={() => onEditCoverage(o)}>Edit coverage</Button>
                    )}
                  </Group>
                </Table.Td>
              </Table.Tr>
            );
          })}
          {rows.length === 0 && <Table.Tr><Table.Td colSpan={6}><Text c="dimmed">No offers</Text></Table.Td></Table.Tr>}
        </Table.Tbody>
      </Table>
    </Stack>
  );
}
