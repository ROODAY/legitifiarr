import { Anchor, Badge, Table, Text } from '@mantine/core';
import { IconAlertTriangle, IconCircleCheck } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api } from '../../api/client';
import { Page, SectionTitle } from '../../components/layout';

interface HealthItem { source: string; message: string; to: string }

/** System → Status, as on the *arrs: health checks first, then About. */
export function SystemStatus() {
  const status = useQuery({ queryKey: ['system-status'], queryFn: api.system.status });
  const connectors = useQuery({ queryKey: ['connectors'], queryFn: api.connectors.list });
  const sources = useQuery({ queryKey: ['price-sources'], queryFn: api.sources.list });

  const health: HealthItem[] = [
    ...(connectors.data ?? [])
      .filter((c) => c.enabled && c.lastError)
      .map((c) => ({ source: c.name, message: `Library sync failed: ${c.lastError}`, to: '/settings/connectors' })),
    ...(connectors.data ?? [])
      .filter((c) => c.enabled && !c.lastError && !c.lastSyncAt)
      .map((c) => ({ source: c.name, message: 'Has never synced', to: '/settings/connectors' })),
    ...(sources.data ?? [])
      .filter((s) => s.enabled && s.lastError)
      .map((s) => ({ source: s.name, message: `Price source failing: ${s.lastError}`, to: '/settings/sources' })),
  ];
  if (connectors.data && connectors.data.length === 0) {
    health.push({ source: 'Connectors', message: 'No Sonarr or Radarr connected', to: '/settings/connectors' });
  }

  return (
    <Page>
      <SectionTitle>Health</SectionTitle>
      {health.length === 0 ? (
        <Text c="dimmed" mb="md"><IconCircleCheck size={16} style={{ verticalAlign: -3, color: 'var(--legit-success)' }} /> No issues with your configuration</Text>
      ) : (
        <Table className="legit-table" mb="md">
          <Table.Tbody>
            {health.map((h, i) => (
              <Table.Tr key={i}>
                <Table.Td w={30}><IconAlertTriangle size={18} color="var(--legit-warning)" /></Table.Td>
                <Table.Td w={200}>{h.source}</Table.Td>
                <Table.Td>{h.message}</Table.Td>
                <Table.Td ta="right"><Anchor component={Link} to={h.to} size="sm">Settings</Anchor></Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      )}

      <SectionTitle>About</SectionTitle>
      {status.isError && <Text c="red">{(status.error as Error).message}</Text>}
      <Table className="legit-table" withRowBorders={false} maw={600}>
        <Table.Tbody>
          <Table.Tr><Table.Td w={200} fw={700} ta="right">Version</Table.Td><Table.Td>{status.data?.version ?? '…'}</Table.Td></Table.Tr>
          <Table.Tr><Table.Td fw={700} ta="right">Connectors</Table.Td><Table.Td>{status.data?.connectorCount ?? '…'}</Table.Td></Table.Tr>
          <Table.Tr><Table.Td fw={700} ta="right">Price sources</Table.Td><Table.Td>{status.data?.sourceCount ?? '…'}</Table.Td></Table.Tr>
          <Table.Tr>
            <Table.Td fw={700} ta="right">Project</Table.Td>
            <Table.Td><Anchor href="https://github.com/ROODAY/legitifiarr" target="_blank" rel="noreferrer">github.com/ROODAY/legitifiarr</Anchor></Table.Td>
          </Table.Tr>
          <Table.Tr>
            <Table.Td fw={700} ta="right">Releases</Table.Td>
            <Table.Td>
              <Anchor href="https://github.com/ROODAY/legitifiarr/releases" target="_blank" rel="noreferrer">Release notes</Anchor>{' '}
              <Badge variant="light" size="sm">GHCR: ghcr.io/rooday/legitifiarr</Badge>
            </Table.Td>
          </Table.Tr>
        </Table.Tbody>
      </Table>
    </Page>
  );
}
