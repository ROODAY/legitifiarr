import { Anchor, Button, Card, Group, SimpleGrid, Stack, Table, Text, Title } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import { formatMoney } from '../lib/format';
import { useSettings } from '../lib/useSettings';
import { StateBadge } from './StateBadge';

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Card withBorder>
      <Text size="sm" c="dimmed">{label}</Text>
      <Text size="xl" fw={700}>{value}</Text>
    </Card>
  );
}

/** "Refresh prices" for every title whose prices are missing or stale; polls while the server runs it. */
function RefreshPricesButton() {
  const qc = useQueryClient();
  const status = useQuery({
    queryKey: ['prices-refresh'],
    queryFn: api.prices.refreshStatus,
    refetchInterval: (q) => (q.state.data?.running ? 3000 : false),
  });
  const running = status.data?.running ?? false;
  const wasRunning = useRef(false);
  useEffect(() => {
    if (running || wasRunning.current) {
      // Show prices as they arrive, and once more when the run ends.
      void qc.invalidateQueries({ queryKey: ['summary'] });
      void qc.invalidateQueries({ queryKey: ['titles'] });
    }
    if (wasRunning.current && !running) notifications.show({ color: 'green', message: 'Price refresh finished' });
    wasRunning.current = running;
  }, [running, status.dataUpdatedAt, qc]);
  const start = async () => {
    try {
      await api.prices.refreshAll();
    } catch {
      // already running: just follow it
    }
    qc.setQueryData(['prices-refresh'], { running: true });
  };
  return <Button onClick={() => void start()} loading={running}>Refresh prices</Button>;
}

export function Dashboard() {
  const summary = useQuery({ queryKey: ['summary'], queryFn: api.summary });
  const cheapest = useQuery({ queryKey: ['titles', 'cheapest'], queryFn: () => api.titles.list({ sort: 'cost', dir: 'asc' }) });
  const settings = useSettings();
  const s = summary.data;
  const mode = settings.data?.displayMode ?? 'simple';
  const top = (cheapest.data ?? []).filter((t) => t.costToGoMinor !== null && t.state !== 'at_target').slice(0, 10);
  return (
    <Stack>
      <Group justify="space-between">
        <Title order={2}>Dashboard</Title>
        <RefreshPricesButton />
      </Group>
      {summary.isError && <Text c="red">{(summary.error as Error).message}</Text>}
      {s && (
        <SimpleGrid cols={{ base: 1, sm: 2, lg: 5 }}>
          <Stat label="Legit" value={`${s.percentLegit}%`} />
          <Stat label="Titles at target" value={`${s.atTargetCount} / ${s.titleCount}`} />
          <Stat label="Cost to go legit" value={formatMoney(s.costToGoMinor, s.currency)} />
          <Stat label="Titles without price" value={String(s.titlesWithoutPrice)} />
          <Stat label="Spent so far" value={formatMoney(s.spentMinor, s.currency)} />
        </SimpleGrid>
      )}
      <Title order={3}>Cheapest wins</Title>
      <Table>
        <Table.Tbody>
          {top.map((t) => (
            <Table.Tr key={t.id}>
              <Table.Td><Anchor component={Link} to={`/titles/${t.id}`}>{t.title}</Anchor> {t.year && <Text span c="dimmed">({t.year})</Text>}</Table.Td>
              <Table.Td><StateBadge state={t.state} mode={mode} nothingAired={t.kind === 'series' && t.totalCount === 0} ownedFormats={t.ownedFormats} /></Table.Td>
              <Table.Td ta="right">{formatMoney(t.costToGoMinor, s?.currency ?? settings.data?.market.currency ?? 'USD')}</Table.Td>
            </Table.Tr>
          ))}
          {!cheapest.isLoading && top.length === 0 && (
            <Table.Tr><Table.Td><Group><Text c="dimmed">Nothing priced yet</Text></Group></Table.Td></Table.Tr>
          )}
        </Table.Tbody>
      </Table>
    </Stack>
  );
}
