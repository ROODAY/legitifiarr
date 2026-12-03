import { Anchor, Badge, Button, Checkbox, Group, Modal, SegmentedControl, Select, Stack, Table, Text, TextInput, Title } from '@mantine/core';
import { useDebouncedValue, useLocalStorage } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import type { Format, TitleListItem } from '../api/types';
import { FORMAT_LABELS, formatMoney } from '../lib/format';
import { useApiMutation } from '../lib/mutate';
import { useSettings } from '../lib/useSettings';
import { PosterGrid } from './PosterGrid';
import { StateBadge } from './StateBadge';

const STATES = [
  { value: 'not_owned', label: 'Not owned' },
  { value: 'partial', label: 'Partial' },
  { value: 'below_target', label: 'Below target' },
  { value: 'at_target', label: 'At target' },
];
const SORTS = [
  { value: 'title', label: 'Title' },
  { value: 'cost', label: 'Cost to go' },
  { value: 'progress', label: 'Progress' },
];
const FORMAT_OPTIONS = Object.entries(FORMAT_LABELS).map(([value, label]) => ({ value, label }));

export function Library({ kind }: { kind: 'movie' | 'series' }) {
  const [search, setSearch] = useState('');
  const [debounced] = useDebouncedValue(search, 250);
  const [state, setState] = useState<string | null>(null);
  const [sort, setSort] = useState<string>('title');
  const [dir, setDir] = useState<'asc' | 'desc'>('asc');
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [markOpen, setMarkOpen] = useState(false);
  const [format, setFormat] = useState<string | null>(null);
  // List or poster grid, remembered per page like Sonarr/Radarr.
  const [view, setView] = useLocalStorage<'list' | 'posters'>({ key: `legitifiarr.view.${kind}`, defaultValue: 'list' });

  const settings = useSettings();
  const titles = useQuery({
    queryKey: ['titles', kind, debounced, state, sort, dir],
    queryFn: () =>
      api.titles.list({ kind, search: debounced, state: (state as TitleListItem['state'] | null) ?? undefined, sort: sort as 'title', dir }),
  });

  const bulk = useApiMutation(
    (f: Format) => api.purchases.bulk({ titleIds: [...selected], format: f }),
    [['titles'], ['summary'], ['title']],
    (r) => {
      notifications.show({ color: 'green', message: `Marked ${r.ids.length} title(s) owned` });
      setSelected(new Set());
      setMarkOpen(false);
    },
  );

  const rows = titles.data ?? [];
  const mode = settings.data?.displayMode ?? 'simple';
  const currency = settings.data?.market.currency ?? 'USD';
  const allSelected = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const toggle = (id: number) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const sortBy = (col: string) => {
    if (sort === col) setDir(dir === 'asc' ? 'desc' : 'asc');
    else {
      setSort(col);
      setDir('asc');
    }
  };
  const arrow = (col: string) => (sort === col ? (dir === 'asc' ? ' ▲' : ' ▼') : '');

  return (
    <Stack>
      <Group justify="space-between">
        <Title order={2}>{kind === 'movie' ? 'Movies' : 'Series'}</Title>
        <SegmentedControl
          aria-label="View"
          value={view}
          onChange={(v) => setView(v as 'list' | 'posters')}
          data={[{ value: 'list', label: 'List' }, { value: 'posters', label: 'Posters' }]}
        />
      </Group>
      <Group align="flex-end">
        <TextInput label="Search" placeholder="Title" value={search} onChange={(e) => setSearch(e.currentTarget.value)} />
        <Select label="State" data={STATES} value={state} onChange={setState} clearable placeholder="All" />
        <Select label="Sort" data={SORTS} value={sort} onChange={(v) => v && setSort(v)} allowDeselect={false} />
        <Button variant="default" onClick={() => setDir(dir === 'asc' ? 'desc' : 'asc')}>{dir === 'asc' ? 'Ascending' : 'Descending'}</Button>
        <Button disabled={selected.size === 0} onClick={() => setMarkOpen(true)}>Mark owned… ({selected.size})</Button>
        {view === 'posters' && rows.length > 0 && (
          <Checkbox
            label="Select all"
            checked={allSelected}
            indeterminate={selected.size > 0 && !allSelected}
            onChange={() => setSelected(allSelected ? new Set() : new Set(rows.map((r) => r.id)))}
            mb={8}
          />
        )}
      </Group>
      {titles.isError && <Text c="red">{(titles.error as Error).message}</Text>}
      {view === 'posters' ? (
        <>
          <PosterGrid rows={rows} mode={mode} currency={currency} selected={selected} onToggle={toggle} />
          {!titles.isLoading && rows.length === 0 && <Text c="dimmed">No titles</Text>}
        </>
      ) : (
      <Table highlightOnHover>
        <Table.Thead>
          <Table.Tr>
            <Table.Th w={40}>
              <Checkbox
                aria-label="Select all"
                checked={allSelected}
                indeterminate={selected.size > 0 && !allSelected}
                onChange={() => setSelected(allSelected ? new Set() : new Set(rows.map((r) => r.id)))}
              />
            </Table.Th>
            <Table.Th style={{ cursor: 'pointer' }} onClick={() => sortBy('title')}>Title{arrow('title')}</Table.Th>
            <Table.Th>Year</Table.Th>
            <Table.Th>State</Table.Th>
            <Table.Th style={{ cursor: 'pointer' }} onClick={() => sortBy('progress')}>Progress{arrow('progress')}</Table.Th>
            <Table.Th style={{ cursor: 'pointer' }} onClick={() => sortBy('cost')}>Cost to go{arrow('cost')}</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {rows.map((t) => (
            <Table.Tr key={t.id}>
              <Table.Td><Checkbox aria-label={`Select ${t.title}`} checked={selected.has(t.id)} onChange={() => toggle(t.id)} /></Table.Td>
              <Table.Td>
                <Group gap="xs">
                  <Anchor component={Link} to={`/titles/${t.id}`}>{t.title}</Anchor>
                  {t.removedFromArr && <Badge color="gray" variant="outline" size="xs">removed</Badge>}
                </Group>
              </Table.Td>
              <Table.Td>{t.year ?? '—'}</Table.Td>
              <Table.Td><StateBadge state={t.state} mode={mode} nothingAired={t.kind === 'series' && t.totalCount === 0} ownedFormats={t.ownedFormats} /></Table.Td>
              <Table.Td>{t.kind === 'series' ? `${t.doneCount}/${t.totalCount}` : '—'}</Table.Td>
              <Table.Td>{formatMoney(t.costToGoMinor, currency)}</Table.Td>
            </Table.Tr>
          ))}
          {!titles.isLoading && rows.length === 0 && (
            <Table.Tr><Table.Td colSpan={6}><Text c="dimmed">No titles</Text></Table.Td></Table.Tr>
          )}
        </Table.Tbody>
      </Table>
      )}
      <Modal opened={markOpen} onClose={() => setMarkOpen(false)} title={`Mark ${selected.size} title(s) owned`}>
        <Stack>
          <Select label="Format" data={FORMAT_OPTIONS} value={format} onChange={setFormat} placeholder="Choose a format" />
          <Button disabled={!format} loading={bulk.isPending} onClick={() => format && bulk.mutate(format as Format)}>Mark owned</Button>
        </Stack>
      </Modal>
    </Stack>
  );
}
