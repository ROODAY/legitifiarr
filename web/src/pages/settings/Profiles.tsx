import { Alert, Modal, Select, Stack, Switch, Text, TextInput } from '@mantine/core';
import { useForm } from '@mantine/form';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../../api/client';
import type { Profile, ProfileInput } from '../../api/types';
import { AddCard, ModalFooter, SettingsCard, type CardLabel } from '../../components/cards';
import { Page, SectionTitle } from '../../components/layout';
import { confirmDelete } from '../../lib/confirm';
import { formatLabel } from '../../lib/format';
import { useApiMutation } from '../../lib/mutate';

const KEY = ['profiles'];
const NONE = 'none';
const PHYSICAL = [NONE, 'dvd', 'bluray', 'uhd_bluray'] as const;
const DIGITAL = [NONE, 'digital_sd', 'digital_hd', 'digital_uhd'] as const;
const options = (values: readonly string[]) =>
  values.map((v) => ({ value: v, label: v === NONE ? 'Not wanted' : formatLabel(v as never) }));

interface FormValues { name: string; physical: string; digital: string; isDefault: boolean }

function ProfileForm({ editing, onClose, onDelete }: { editing: Profile | null; onClose: () => void; onDelete: () => void }) {
  const form = useForm<FormValues>({
    initialValues: {
      name: editing?.name ?? '',
      physical: editing?.physicalMin ?? NONE,
      digital: editing?.digitalMin ?? NONE,
      isDefault: editing?.isDefault ?? false,
    },
  });
  const save = useApiMutation(
    (v: FormValues) => {
      const body: ProfileInput = {
        name: v.name,
        physicalMin: v.physical === NONE ? null : (v.physical as ProfileInput['physicalMin']),
        digitalMin: v.digital === NONE ? null : (v.digital as ProfileInput['digitalMin']),
        isDefault: v.isDefault,
      };
      return editing ? api.profiles.update(editing.id, body) : api.profiles.create(body);
    },
    [KEY, ['titles'], ['summary']],
    onClose,
  );
  return (
    <form onSubmit={form.onSubmit((v) => save.mutate(v))}>
      <Stack gap="sm">
        <TextInput label="Name" required {...form.getInputProps('name')} />
        <Select label="Physical minimum" description="The lowest physical format that counts as legit" data={options(PHYSICAL)} allowDeselect={false} {...form.getInputProps('physical')} />
        <Select label="Digital minimum" description="The lowest digital quality that counts as legit" data={options(DIGITAL)} allowDeselect={false} {...form.getInputProps('digital')} />
        <Switch label="Default profile" description="Used for titles without a profile of their own" disabled={editing?.isDefault} {...form.getInputProps('isDefault', { type: 'checkbox' })} />
      </Stack>
      <ModalFooter onDelete={editing && !editing.isDefault ? onDelete : undefined} onCancel={onClose} saving={save.isPending} />
    </form>
  );
}

export function Profiles() {
  const list = useQuery({ queryKey: KEY, queryFn: api.profiles.list });
  const [editing, setEditing] = useState<Profile | null>(null);
  const [open, setOpen] = useState(false);
  const remove = useApiMutation((p: Profile) => api.profiles.remove(p.id), [KEY, ['titles'], ['summary']], () => setOpen(false));
  const edit = (p: Profile | null) => { setEditing(p); setOpen(true); };
  const labelsFor = (p: Profile): CardLabel[] => [
    ...(p.physicalMin ? [{ text: `${formatLabel(p.physicalMin as never)}+`, color: 'legit' }] : []),
    ...(p.digitalMin ? [{ text: `${formatLabel(p.digitalMin as never)}+`, color: 'legit' }] : []),
    ...(p.isDefault ? [{ text: 'Default', color: 'green' }] : []),
  ];

  return (
    <Page>
      <SectionTitle>Profiles</SectionTitle>
      <Text c="dimmed" size="sm" mb="md">
        A profile sets the minimum format that counts as owning a title legitimately, physical or digital.
      </Text>
      {list.error && <Alert color="red" mb="md">{list.error.message}</Alert>}
      <div className="legit-cards">
        {(list.data ?? []).map((p) => (
          <SettingsCard key={p.id} name={p.name} labels={labelsFor(p)} onClick={() => edit(p)} />
        ))}
        <AddCard label="Add profile" onClick={() => edit(null)} />
      </div>
      <Modal opened={open} onClose={() => setOpen(false)} title={editing ? `Edit profile – ${editing.name}` : 'Add profile'}>
        {open && (
          <ProfileForm
            editing={editing}
            onClose={() => setOpen(false)}
            onDelete={() => editing && confirmDelete(editing.name, () => remove.mutate(editing))}
          />
        )}
      </Modal>
    </Page>
  );
}
