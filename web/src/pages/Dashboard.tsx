import { Center, Loader, SimpleGrid, Table, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconCurrencyDollar, IconRefresh } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import { Page, PageToolbar, ProgressBar, SectionTitle, STATE_COLORS, ToolbarButton } from '../components/layout';
import { formatMoney } from '../lib/format';
import { useApiMutation } from '../lib/mutate';
import { useRefreshPrices } from '../lib/useRefreshPrices';
import { useSettings } from '../lib/useSettings';
import { StateBadge } from './StateBadge';

function Stat({ label, value, children }: { label: string; value: string; children?: React.ReactNode }) {
  return (
    <div className="legit-card" style={{ cursor: 'default', width: 'auto' }}>
      <Text size="sm" c="dimmed">{label}</Text>
      <Text fz={28} fw={300} lh={1.3}>{value}</Text>
      {children}
    </div>
  );
}

export function Dashboard() {
  const summary = useQuery({ queryKey: ['summary'], queryFn: api.summary });
  const cheapest = useQuery({ queryKey: ['titles', 'cheapest'], queryFn: () => api.titles.list({ sort: 'cost', dir: 'asc' }) });
  const settings = useSettings();
  const refreshPrices = useRefreshPrices();
  const sync = useApiMutation(() => api.connectors.syncAll(), [['titles'], ['summary'], ['connectors']], (r) => {
    const failed = Object.values(r).filter((x) => 'error' in x).length;
    notifications.show({
      color: failed ? 'yellow' : 'green',
      message: failed ? `Library sync finished with ${failed} failing connector(s)` : 'Library synced',
    });
  });
  const s = summary.data;
  const mode = settings.data?.displayMode ?? 'simple';
  const currency = s?.currency ?? settings.data?.market.currency ?? 'USD';
  const top = (cheapest.data ?? []).filter((t) => t.costToGoMinor !== null && t.state !== 'at_target').slice(0, 15);

  return (
    <Page
      toolbar={
        <PageToolbar
          left={
            <>
              <ToolbarButton icon={IconCurrencyDollar} label="Refresh Prices" spinning={refreshPrices.running} disabled={refreshPrices.running} onClick={refreshPrices.start} />
              <ToolbarButton icon={IconRefresh} label="Sync Library" spinning={sync.isPending} disabled={sync.isPending} onClick={() => sync.mutate(undefined)} />
            </>
          }
        />
      }
    >
      {summary.isError && <Text c="red">{(summary.error as Error).message}</Text>}
      {summary.isLoading && <Center p="xl"><Loader /></Center>}
      {s && (
        <SimpleGrid cols={{ base: 1, xs: 2, lg: 4 }} spacing="md" mb="lg">
          <Stat label="Legit" value={`${s.percentLegit}%`}>
            <ProgressBar percent={s.percentLegit} color={STATE_COLORS.at_target} />
          </Stat>
          <Stat label="Titles at target" value={`${s.atTargetCount} / ${s.titleCount}`} />
          <Stat label="Cost to go legit" value={formatMoney(s.costToGoMinor, s.currency)}>
            <Text size="xs" c="dimmed">{s.titlesWithoutPrice} title(s) without a price</Text>
          </Stat>
          <Stat label="Spent so far" value={formatMoney(s.spentMinor, s.currency)} />
        </SimpleGrid>
      )}

      <SectionTitle>Cheapest wins</SectionTitle>
      <Table className="legit-table" highlightOnHover>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Title</Table.Th>
            <Table.Th>Type</Table.Th>
            <Table.Th>Status</Table.Th>
            <Table.Th ta="right">Cost to go</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {top.map((t) => (
            <Table.Tr key={t.id}>
              <Table.Td>
                <Link to={`/titles/${t.id}`} className="legit-link">{t.title}</Link>
                {t.year && <Text span c="dimmed"> ({t.year})</Text>}
              </Table.Td>
              <Table.Td>{t.kind === 'movie' ? 'Movie' : 'Series'}</Table.Td>
              <Table.Td><StateBadge state={t.state} mode={mode} nothingAired={t.kind === 'series' && t.totalCount === 0} ownedFormats={t.ownedFormats} /></Table.Td>
              <Table.Td ta="right">{formatMoney(t.costToGoMinor, currency)}</Table.Td>
            </Table.Tr>
          ))}
          {!cheapest.isLoading && top.length === 0 && (
            <Table.Tr><Table.Td colSpan={4}><Text c="dimmed">Nothing priced yet. Use Refresh Prices.</Text></Table.Td></Table.Tr>
          )}
        </Table.Tbody>
      </Table>
    </Page>
  );
}
