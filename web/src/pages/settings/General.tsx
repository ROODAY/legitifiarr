import { Alert, Button, CopyButton, Group, MultiSelect, NumberInput, PasswordInput, Select, Switch, TextInput, useMantineColorScheme, type MantineColorScheme } from '@mantine/core';
import { IconDeviceFloppy } from '@tabler/icons-react';
import { useForm } from '@mantine/form';
import { notifications } from '@mantine/notifications';
import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { api } from '../../api/client';
import type { Settings } from '../../api/types';
import { FORMAT_LABELS } from '../../lib/format';
import { COUNTRY_CURRENCY } from '../../lib/market';
import { useApiMutation } from '../../lib/mutate';
import { FormGroup, Page, PageToolbar, SectionTitle, ToolbarButton } from '../../components/layout';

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
  const { colorScheme, setColorScheme } = useMantineColorScheme();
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
      <Page
        toolbar={
          <PageToolbar
            left={<ToolbarButton type="submit" icon={IconDeviceFloppy} label={form.isDirty() ? 'Save Changes' : 'No Changes'} disabled={!form.isDirty() || save.isPending} spinning={false} />}
          />
        }
      >
        {settings.error && <Alert color="red" mb="md">{settings.error.message}</Alert>}

        <SectionTitle>Market</SectionTitle>
        <FormGroup label="Country" help="ISO 3166-1 code, e.g. US. Sets the currency, and which stores and eBay site are searched.">
          <TextInput aria-label="Country" maxLength={2} value={form.values.country} onChange={(e) => onCountry(e.currentTarget.value)} />
        </FormGroup>
        <FormGroup label="Currency" help="ISO 4217 code, e.g. USD">
          <TextInput aria-label="Currency" maxLength={3} {...form.getInputProps('currency')} onChange={(e) => form.setFieldValue('currency', e.currentTarget.value.toUpperCase())} />
        </FormGroup>
        <FormGroup label="Language" help="ISO 639-1 code, e.g. en. Used to read listing titles.">
          <TextInput aria-label="Language" maxLength={2} {...form.getInputProps('language')} onChange={(e) => form.setFieldValue('language', e.currentTarget.value.toLowerCase())} />
        </FormGroup>
        {incompatible.length > 0 && (
          <FormGroup label="">
            <Alert color="yellow" p="xs">Not available in {form.values.country}: {incompatible.map((s) => s.name).join(', ')}</Alert>
          </FormGroup>
        )}

        <SectionTitle>UI</SectionTitle>
        <FormGroup label="Theme" help="Saved in this browser">
          <Select
            aria-label="Theme"
            allowDeselect={false}
            data={[{ value: 'auto', label: 'Auto (match the system)' }, { value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }]}
            value={colorScheme}
            onChange={(v) => v && setColorScheme(v as MantineColorScheme)}
          />
        </FormGroup>
        <FormGroup label="Status display" help="Simple shows Owned / Partial / Not owned. Format-aware shows which formats you own, and Upgrade when below the profile.">
          <Select aria-label="Status display" allowDeselect={false} data={[{ value: 'simple', label: 'Simple' }, { value: 'format', label: 'Format-aware' }]} {...form.getInputProps('displayMode')} />
        </FormGroup>
        <FormGroup label="Include specials" help="Count season 0 episodes when working out what a series needs">
          <Switch aria-label="Include specials" mt={6} {...form.getInputProps('includeSpecials', { type: 'checkbox' })} />
        </FormGroup>

        <SectionTitle>Default offer filters</SectionTitle>
        <FormGroup label="Formats" help="Offers shown on a title page by default. Empty means all.">
          <MultiSelect aria-label="Formats" clearable placeholder="All formats" data={Object.entries(FORMAT_LABELS).map(([value, label]) => ({ value, label }))} {...form.getInputProps('formats')} />
        </FormGroup>
        <FormGroup label="Sources">
          <MultiSelect aria-label="Sources" clearable placeholder="All sources" data={(types.data ?? []).map((t) => ({ value: t.type, label: t.label }))} {...form.getInputProps('sourceTypes')} />
        </FormGroup>
        <FormGroup label="Condition">
          <MultiSelect aria-label="Condition" clearable placeholder="New and used" data={[{ value: 'new', label: 'New' }, { value: 'used', label: 'Used' }]} {...form.getInputProps('conditions')} />
        </FormGroup>

        <SectionTitle>Security</SectionTitle>
        <FormGroup label="Authentication" help="Require a username and password to open Legitifiarr. /ping stays open for health checks.">
          <Switch aria-label="Require authentication" mt={6} {...form.getInputProps('authEnabled', { type: 'checkbox' })} />
        </FormGroup>
        <FormGroup label="Username">
          <TextInput aria-label="Username" autoComplete="username" {...form.getInputProps('authUsername')} />
        </FormGroup>
        <FormGroup label="Password" help="Leave blank to keep the current password">
          <PasswordInput aria-label="Password" autoComplete="new-password" {...form.getInputProps('authPassword')} />
        </FormGroup>
        <FormGroup label="API key" help="Send as the X-Api-Key header">
          <Group gap="xs" wrap="nowrap">
            <TextInput aria-label="API key" readOnly value={settings.data?.apiKey ?? ''} style={{ flex: 1 }} />
            <CopyButton value={settings.data?.apiKey ?? ''}>
              {({ copied, copy }) => <Button variant="default" onClick={copy}>{copied ? 'Copied' : 'Copy'}</Button>}
            </CopyButton>
          </Group>
        </FormGroup>

        <SectionTitle>Schedules</SectionTitle>
        <FormGroup label="Library sync" help="Cron expression, in the server's time zone">
          <TextInput aria-label="Library sync cron" {...form.getInputProps('librarySyncCron')} />
        </FormGroup>
        <FormGroup label="Price refresh" help="Cron expression, in the server's time zone">
          <TextInput aria-label="Price refresh cron" {...form.getInputProps('priceRefreshCron')} />
        </FormGroup>
        <FormGroup label="Prices stale after" help="Days before a title's prices are fetched again">
          <NumberInput aria-label="Prices stale after (days)" min={1} allowDecimal={false} suffix=" days" {...form.getInputProps('priceStaleDays')} />
        </FormGroup>
        <FormGroup label="Refresh batch size" help="Titles priced per scheduled run">
          <NumberInput aria-label="Refresh batch size" min={1} allowDecimal={false} {...form.getInputProps('priceRefreshBatch')} />
        </FormGroup>
      </Page>
    </form>
  );
}
