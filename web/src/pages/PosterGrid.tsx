import { Badge, Box, Card, Center, Checkbox, Group, Image, Progress, Stack, Text } from '@mantine/core';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { TitleListItem } from '../api/types';
import { formatMoney } from '../lib/format';
import { posterThumb } from '../lib/poster';
import { StateBadge } from './StateBadge';

const PROGRESS_COLOR: Record<TitleListItem['state'], string> = {
  at_target: 'green',
  below_target: 'yellow',
  partial: 'yellow',
  not_owned: 'gray',
};

/** Share of the title that is legit: episodes for series, all-or-nothing for movies. */
function progressPercent(t: TitleListItem): number {
  if (t.kind === 'series') return t.totalCount === 0 ? 0 : (t.doneCount / t.totalCount) * 100;
  return t.state === 'not_owned' ? 0 : 100;
}

/** Shown when the *arr has no poster (or it fails to load). */
function PosterPlaceholder({ title }: { title: string }) {
  return (
    <Center h="100%" p="xs" bg="dark.6">
      <Text size="sm" ta="center" c="dimmed" lineClamp={4}>{title}</Text>
    </Center>
  );
}

function Poster({ url, title }: { url: string | null; title: string }) {
  const [failed, setFailed] = useState(false);
  if (!url || failed) return <PosterPlaceholder title={title} />;
  return (
    <Image src={posterThumb(url)} alt="" h="100%" fit="cover" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
  );
}

export function PosterGrid({ rows, mode, currency, selected, onToggle }: {
  rows: TitleListItem[];
  mode: 'simple' | 'format';
  currency: string;
  selected: Set<number>;
  onToggle: (id: number) => void;
}) {
  return (
    <Box style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 'var(--mantine-spacing-md)' }}>
      {rows.map((t) => {
        const isSelected = selected.has(t.id);
        return (
          <Card
            key={t.id}
            padding={0}
            radius="sm"
            withBorder
            style={isSelected ? { outline: '2px solid var(--mantine-color-blue-filled)' } : undefined}
          >
            <Box pos="relative" style={{ aspectRatio: '2 / 3' }}>
              <Link to={`/titles/${t.id}`} aria-label={t.title} style={{ display: 'block', height: '100%' }}>
                <Poster url={t.posterUrl} title={t.title} />
              </Link>
              <Checkbox
                aria-label={`Select ${t.title}`}
                checked={isSelected}
                onChange={() => onToggle(t.id)}
                pos="absolute"
                top={6}
                left={6}
                styles={{ input: { cursor: 'pointer' } }}
              />
              {t.removedFromArr && (
                <Badge pos="absolute" top={6} right={6} color="gray" size="xs">removed</Badge>
              )}
            </Box>
            <Progress value={progressPercent(t)} color={PROGRESS_COLOR[t.state]} size="sm" radius={0} />
            <Stack gap={4} p="xs">
              <Text size="sm" fw={600} lineClamp={1} title={t.title}>
                <Link to={`/titles/${t.id}`} style={{ color: 'inherit', textDecoration: 'none' }}>{t.title}</Link>
              </Text>
              <Group justify="space-between" gap={4} wrap="nowrap">
                <Text size="xs" c="dimmed">
                  {t.year ?? '—'}
                  {t.kind === 'series' && ` · ${t.doneCount}/${t.totalCount}`}
                </Text>
                <Text size="xs" fw={500}>{t.state === 'at_target' ? '' : formatMoney(t.costToGoMinor, currency)}</Text>
              </Group>
              <StateBadge state={t.state} mode={mode} nothingAired={t.kind === 'series' && t.totalCount === 0} ownedFormats={t.ownedFormats} />
            </Stack>
          </Card>
        );
      })}
    </Box>
  );
}
