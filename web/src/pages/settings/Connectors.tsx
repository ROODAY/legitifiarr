import { Alert, Modal, PasswordInput, Select, Stack, Switch, Text, TextInput } from '@mantine/core';
import { useForm } from '@mantine/form';
import { notifications } from '@mantine/notifications';
import { IconPlugConnected, IconRefresh } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../../api/client';
import type { Connector } from '../../api/types';
import { AddCard, ModalFooter, SettingsCard, type CardLabel } from '../../components/cards';
import { Page, PageToolbar, SectionTitle, ToolbarButton } from '../../components/layout';
import { confirmDelete } from '../../lib/confirm';
import { useApiMutation } from '../../lib/mutate';

const KEY = ['connectors'];

interface FormValues { type: string; name: string; url: string; apiKey: string; enabled: boolean }
type TestResults = Record<number, { ok: boolean; error?: string }>;

function ConnectorForm({ editing, onClose, onDelete }: { editing: Connector | null; onClose: () => void; onDelete: () => void }) {
  const types = useQuery({ queryKey: ['connector-types'], queryFn: api.connectors.types });
  const [result, setResult] = useState<{ ok: boolean; error?: string } | null>(null);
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
  // Tests the saved connector, so save changes first.
  const test = useApiMutation(() => api.connectors.test(editing!.id), [], setResult);
  return (
    <form onSubmit={form.onSubmit((v) => save.mutate(v))}>
      <Stack gap="sm">
        <Select label="Type" data={(types.data ?? []).map((t) => ({ value: t.type, label: t.label }))} disabled={!!editing} allowDeselect={false} {...form.getInputProps('type')} />
        <TextInput label="Name" required placeholder="e.g. Radarr 4K" {...form.getInputProps('name')} />
        <TextInput
          label="URL"
          required
          placeholder={form.values.type === 'sonarr' ? 'http://sonarr:8989' : 'http://radarr:7878'}
          description="Must be reachable from the Legitifiarr server, e.g. a container name or a tailnet address."
          {...form.getInputProps('url')}
        />
        <PasswordInput label="API key" required description="Settings → General → Security in Sonarr/Radarr" {...form.getInputProps('apiKey')} />
        <Switch label="Enabled" {...form.getInputProps('enabled', { type: 'checkbox' })} />
        {result && (
          <Alert color={result.ok ? 'green' : 'red'} p="xs">{result.ok ? 'Connection OK' : `Test failed: ${result.error}`}</Alert>
        )}
      </Stack>
      <ModalFooter
        onDelete={editing ? onDelete : undefined}
        onTest={editing && !form.isDirty() ? () => test.mutate(undefined) : undefined}
        testing={test.isPending}
        onCancel={onClose}
        saving={save.isPending}
      />
    </form>
  );
}

export function Connectors() {
  const list = useQuery({ queryKey: KEY, queryFn: api.connectors.list });
  const types = useQuery({ queryKey: ['connector-types'], queryFn: api.connectors.types });
  const [editing, setEditing] = useState<Connector | null>(null);
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<TestResults>({});

  const testAll = useApiMutation(
    async () => {
      const all = list.data ?? [];
      const rs = await Promise.all(all.map((c) => api.connectors.test(c.id).catch((e: Error) => ({ ok: false, error: e.message }))));
      return Object.fromEntries(all.map((c, i) => [c.id, rs[i]!])) as TestResults;
    },
    [],
    (r) => {
      setResults(r);
      const failed = Object.values(r).filter((x) => !x.ok).length;
      notifications.show({ color: failed ? 'red' : 'green', message: failed ? `${failed} connector(s) failed the test` : 'All connectors OK' });
    },
  );
  const remove = useApiMutation((c: Connector) => api.connectors.remove(c.id), [KEY], () => setOpen(false));
  const sync = useApiMutation(() => api.connectors.syncAll(), [KEY, ['titles'], ['summary']], (r) => {
    const failed = Object.values(r).filter((x) => 'error' in x).length;
    notifications.show({
      color: failed ? 'yellow' : 'green',
      message: failed ? `Sync finished with ${failed} failing connector(s)` : 'Sync complete',
    });
  });

  const typeLabel = (t: string) => types.data?.find((x) => x.type === t)?.label ?? t;
  const labelsFor = (c: Connector): CardLabel[] => {
    const r = results[c.id];
    const labels: CardLabel[] = [{ text: typeLabel(c.type), color: 'legit' }];
    if (!c.enabled) labels.push({ text: 'Disabled', color: 'gray' });
    if (r) labels.push(r.ok ? { text: 'Test OK', color: 'green' } : { text: 'Test failed', color: 'red', title: r.error });
    else if (c.lastError) labels.push({ text: 'Sync failing', color: 'red', title: c.lastError });
    else if (!c.lastSyncAt) labels.push({ text: 'Never synced', color: 'yellow' });
    return labels;
  };
  const edit = (c: Connector | null) => { setEditing(c); setOpen(true); };

  return (
    <Page
      toolbar={
        <PageToolbar
          left={
            <>
              <ToolbarButton icon={IconRefresh} label="Sync Library" spinning={sync.isPending} disabled={sync.isPending} onClick={() => sync.mutate(undefined)} />
              <ToolbarButton icon={IconPlugConnected} label="Test All" spinning={testAll.isPending} disabled={testAll.isPending || !list.data?.length} onClick={() => testAll.mutate(undefined)} />
            </>
          }
        />
      }
    >
      <SectionTitle>Connectors</SectionTitle>
      <Text c="dimmed" size="sm" mb="md">
        Each Sonarr and Radarr you add is synced into one library. A title on several servers appears once.
      </Text>
      {list.error && <Alert color="red" mb="md">{list.error.message}</Alert>}
      <div className="legit-cards">
        {(list.data ?? []).map((c) => {
          const r = results[c.id];
          const error = r && !r.ok ? r.error : c.lastError;
          return (
            <SettingsCard key={c.id} name={c.name} labels={labelsFor(c)} onClick={() => edit(c)}>
              <Text size="xs" c="dimmed" mt={8} truncate>{c.url}</Text>
              <Text size="xs" c="dimmed">Last sync: {c.lastSyncAt ? new Date(c.lastSyncAt).toLocaleString() : 'never'}</Text>
              {error && <Text size="xs" c="red" mt={4} lineClamp={2}>{error}</Text>}
            </SettingsCard>
          );
        })}
        <AddCard label="Add connector" onClick={() => edit(null)} />
      </div>
      <Modal opened={open} onClose={() => setOpen(false)} title={editing ? `Edit ${typeLabel(editing.type)} – ${editing.name}` : 'Add connector'}>
        {open && (
          <ConnectorForm
            editing={editing}
            onClose={() => setOpen(false)}
            onDelete={() => editing && confirmDelete(editing.name, () => remove.mutate(editing))}
          />
        )}
      </Modal>
    </Page>
  );
}
