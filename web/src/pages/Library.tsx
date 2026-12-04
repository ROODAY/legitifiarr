import { Badge, Button, Center, Checkbox, Group, Loader, Menu, Select, Table, Text, TextInput } from '@mantine/core';
import { useDebouncedValue, useLocalStorage } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import {
  IconCheckbox, IconCurrencyDollar, IconFilter, IconLayoutGrid, IconRefresh, IconSearch, IconSortAscending,
  IconSortDescending, IconSquareCheck, IconSquareX, IconTable,
} from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import type { Format, TitleListItem } from '../api/types';
import {
  Page, PageToolbar, ProgressBar, STATE_COLORS, STATE_LABELS, ToolbarButton, ToolbarSeparator, progressOf,
} from '../components/layout';
import { FORMAT_LABELS, formatMoney } from '../lib/format';
import { useApiMutation } from '../lib/mutate';
import { useRefreshPrices } from '../lib/useRefreshPrices';
import { useSettings } from '../lib/useSettings';
import { PosterGrid } from './PosterGrid';
import { StateBadge } from './StateBadge';

type State = TitleListItem['state'];
const STATE_ORDER: State[] = ['at_target', 'below_target', 'partial', 'not_owned'];
const SORTS = [
  { value: 'title', label: 'Title' },
  { value: 'cost', label: 'Cost to go' },
  { value: 'progress', label: 'Progress' },
] as const;
type Sort = (typeof SORTS)[number]['value'];
const FORMAT_OPTIONS = Object.entries(FORMAT_LABELS).map(([value, label]) => ({ value, label }));

/** Footer under the library: a color legend and counts, as on the *arrs' index pages. */
function LibraryFooter({ rows, currency, kind }: { rows: TitleListItem[]; currency: string; kind: 'movie' | 'series' }) {
  const count = (s: State) => rows.filter((r) => r.state === s).length;
  const cost = rows.reduce((sum, r) => sum + (r.state === 'at_target' ? 0 : r.costToGoMinor ?? 0), 0);
  const unpriced = rows.filter((r) => r.state !== 'at_target' && r.costToGoMinor === null).length;
  return (
    <footer className="legit-footer">
      <div className="legit-legend">
        {STATE_ORDER.map((s) => (
          <div key={s} className="legit-legend-item">
            <span className="legit-legend-swatch" style={{ background: STATE_COLORS[s] }} />
            {STATE_LABELS[s]}
          </div>
        ))}
      </div>
      <dl className="legit-stats">
        <dt>{kind === 'movie' ? 'Movies' : 'Series'}</dt><dd>{rows.length}</dd>
        <dt>Owned</dt><dd>{count('at_target') + count('below_target')}</dd>
      </dl>
      <dl className="legit-stats">
        <dt>Partly owned</dt><dd>{count('partial')}</dd>
        <dt>Not owned</dt><dd>{count('not_owned')}</dd>
      </dl>
      <dl className="legit-stats">
        <dt>Cost to go</dt><dd>{formatMoney(cost, currency)}</dd>
        <dt>Without a price</dt><dd>{unpriced}</dd>
      </dl>
    </footer>
  );
}

