import { ActionIcon, Badge, Button, Card, Group, Image, Select, Stack, Table, Text, Title } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../api/client';
import type { Format, Offer, SourceRunResult } from '../api/types';
import { FORMATS } from '@server/domain/types.js';
import { formatLabel, formatMoney } from '../lib/format';
import { useApiMutation } from '../lib/mutate';
import { useSettings } from '../lib/useSettings';
import { posterThumb } from '../lib/poster';
import { StateBadge } from './StateBadge';
import { CoverageEditor } from './title/CoverageEditor';
import { OffersTable } from './title/OffersTable';
import { PurchaseModal } from './title/PurchaseModal';
import { SeasonsPanel } from './title/SeasonsPanel';

export function TitleDetail() {
  const id = Number(useParams().id);
  const key = ['title', id];
  const all = [key, ['titles'], ['summary']];
  const detail = useQuery({ queryKey: key, queryFn: () => api.titles.get(id) });
  const settings = useSettings();
  const profiles = useQuery({ queryKey: ['profiles'], queryFn: api.profiles.list });
  const sources = useQuery({ queryKey: ['price-sources'], queryFn: api.sources.list });

  const [boughtOffer, setBoughtOffer] = useState<Offer | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [coverageOffer, setCoverageOffer] = useState<Offer | null>(null);

  const setProfile = useApiMutation((p: number | null) => api.titles.setProfile(id, p), all);
  const refresh = useApiMutation(() => api.titles.refreshPrices(id), all, (r: SourceRunResult[]) =>
    notifications.show({ message: `Refreshed ${r.length} source(s)` }));
  const create = useApiMutation(api.purchases.create, all, () => {
    setBoughtOffer(null);
    setManualOpen(false);
  });
  const patch = useApiMutation(
    (v: { offerId: number; coverage: Offer['coverage'] }) =>
      api.offers.patch(v.offerId, { coverage: v.coverage ?? undefined, userConfirmed: true }),
    all,
    () => setCoverageOffer(null),
  );
  // Movie offers: confirm as-is; a null coverage becomes the whole movie.
  const confirm = useApiMutation(
    (o: Offer) => api.offers.patch(o.id, { userConfirmed: true, ...(o.coverage === null ? { coverage: { kind: 'movie' as const } } : {}) }),
    all,
  );
  const remove = useApiMutation(api.purchases.remove, all);
  const extend = useApiMutation((season: number) => api.titles.extendSeason(id, season), all);

  if (detail.isError) return <Text c="red">{(detail.error as Error).message}</Text>;
  if (!detail.data || !settings.data) return <Text c="dimmed">Loading…</Text>;
  const { title, episodes, purchases, offers, status, profile } = detail.data;
  const kind = title.kind as 'movie' | 'series';
  const mode = settings.data.displayMode;
  const marketCurrency = settings.data.market.currency;
  const activeEpisodes = episodes.filter((e) => !e.removed);
  const suggested = offers.filter((o) => status.suggestedOfferIds.includes(o.id));
  const sharedModal = { titleId: id, kind, currency: marketCurrency, episodes: activeEpisodes, saving: create.isPending };

  return (
    <Stack>
      <Group justify="space-between">
        <Group>
          {title.posterUrl && <Image src={posterThumb(title.posterUrl)} alt="" w={60} h={90} radius="sm" fit="cover" referrerPolicy="no-referrer" />}
          <Title order={2}>{title.title}{title.year ? ` (${title.year})` : ''}</Title>
          <StateBadge state={status.state} mode={mode} nothingAired={kind === 'series' && status.totalCount === 0} ownedFormats={FORMATS.filter((f) => purchases.some((p) => p.format === f && (kind === 'movie' || p.episodeIds.length > 0)))} />
          {kind === 'series' && <Badge variant="outline">{status.doneCount}/{status.totalCount}</Badge>}
          {title.removedFromArr && <Badge color="gray" variant="outline">removed</Badge>}
        </Group>
        <Group>
          <Select
            aria-label="Profile"
            data={(profiles.data ?? []).map((p) => ({ value: String(p.id), label: p.name }))}
            value={profile ? String(profile.id) : null}
            onChange={(v) => setProfile.mutate(v === null ? null : Number(v))}
            allowDeselect={false}
          />
          <Button loading={refresh.isPending} onClick={() => refresh.mutate(undefined)}>Refresh prices</Button>
        </Group>
      </Group>

      <Card withBorder>
        <Text fw={600}>Cheapest path to legit</Text>
        {status.state === 'at_target' ? (
          <Text c="dimmed">Nothing left to buy.</Text>
        ) : status.costToGoMinor === null ? (
          <Text c="dimmed">No price available</Text>
        ) : (
          <>
            {suggested.map((o) => (
              <Text key={o.id} size="sm">{o.listingTitle} — {formatLabel(o.format as Format)} — {formatMoney(o.priceMinor, o.currency)}</Text>
            ))}
            <Text fw={700}>Total: {formatMoney(status.costToGoMinor, marketCurrency)}</Text>
          </>
        )}
      </Card>

      <Title order={3}>Offers</Title>
      <OffersTable
        key={id}
        offers={offers}
        sources={sources.data ?? []}
        defaults={settings.data.offerFilters}
        kind={kind}
        onBought={setBoughtOffer}
        onEditCoverage={setCoverageOffer}
        onConfirm={confirm.mutate}
      />

      {kind === 'series' && (
        <>
          <Title order={3}>Episodes</Title>
          <SeasonsPanel
            episodes={episodes}
            purchases={purchases}
            partialSeasons={status.partialSeasons}
            busy={create.isPending || extend.isPending}
            onMarkSeason={(season, format) =>
              create.mutate({ titleId: id, format, coverage: { kind: 'seasons', seasons: [season] } })}
            onExtend={(season) => extend.mutate(season)}
          />
        </>
      )}

      <Group justify="space-between">
        <Title order={3}>Purchases</Title>
        <Button variant="default" onClick={() => setManualOpen(true)}>Add ownership</Button>
      </Group>
      <Table>
        <Table.Tbody>
          {purchases.map((p) => (
            <Table.Tr key={p.id}>
              <Table.Td>{formatLabel(p.format as Format)}</Table.Td>
              <Table.Td>{p.store ?? '—'}</Table.Td>
              <Table.Td>{p.pricePaidMinor === null ? '—' : formatMoney(p.pricePaidMinor, p.currency ?? marketCurrency)}</Table.Td>
              <Table.Td>{kind === 'series' ? `${p.episodeIds.length} episode(s)` : ''}</Table.Td>
              <Table.Td ta="right">
                <ActionIcon variant="subtle" color="red" aria-label="Delete purchase" loading={remove.isPending} onClick={() => remove.mutate(p.id)}>×</ActionIcon>
              </Table.Td>
            </Table.Tr>
          ))}
          {purchases.length === 0 && <Table.Tr><Table.Td><Text c="dimmed">No purchases</Text></Table.Td></Table.Tr>}
        </Table.Tbody>
      </Table>

      <PurchaseModal opened={boughtOffer !== null} onClose={() => setBoughtOffer(null)} offer={boughtOffer} onSubmit={create.mutate} {...sharedModal} />
      <PurchaseModal opened={manualOpen} onClose={() => setManualOpen(false)} offer={null} onSubmit={create.mutate} {...sharedModal} />
      <CoverageEditor
        offer={coverageOffer}
        episodes={activeEpisodes}
        saving={patch.isPending}
        onClose={() => setCoverageOffer(null)}
        onSave={(coverage) => coverageOffer && patch.mutate({ offerId: coverageOffer.id, coverage })}
      />
    </Stack>
  );
}
