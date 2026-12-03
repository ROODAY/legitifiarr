import { Alert, Button, CopyButton, Divider, Group, MultiSelect, NumberInput, PasswordInput, Select, Stack, Switch, Text, TextInput, Title } from '@mantine/core';
import { useForm } from '@mantine/form';
import { notifications } from '@mantine/notifications';
import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { api } from '../../api/client';
import type { Settings } from '../../api/types';
import { FORMAT_LABELS } from '../../lib/format';
import { COUNTRY_CURRENCY } from '../../lib/market';
import { useApiMutation } from '../../lib/mutate';

interface FormValues {
  country: string; currency: string; language: string;
  displayMode: 'simple' | 'format'; includeSpecials: boolean;
  formats: string[]; sourceTypes: string[]; conditions: string[];
  authEnabled: boolean; authUsername: string; authPassword: string;
  librarySyncCron: string; priceRefreshCron: string; priceStaleDays: number; priceRefreshBatch: number;
}

const toValues = (s: Settings): FormValues => ({
  country: s.market.country, currency: s.market.currency, language: s.market.language,
  displayMode: s.displayMode, includeSpecials: s.includeSpecials,
  formats: s.offerFilters.formats ?? [], sourceTypes: s.offerFilters.sourceTypes ?? [], conditions: s.offerFilters.conditions ?? [],
  authEnabled: s.authEnabled, authUsername: s.authUsername ?? '', authPassword: '',
  librarySyncCron: s.librarySyncCron, priceRefreshCron: s.priceRefreshCron,
  priceStaleDays: s.priceStaleDays, priceRefreshBatch: s.priceRefreshBatch,
});

export function General() {
  const settings = useQuery({ queryKey: ['settings'], queryFn: api.settings.get });
  const types = useQuery({ queryKey: ['price-source-types'], queryFn: api.sources.types });
  const sources = useQuery({ queryKey: ['price-sources'], queryFn: api.sources.list });
  const form = useForm<FormValues>({ initialValues: toValues({ market: { country: '', currency: '', language: '' }, displayMode: 'simple', includeSpecials: false, offerFilters: {}, authEnabled: false, authUsername: null, apiKey: '', librarySyncCron: '', priceRefreshCron: '', priceStaleDays: 7, priceRefreshBatch: 25 }) });
  const { setValues, resetDirty } = form;
  useEffect(() => {
    if (settings.data) {
      const v = toValues(settings.data);
      setValues(v);
      resetDirty(v);
    }
  }, [settings.data, setValues, resetDirty]);

  const save = useApiMutation(
    (v: FormValues) =>
      api.settings.update({
        market: { country: v.country, currency: v.currency, language: v.language },
        displayMode: v.displayMode,
        includeSpecials: v.includeSpecials,
        offerFilters: {
          formats: v.formats as never,
          sourceTypes: v.sourceTypes,
          conditions: v.conditions as never,
        },
        authEnabled: v.authEnabled,
        authUsername: v.authUsername || null,
        ...(v.authPassword ? { authPassword: v.authPassword } : {}),
        librarySyncCron: v.librarySyncCron,
        priceRefreshCron: v.priceRefreshCron,
        priceStaleDays: v.priceStaleDays,
        priceRefreshBatch: v.priceRefreshBatch,
      }),
    [['settings'], ['titles'], ['summary']],
    () => notifications.show({ color: 'green', message: 'Settings saved' }),
  );

  const onCountry = (raw: string) => {
    const country = raw.toUpperCase();
    form.setFieldValue('country', country);
    const currency = COUNTRY_CURRENCY[country];
    if (currency) form.setFieldValue('currency', currency);
  };

  const incompatible = (sources.data ?? []).filter((s) => {
    const sc = types.data?.find((t) => t.type === s.type)?.supportedCountries;
    return Array.isArray(sc) && !sc.includes(form.values.country);
  });

  return (
    <form onSubmit={form.onSubmit((v) => save.mutate(v))}>
      <Stack maw={640}>
        <Title order={2}>General</Title>
        {settings.error && <Alert color="red">{settings.error.message}</Alert>}

        <Title order={4}>Market</Title>
        <Group grow align="flex-start">
          <TextInput label="Country" description="ISO 3166-1, e.g. US" maxLength={2} value={form.values.country} onChange={(e) => onCountry(e.currentTarget.value)} />
          <TextInput label="Currency" description="ISO 4217, e.g. USD" maxLength={3} {...form.getInputProps('currency')} onChange={(e) => form.setFieldValue('currency', e.currentTarget.value.toUpperCase())} />
          <TextInput label="Language" description="ISO 639-1, e.g. en" maxLength={2} {...form.getInputProps('language')} onChange={(e) => form.setFieldValue('language', e.currentTarget.value.toLowerCase())} />
        </Group>
        {incompatible.length > 0 && (
          <Alert color="yellow">
            Not available in {form.values.country}: {incompatible.map((s) => s.name).join(', ')}
          </Alert>
        )}

        <Divider />
        <Title order={4}>Display</Title>
        <Select label="Display mode" allowDeselect={false} data={[{ value: 'simple', label: 'Simple' }, { value: 'format', label: 'Format-aware' }]} {...form.getInputProps('displayMode')} />
        <Switch label="Include specials" {...form.getInputProps('includeSpecials', { type: 'checkbox' })} />

        <Divider />
        <Title order={4}>Default offer filters</Title>
        <MultiSelect label="Formats" clearable placeholder="All formats" data={Object.entries(FORMAT_LABELS).map(([value, label]) => ({ value, label }))} {...form.getInputProps('formats')} />
        <MultiSelect label="Sources" clearable placeholder="All sources" data={(types.data ?? []).map((t) => ({ value: t.type, label: t.label }))} {...form.getInputProps('sourceTypes')} />
        <MultiSelect label="Condition" clearable placeholder="New and used" data={[{ value: 'new', label: 'New' }, { value: 'used', label: 'Used' }]} {...form.getInputProps('conditions')} />

        <Divider />
        <Title order={4}>Authentication</Title>
        <Switch label="Require authentication" {...form.getInputProps('authEnabled', { type: 'checkbox' })} />
        <TextInput label="Username" {...form.getInputProps('authUsername')} />
        <PasswordInput label="Password" description="Leave blank to keep the current password" autoComplete="new-password" {...form.getInputProps('authPassword')} />
        <Group align="flex-end">
          <TextInput label="API key" readOnly value={settings.data?.apiKey ?? ''} style={{ flex: 1 }} />
          <CopyButton value={settings.data?.apiKey ?? ''}>
            {({ copied, copy }) => <Button variant="default" onClick={copy}>{copied ? 'Copied' : 'Copy'}</Button>}
          </CopyButton>
        </Group>

        <Divider />
        <Title order={4}>Schedules</Title>
        <TextInput label="Library sync (cron)" {...form.getInputProps('librarySyncCron')} />
        <TextInput label="Price refresh (cron)" {...form.getInputProps('priceRefreshCron')} />
        <Group grow>
          <NumberInput label="Prices stale after (days)" min={1} allowDecimal={false} {...form.getInputProps('priceStaleDays')} />
          <NumberInput label="Refresh batch size" min={1} allowDecimal={false} {...form.getInputProps('priceRefreshBatch')} />
        </Group>
        <Text size="xs" c="dimmed">Cron expressions use the server's time zone.</Text>

        <Group><Button type="submit" loading={save.isPending}>Save</Button></Group>
      </Stack>
    </form>
  );
}