export function Library({ kind }: { kind: 'movie' | 'series' }) {
  const [search, setSearch] = useState('');
  const [debounced] = useDebouncedValue(search, 250);
  const [state, setState] = useLocalStorage<State | 'all'>({ key: `legitifiarr.filter.${kind}`, defaultValue: 'all' });
  const [sort, setSort] = useLocalStorage<Sort>({ key: `legitifiarr.sort.${kind}`, defaultValue: 'title' });
  const [dir, setDir] = useLocalStorage<'asc' | 'desc'>({ key: `legitifiarr.dir.${kind}`, defaultValue: 'asc' });
  // Posters or table, remembered per page like Sonarr/Radarr.
  const [view, setView] = useLocalStorage<'list' | 'posters'>({ key: `legitifiarr.view.${kind}`, defaultValue: 'posters' });
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [format, setFormat] = useState<string | null>(null);

  const settings = useSettings();
  const refreshPrices = useRefreshPrices();
  const titles = useQuery({
    queryKey: ['titles', kind, debounced, state, sort, dir],
    queryFn: () => api.titles.list({ kind, search: debounced, state: state === 'all' ? undefined : state, sort, dir }),
  });
  const sync = useApiMutation(() => api.connectors.syncAll(), [['titles'], ['summary'], ['connectors']], (r) => {
    const failed = Object.values(r).filter((x) => 'error' in x).length;
    notifications.show({
      color: failed ? 'yellow' : 'green',
      message: failed ? `Library sync finished with ${failed} failing connector(s)` : 'Library synced',
    });
  });
  const bulk = useApiMutation(
    (f: Format) => api.purchases.bulk({ titleIds: [...selected], format: f }),
    [['titles'], ['summary'], ['title']],
    (r) => {
      notifications.show({ color: 'green', message: `Marked ${r.ids.length} title(s) owned` });
      setSelected(new Set());
      setSelectMode(false);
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
  const sortBy = (col: Sort) => {
    if (sort === col) setDir(dir === 'asc' ? 'desc' : 'asc');
    else {
      setSort(col);
      setDir('asc');
    }
  };
  const sortHeader = (col: Sort, label: string) => (
    <Table.Th data-sortable data-sorted={sort === col || undefined} onClick={() => sortBy(col)} aria-sort={sort === col ? (dir === 'asc' ? 'ascending' : 'descending') : undefined}>
      {label}{sort === col ? (dir === 'asc' ? ' ▲' : ' ▼') : ''}
    </Table.Th>
  );

  const toolbar = (
    <PageToolbar
      left={
        <>
          <ToolbarButton icon={IconCurrencyDollar} label="Refresh Prices" spinning={refreshPrices.running} disabled={refreshPrices.running} onClick={refreshPrices.start} />
          <ToolbarButton icon={IconRefresh} label="Sync Library" spinning={sync.isPending} disabled={sync.isPending} onClick={() => sync.mutate(undefined)} />
          <ToolbarSeparator />
          <ToolbarButton
            icon={IconCheckbox}
            label={selectMode ? 'Stop Selecting' : 'Select Mode'}
            active={selectMode}
            onClick={() => { setSelectMode(!selectMode); setSelected(new Set()); }}
          />
          {selectMode && (
            <ToolbarButton
              icon={allSelected ? IconSquareX : IconSquareCheck}
              label={allSelected ? 'Unselect All' : 'Select All'}
              onClick={() => setSelected(allSelected ? new Set() : new Set(rows.map((r) => r.id)))}
            />
          )}
        </>
      }
      right={
        <>
          <Group px="xs" style={{ alignSelf: 'center' }}>
            <TextInput
              size="xs"
              aria-label="Filter titles"
              placeholder="Filter titles"
              leftSection={<IconSearch size={14} />}
              value={search}
              onChange={(e) => setSearch(e.currentTarget.value)}
              w={180}
            />
          </Group>
          <ToolbarButton icon={IconTable} label="Table" active={view === 'list'} onClick={() => setView('list')} />
          <ToolbarButton icon={IconLayoutGrid} label="Posters" active={view === 'posters'} onClick={() => setView('posters')} />
          <ToolbarSeparator />
          <Menu position="bottom-end" withinPortal>
            <Menu.Target>
              <ToolbarButton icon={dir === 'asc' ? IconSortAscending : IconSortDescending} label="Sort" />
            </Menu.Target>
            <Menu.Dropdown>
              {SORTS.map((s) => (
                <Menu.Item key={s.value} onClick={() => sortBy(s.value)} fw={sort === s.value ? 700 : undefined}
                  rightSection={sort === s.value ? (dir === 'asc' ? '▲' : '▼') : null}>
                  {s.label}
                </Menu.Item>
              ))}
            </Menu.Dropdown>
          </Menu>
          <Menu position="bottom-end" withinPortal>
            <Menu.Target>
              <ToolbarButton icon={IconFilter} label="Filter" active={state !== 'all'} />
            </Menu.Target>
            <Menu.Dropdown>
              <Menu.Item onClick={() => setState('all')} fw={state === 'all' ? 700 : undefined}>All</Menu.Item>
              {STATE_ORDER.map((s) => (
                <Menu.Item key={s} onClick={() => setState(s)} fw={state === s ? 700 : undefined}
                  leftSection={<span className="legit-legend-swatch" style={{ background: STATE_COLORS[s], display: 'inline-block' }} />}>
                  {STATE_LABELS[s]}
                </Menu.Item>
              ))}
            </Menu.Dropdown>
          </Menu>
        </>
      }
    />
  );

  return (
    <Page toolbar={toolbar} footer={!titles.isLoading && rows.length > 0 && <LibraryFooter rows={rows} currency={currency} kind={kind} />}
      bottomBar={selectMode && (
        <div className="legit-select-footer">
          <Text size="sm">{selected.size} selected</Text>
          <Group gap="sm">
            <Select
              size="sm"
              aria-label="Format"
              data={FORMAT_OPTIONS}
              value={format}
              onChange={setFormat}
              placeholder="Format owned"
              w={170}
              comboboxProps={{ position: 'top' }}
            />
            <Button
              disabled={!format || selected.size === 0}
              loading={bulk.isPending}
              onClick={() => format && bulk.mutate(format as Format)}
            >
              Mark {selected.size || ''} owned
            </Button>
          </Group>
        </div>
      )}
    >
      {titles.isError && <Text c="red">{(titles.error as Error).message}</Text>}
      {titles.isLoading && <Center p="xl"><Loader /></Center>}
      {!titles.isLoading && rows.length === 0 && (
        <Text c="dimmed" ta="center" p="xl">
          {search || state !== 'all' ? 'No titles match the current filter.' : `No ${kind === 'movie' ? 'movies' : 'series'} yet. Add a connector in Settings and sync.`}
        </Text>
      )}
      {rows.length > 0 && (view === 'posters' ? (
        <PosterGrid rows={rows} currency={currency} selectMode={selectMode} selected={selected} onToggle={toggle} />
      ) : (
        <Table className="legit-table" highlightOnHover>
          <Table.Thead>
            <Table.Tr>
              {selectMode && (
                <Table.Th w={40}>
                  <Checkbox
                    aria-label="Select all"
                    checked={allSelected}
                    indeterminate={selected.size > 0 && !allSelected}
                    onChange={() => setSelected(allSelected ? new Set() : new Set(rows.map((r) => r.id)))}
                  />
                </Table.Th>
              )}
              {sortHeader('title', 'Title')}
              <Table.Th>Year</Table.Th>
              <Table.Th>Status</Table.Th>
              {sortHeader('progress', kind === 'series' ? 'Episodes' : 'Progress')}
              {sortHeader('cost', 'Cost to go')}
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {rows.map((t) => (
              <Table.Tr key={t.id}>
                {selectMode && (
                  <Table.Td><Checkbox aria-label={`Select ${t.title}`} checked={selected.has(t.id)} onChange={() => toggle(t.id)} /></Table.Td>
                )}
                <Table.Td>
                  <Group gap="xs" wrap="nowrap">
                    <Link to={`/titles/${t.id}`} className="legit-link">{t.title}</Link>
                    {t.removedFromArr && <Badge color="gray" variant="outline" size="xs">Removed</Badge>}
                  </Group>
                </Table.Td>
                <Table.Td>{t.year ?? '—'}</Table.Td>
                <Table.Td><StateBadge state={t.state} mode={mode} nothingAired={t.kind === 'series' && t.totalCount === 0} ownedFormats={t.ownedFormats} /></Table.Td>
                <Table.Td w={160}>
                  <ProgressBar
                    size="md"
                    percent={progressOf(t)}
                    color={STATE_COLORS[t.state]}
                    label={t.kind === 'series' ? `${t.doneCount} / ${t.totalCount}` : STATE_LABELS[t.state]}
                  />
                </Table.Td>
                <Table.Td>{t.state === 'at_target' ? '—' : formatMoney(t.costToGoMinor, currency)}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      ))}
    </Page>
  );
}
