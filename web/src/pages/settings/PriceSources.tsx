import { Alert, Badge, Button, Group, Modal, PasswordInput, Select, Stack, Switch, Table, Text, TextInput, Title } from '@mantine/core';
import { useForm } from '@mantine/form';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../../api/client';
import type { PriceSource, PriceSourceType } from '../../api/types';
import { useApiMutation } from '../../lib/mutate';
import { confirmDelete } from '../../lib/confirm';

const KEY = ['price-sources'];

interface FormValues { type: string; name: string; enabled: boolean; config: Record<string, string> }

function SourceForm({ editing, types, onClose }: { editing: PriceSource | null; types: PriceSourceType[]; onClose: () => void }) {
  const form = useForm<FormValues>({
    initialValues: editing
      ? { type: editing.type, name: editing.name, enabled: editing.enabled, config: editing.config }
      : { type: types[0]?.type ?? '', name: types[0]?.label ?? '', enabled: true, config: {} },
  });
  const def = types.find((t) => t.type === form.values.type);
  const save = useApiMutation(
    (v: FormValues) =>
      editing
        ? api.sources.update(editing.id, { name: v.name, enabled: v.enabled, config: v.config })
        : api.sources.create(v),
    [KEY],
    onClose,
  );
  return (
    <form onSubmit={form.onSubmit((v) => save.mutate(v))}>
      <Stack>
        <Select
          label="Type"
          data={types.map((t) => ({ value: t.type, label: t.label }))}
          disabled={!!editing}
          allowDeselect={false}
          value={form.values.type}
          onChange={(v) => {
            const t = types.find((x) => x.type === v);
            form.setValues({ type: v ?? '', name: t?.label ?? '', config: {} });
          }}
        />
        <TextInput label="Name" required {...form.getInputProps('name')} />
        {def?.configFields.map((f) => {
          const Input = f.secret ? PasswordInput : TextInput;
          return <Input key={f.key} label={f.label} required={f.required} {...form.getInputProps(`config.${f.key}`)} value={form.values.config[f.key] ?? ''} />;
        })}
        <Switch label="Enabled" {...form.getInputProps('enabled', { type: 'checkbox' })} />
        <Button type="submit" loading={save.isPending}>Save</Button>
      </Stack>
    </form>
  );
}

export function PriceSources() {
  const list = useQuery({ queryKey: KEY, queryFn: api.sources.list });
  const types = useQuery({ queryKey: ['price-source-types'], queryFn: api.sources.types });
  const settings = useQuery({ queryKey: ['settings'], queryFn: api.settings.get });
  const [editing, setEditing] = useState<PriceSource | null>(null);
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<Record<number, { ok: boolean; error?: string }>>({});

  const test = useApiMutation((s: PriceSource) => api.sources.test(s.id).then((r) => ({ id: s.id, r })), [KEY], ({ id, r }) =>
    setResults((prev) => ({ ...prev, [id]: r })),
  );
  const toggle = useApiMutation((s: PriceSource) => api.sources.update(s.id, { enabled: !s.enabled }), [KEY]);
  const remove = useApiMutation((s: PriceSource) => api.sources.remove(s.id), [KEY]);

  const country = settings.data?.market.country;
  const unsupported = (s: PriceSource) => {
    const sc = types.data?.find((t) => t.type === s.type)?.supportedCountries;
    return !!country && Array.isArray(sc) && !sc.includes(country);
  };

  return (
    <Stack>
      <Group justify="space-between">
        <Title order={2}>Price sources</Title>
        <Button disabled={!types.data} onClick={() => { setEditing(null); setOpen(true); }}>Add price source</Button>
      </Group>
      {list.error && <Alert color="red">{list.error.message}</Alert>}
      <Table>
        <Table.Thead>
          <Table.Tr><Table.Th>Name</Table.Th><Table.Th>Type</Table.Th><Table.Th>Enabled</Table.Th><Table.Th>Health</Table.Th><Table.Th /></Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {(list.data ?? []).map((s) => {
            const r = results[s.id];
            return (
              <Table.Tr key={s.id}>
                <Table.Td>
                  {s.name} {unsupported(s) && <Badge color="yellow">Not available in {country}</Badge>}
                </Table.Td>
                <Table.Td>{types.data?.find((t) => t.type === s.type)?.label ?? s.type}</Table.Td>
                <Table.Td><Switch checked={s.enabled} onChange={() => toggle.mutate(s)} aria-label={`Enable ${s.name}`} /></Table.Td>
                <Table.Td>
                  <Text size="sm">Last success: {s.lastSuccessAt ? new Date(s.lastSuccessAt).toLocaleString() : 'Never'}</Text>
                  {s.lastError && <Text c="red" size="sm">{s.lastError}</Text>}
                  {r && <Text c={r.ok ? 'green' : 'red'} size="sm">{r.ok ? 'Test OK' : `Test failed: ${r.error}`}</Text>}
                </Table.Td>
                <Table.Td>
                  <Group gap="xs" wrap="nowrap">
                    <Button size="xs" variant="default" loading={test.isPending && test.variables?.id === s.id} onClick={() => test.mutate(s)}>Test</Button>
                    <Button size="xs" variant="default" onClick={() => { setEditing(s); setOpen(true); }}>Edit</Button>
                    <Button size="xs" color="red" variant="light" onClick={() => confirmDelete(s.name, () => remove.mutate(s))}>Delete</Button>
                  </Group>
                </Table.Td>
              </Table.Tr>
            );
          })}
        </Table.Tbody>
      </Table>
      <Modal opened={open} onClose={() => setOpen(false)} title={editing ? 'Edit price source' : 'Add price source'}>
        {open && types.data && <SourceForm editing={editing} types={types.data} onClose={() => setOpen(false)} />}
      </Modal>
    </Stack>
  );
}
