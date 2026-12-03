import { Alert, Badge, Button, Group, Modal, Select, Stack, Switch, Table, TextInput, Title } from '@mantine/core';
import { useForm } from '@mantine/form';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../../api/client';
import type { Profile, ProfileInput } from '../../api/types';
import { formatLabel } from '../../lib/format';
import { useApiMutation } from '../../lib/mutate';
import { confirmDelete } from '../../lib/confirm';

const KEY = ['profiles'];
const NONE = 'none';
const PHYSICAL = [NONE, 'dvd', 'bluray', 'uhd_bluray'] as const;
const DIGITAL = [NONE, 'digital_sd', 'digital_hd', 'digital_uhd'] as const;
const options = (values: readonly string[]) =>
  values.map((v) => ({ value: v, label: v === NONE ? 'Not wanted' : formatLabel(v as never) }));

interface FormValues { name: string; physical: string; digital: string; isDefault: boolean }

function ProfileForm({ editing, onClose }: { editing: Profile | null; onClose: () => void }) {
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
      <Stack>
        <TextInput label="Name" required {...form.getInputProps('name')} />
        <Select label="Physical minimum" data={options(PHYSICAL)} allowDeselect={false} {...form.getInputProps('physical')} />
        <Select label="Digital minimum" data={options(DIGITAL)} allowDeselect={false} {...form.getInputProps('digital')} />
        <Switch label="Default profile" disabled={editing?.isDefault} {...form.getInputProps('isDefault', { type: 'checkbox' })} />
        <Button type="submit" loading={save.isPending}>Save</Button>
      </Stack>
    </form>
  );
}

export function Profiles() {
  const list = useQuery({ queryKey: KEY, queryFn: api.profiles.list });
  const [editing, setEditing] = useState<Profile | null>(null);
  const [open, setOpen] = useState(false);
  const remove = useApiMutation((p: Profile) => api.profiles.remove(p.id), [KEY, ['titles'], ['summary']]);
  const label = (v: string | null) => (v ? formatLabel(v as never) : 'Not wanted');

  return (
    <Stack>
      <Group justify="space-between">
        <Title order={2}>Profiles</Title>
        <Button onClick={() => { setEditing(null); setOpen(true); }}>Add profile</Button>
      </Group>
      {list.error && <Alert color="red">{list.error.message}</Alert>}
      <Table>
        <Table.Thead>
          <Table.Tr><Table.Th>Name</Table.Th><Table.Th>Physical</Table.Th><Table.Th>Digital</Table.Th><Table.Th /></Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {(list.data ?? []).map((p) => (
            <Table.Tr key={p.id}>
              <Table.Td>{p.name} {p.isDefault && <Badge>default</Badge>}</Table.Td>
              <Table.Td>{label(p.physicalMin)}</Table.Td>
              <Table.Td>{label(p.digitalMin)}</Table.Td>
              <Table.Td>
                <Group gap="xs" wrap="nowrap">
                  <Button size="xs" variant="default" onClick={() => { setEditing(p); setOpen(true); }}>Edit</Button>
                  <Button size="xs" color="red" variant="light" disabled={p.isDefault} onClick={() => confirmDelete(p.name, () => remove.mutate(p))}>Delete</Button>
                </Group>
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      <Modal opened={open} onClose={() => setOpen(false)} title={editing ? 'Edit profile' : 'Add profile'}>
        {open && <ProfileForm editing={editing} onClose={() => setOpen(false)} />}
      </Modal>
    </Stack>
  );
}
