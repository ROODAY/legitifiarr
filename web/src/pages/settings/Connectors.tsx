import { Alert, Badge, Button, Group, Modal, PasswordInput, Select, Stack, Switch, Table, Text, TextInput, Title } from '@mantine/core';
import { useForm } from '@mantine/form';
import { notifications } from '@mantine/notifications';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../../api/client';
import type { Connector } from '../../api/types';
import { useApiMutation } from '../../lib/mutate';
import { confirmDelete } from '../../lib/confirm';

const KEY = ['connectors'];

interface FormValues { type: string; name: string; url: string; apiKey: string; enabled: boolean }

function ConnectorForm({ editing, onClose }: { editing: Connector | null; onClose: () => void }) {
  const types = useQuery({ queryKey: ['connector-types'], queryFn: api.connectors.types });
  const form = useForm<FormValues>({
    initialValues: editing
      ? { type: editing.type, name: editing.name, url: editing.url, apiKey: editing.apiKey, enabled: editing.enabled }
      : { type: 'radarr', name: '', url: '', apiKey: '', enabled: true },
  });
  const save = useApiMutation(
    (v: FormValues) =>
      editing
        ? api.connectors.update(editing.id, { name: v.name, url: v.url, apiKey: v.apiKey, enabled: v.enabled })
        : api.connectors.create({ ...v, type: v.type as 'sonarr' | 'radarr' }),
    [KEY],
    onClose,
  );
  return (
    <form onSubmit={form.onSubmit((v) => save.mutate(v))}>
      <Stack>
        <Select label="Type" data={(types.data ?? []).map((t) => ({ value: t.type, label: t.label }))} disabled={!!editing} allowDeselect={false} {...form.getInputProps('type')} />
        <TextInput label="Name" required {...form.getInputProps('name')} />
        <TextInput label="URL" placeholder="http://localhost:7878" required {...form.getInputProps('url')} />
        <PasswordInput label="API key" required {...form.getInputProps('apiKey')} />
        <Switch label="Enabled" {...form.getInputProps('enabled', { type: 'checkbox' })} />
        <Button type="submit" loading={save.isPending}>Save</Button>
      </Stack>
    </form>
  );
}

export function Connectors() {
  const list = useQuery({ queryKey: KEY, queryFn: api.connectors.list });
  const [editing, setEditing] = useState<Connector | null>(null);
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<Record<number, { ok: boolean; error?: string }>>({});

  const test = useApiMutation((c: Connector) => api.connectors.test(c.id).then((r) => ({ id: c.id, r })), [], ({ id, r }) =>
    setResults((prev) => ({ ...prev, [id]: r })),
  );
  const remove = useApiMutation((c: Connector) => api.connectors.remove(c.id), [KEY]);
  const sync = useApiMutation(() => api.connectors.syncAll(), [KEY, ['titles'], ['summary']], (r) => {
    const failed = Object.values(r).filter((x) => 'error' in x).length;
    notifications.show({
      color: failed ? 'yellow' : 'green',
      message: failed ? `Sync finished with ${failed} failing connector(s)` : 'Sync complete',
    });
  });

  return (
    <Stack>
      <Group justify="space-between">
        <Title order={2}>Connectors</Title>
        <Group>
          <Button variant="default" loading={sync.isPending} onClick={() => sync.mutate(undefined)}>Sync now</Button>
          <Button onClick={() => { setEditing(null); setOpen(true); }}>Add connector</Button>
        </Group>
      </Group>
      {list.error && <Alert color="red">{list.error.message}</Alert>}
      <Table>
        <Table.Thead>
          <Table.Tr><Table.Th>Name</Table.Th><Table.Th>Type</Table.Th><Table.Th>URL</Table.Th><Table.Th>Last sync</Table.Th><Table.Th>Status</Table.Th><Table.Th /></Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {(list.data ?? []).map((c) => {
            const r = results[c.id];
            return (
              <Table.Tr key={c.id}>
                <Table.Td>{c.name} {!c.enabled && <Badge color="gray">disabled</Badge>}</Table.Td>
                <Table.Td>{c.type}</Table.Td>
                <Table.Td>{c.url}</Table.Td>
                <Table.Td>{c.lastSyncAt ? new Date(c.lastSyncAt).toLocaleString() : 'Never'}</Table.Td>
                <Table.Td>
                  {c.lastError && <Text c="red" size="sm">{c.lastError}</Text>}
                  {r && <Text c={r.ok ? 'green' : 'red'} size="sm">{r.ok ? 'Connection OK' : `Test failed: ${r.error}`}</Text>}
                </Table.Td>
                <Table.Td>
                  <Group gap="xs" wrap="nowrap">
                    <Button size="xs" variant="default" loading={test.isPending && test.variables?.id === c.id} onClick={() => test.mutate(c)}>Test</Button>
                    <Button size="xs" variant="default" onClick={() => { setEditing(c); setOpen(true); }}>Edit</Button>
                    <Button size="xs" color="red" variant="light" onClick={() => confirmDelete(c.name, () => remove.mutate(c))}>Delete</Button>
                  </Group>
                </Table.Td>
              </Table.Tr>
            );
          })}
        </Table.Tbody>
      </Table>
      <Modal opened={open} onClose={() => setOpen(false)} title={editing ? 'Edit connector' : 'Add connector'}>
        {open && <ConnectorForm editing={editing} onClose={() => setOpen(false)} />}
      </Modal>
    </Stack>
  );
}
