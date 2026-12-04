import { Alert, Modal, PasswordInput, Select, Stack, Switch, Text, TextInput } from '@mantine/core';
import { useForm } from '@mantine/form';
import { notifications } from '@mantine/notifications';
import { IconPlugConnected } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../../api/client';
import type { PriceSource, PriceSourceType } from '../../api/types';
import { AddCard, ModalFooter, SettingsCard, type CardLabel } from '../../components/cards';
import { Page, PageToolbar, SectionTitle, ToolbarButton } from '../../components/layout';
import { confirmDelete } from '../../lib/confirm';
import { useApiMutation } from '../../lib/mutate';

const KEY = ['price-sources'];

interface FormValues { type: string; name: string; enabled: boolean; config: Record<string, string> }
type TestResults = Record<number, { ok: boolean; error?: string }>;

function SourceForm({ editing, types, onClose, onDelete }: {
  editing: PriceSource | null; types: PriceSourceType[]; onClose: () => void; onDelete: () => void;
}) {
  const [result, setResult] = useState<{ ok: boolean; error?: string } | null>(null);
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
  const test = useApiMutation(() => api.sources.test(editing!.id), [KEY], setResult);
  return (
    <form onSubmit={form.onSubmit((v) => save.mutate(v))}>
      <Stack gap="sm">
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
          description={def ? `Prices for ${def.kinds.join(' and ')} copies` : undefined}
        />
        <TextInput label="Name" required {...form.getInputProps('name')} />
        {def?.configFields.map((f) => {
          const Input = f.secret ? PasswordInput : TextInput;
          return <Input key={f.key} label={f.label} required={f.required} {...form.getInputProps(`config.${f.key}`)} value={form.values.config[f.key] ?? ''} />;
        })}
        <Switch label="Enabled" {...form.getInputProps('enabled', { type: 'checkbox' })} />
        {result && (
          <Alert color={result.ok ? 'green' : 'red'} p="xs">{result.ok ? 'Test OK' : `Test failed: ${result.error}`}</Alert>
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

export function PriceSources() {
  const list = useQuery({ queryKey: KEY, queryFn: api.sources.list });
  const types = useQuery({ queryKey: ['price-source-types'], queryFn: api.sources.types });
  const settings = useQuery({ queryKey: ['settings'], queryFn: api.settings.get });
  const [editing, setEditing] = useState<PriceSource | null>(null);
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<TestResults>({});

  const testAll = useApiMutation(
    async () => {
      const all = list.data ?? [];
      const rs = await Promise.all(all.map((s) => api.sources.test(s.id).catch((e: Error) => ({ ok: false, error: e.message }))));
      return Object.fromEntries(all.map((s, i) => [s.id, rs[i]!])) as TestResults;
    },
    [KEY],
    (r) => {
      setResults(r);
      const failed = Object.values(r).filter((x) => !x.ok).length;
      notifications.show({ color: failed ? 'red' : 'green', message: failed ? `${failed} source(s) failed the test` : 'All price sources OK' });
    },
  );
  const remove = useApiMutation((s: PriceSource) => api.sources.remove(s.id), [KEY], () => setOpen(false));

  const country = settings.data?.market.country;
  const typeOf = (s: PriceSource) => types.data?.find((t) => t.type === s.type);
  const labelsFor = (s: PriceSource): CardLabel[] => {
    const t = typeOf(s);
    const labels: CardLabel[] = [];
    for (const k of t?.kinds ?? []) labels.push({ text: k === 'physical' ? 'Physical' : 'Digital', color: 'legit' });
    if (!s.enabled) labels.push({ text: 'Disabled', color: 'gray' });
    const sc = t?.supportedCountries;
    if (country && Array.isArray(sc) && !sc.includes(country)) labels.push({ text: `Not in ${country}`, color: 'yellow' });
    const r = results[s.id];
    if (r) labels.push(r.ok ? { text: 'Test OK', color: 'green' } : { text: 'Test failed', color: 'red', title: r.error });
    else if (s.lastError) labels.push({ text: 'Failing', color: 'red', title: s.lastError });
    return labels;
  };
  const edit = (s: PriceSource | null) => { setEditing(s); setOpen(true); };

  return (
    <Page
      toolbar={
        <PageToolbar
          left={<ToolbarButton icon={IconPlugConnected} label="Test All" spinning={testAll.isPending} disabled={testAll.isPending || !list.data?.length} onClick={() => testAll.mutate(undefined)} />}
        />
      }
    >
      <SectionTitle>Price sources</SectionTitle>
      {list.error && <Alert color="red" mb="md">{list.error.message}</Alert>}
      <div className="legit-cards">
        {(list.data ?? []).map((s) => {
          const r = results[s.id];
          const error = r && !r.ok ? r.error : s.lastError;
          return (
            <SettingsCard key={s.id} name={s.name} labels={labelsFor(s)} onClick={() => edit(s)}>
              <Text size="xs" c="dimmed" mt={8}>{typeOf(s)?.label ?? s.type}</Text>
              <Text size="xs" c="dimmed">Last success: {s.lastSuccessAt ? new Date(s.lastSuccessAt).toLocaleString() : 'never'}</Text>
              {error && <Text size="xs" c="red" mt={4} lineClamp={2}>{error}</Text>}
            </SettingsCard>
          );
        })}
        {types.data && <AddCard label="Add price source" onClick={() => edit(null)} />}
      </div>
      <Modal opened={open} onClose={() => setOpen(false)} title={editing ? `Edit ${editing.name}` : 'Add price source'}>
        {open && types.data && (
          <SourceForm
            editing={editing}
            types={types.data}
            onClose={() => setOpen(false)}
            onDelete={() => editing && confirmDelete(editing.name, () => remove.mutate(editing))}
          />
        )}
      </Modal>
    </Page>
  );
}
