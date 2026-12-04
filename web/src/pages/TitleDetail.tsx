import { ActionIcon, Badge, Center, Loader, Select, Table, Text } from '@mantine/core';
import { IconCurrencyDollar, IconExternalLink, IconPlus, IconTrash } from '@tabler/icons-react';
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
import { Page, PageToolbar, ProgressBar, SectionTitle, STATE_COLORS, STATE_LABELS, ToolbarButton } from '../components/layout';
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
  if (!detail.data || !settings.data) return <Center p="xl"><Loader /></Center>;
  const { title, episodes, purchases, offers, status, profile } = detail.data;
  const kind = title.kind as 'movie' | 'series';
  const mode = settings.data.displayMode;
  const marketCurrency = settings.data.market.currency;
  const activeEpisodes = episodes.filter((e) => !e.removed);
  const suggested = offers.filter((o) => status.suggestedOfferIds.includes(o.id));
  const sharedModal = { titleId: id, kind, currency: marketCurrency, episodes: activeEpisodes, saving: create.isPending };

  const poster = title.posterUrl ? posterThumb(title.posterUrl) : null;
  const percent = kind === 'series' ? (status.totalCount === 0 ? 0 : (status.doneCount / status.totalCount) * 100) : 100;

  return (
    <Page
      toolbar={
        <PageToolbar
          left={
            <>
              <ToolbarButton icon={IconCurrencyDollar} label="Refresh Prices" spinning={refresh.isPending} disabled={refresh.isPending} onClick={() => refresh.mutate(undefined)} />
              <ToolbarButton icon={IconPlus} label="Add Ownership" onClick={() => setManualOpen(true)} />
            </>
          }
        />
      }
    >
      <div className="legit-detail-header" style={{ margin: -20, marginBottom: 20 }}>
        {poster && <div className="legit-detail-backdrop" style={{ backgroundImage: `url("${poster}")` }} />}
        <div className="legit-detail-inner">
          <div className="legit-detail-poster">
            {poster ? <img src={poster} alt="" referrerPolicy="no-referrer" /> : <div className="legit-poster-placeholder">{title.title}</div>}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h1 className="legit-detail-title">
              {title.title} {title.year && <span className="legit-detail-year">({title.year})</span>}
            </h1>
            <div style={{ maxWidth: 420 }}>
              <ProgressBar
                size="md"
                percent={percent}
                color={STATE_COLORS[status.state]}
                label={kind === 'series' ? `${status.doneCount} / ${status.totalCount} episodes` : STATE_LABELS[status.state]}
              />
            </div>
            <div className="legit-detail-labels">
              <div className="legit-detail-label">
                <StateBadge state={status.state} mode={mode} nothingAired={kind === 'series' && status.totalCount === 0} ownedFormats={FORMATS.filter((f) => purchases.some((p) => p.format === f && (kind === 'movie' || p.episodeIds.length > 0)))} />
              </div>
              <div className="legit-detail-label">
                <span className="legit-detail-label-dim">Cost to go</span>
                {status.state === 'at_target' ? '—' : formatMoney(status.costToGoMinor, marketCurrency)}
              </div>
              <div className="legit-detail-label">
                <span className="legit-detail-label-dim">{kind === 'movie' ? 'Movie' : 'Series'}</span>
              </div>
              {title.removedFromArr && <div className="legit-detail-label">Removed from Sonarr/Radarr</div>}
              <div className="legit-detail-label">
                <span className="legit-detail-label-dim">Profile</span>
                <Select
                  aria-label="Profile"
                  size="xs"
                  variant="unstyled"
                  w={150}
                  styles={{ input: { color: '#fff', fontSize: 15 } }}
                  data={(profiles.data ?? []).map((p) => ({ value: String(p.id), label: p.name }))}
                  value={profile ? String(profile.id) : null}
                  onChange={(v) => setProfile.mutate(v === null ? null : Number(v))}
                  allowDeselect={false}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      <SectionTitle>Cheapest path to legit</SectionTitle>
      {status.state === 'at_target' ? (
        <Text c="dimmed">Nothing left to buy.</Text>
      ) : status.costToGoMinor === null ? (
        <Text c="dimmed">No price yet. Use Refresh Prices, or add a price source in Settings.</Text>
      ) : (
        <Table className="legit-table" maw={900}>
          <Table.Tbody>
            {suggested.map((o) => (
              <Table.Tr key={o.id}>
                <Table.Td>
                  <a href={o.url} target="_blank" rel="noreferrer noopener" className="legit-link">{o.listingTitle} <IconExternalLink size={12} /></a>
                  <Text size="xs" c="dimmed">{o.store}</Text>
                </Table.Td>
                <Table.Td><Badge variant="light">{formatLabel(o.format as Format)}</Badge></Table.Td>
                <Table.Td ta="right">{formatMoney(o.priceMinor, o.currency)}</Table.Td>
              </Table.Tr>
            ))}
            <Table.Tr>
              <Table.Td colSpan={2} fw={700}>Total</Table.Td>
              <Table.Td ta="right" fw={700}>{formatMoney(status.costToGoMinor, marketCurrency)}</Table.Td>
            </Table.Tr>
          </Table.Tbody>
        </Table>
      )}

      <SectionTitle>Offers</SectionTitle>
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
          <SectionTitle>Episodes</SectionTitle>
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

      <SectionTitle>Purchases</SectionTitle>
      <Table className="legit-table" maw={900}>
        {purchases.length > 0 && (
          <Table.Thead>
            <Table.Tr><Table.Th>Format</Table.Th><Table.Th>Store</Table.Th><Table.Th>Paid</Table.Th>{kind === 'series' && <Table.Th>Covers</Table.Th>}<Table.Th /></Table.Tr>
          </Table.Thead>
        )}
        <Table.Tbody>
          {purchases.map((p) => (
            <Table.Tr key={p.id}>
              <Table.Td>{formatLabel(p.format as Format)}</Table.Td>
              <Table.Td>{p.store ?? '—'}</Table.Td>
              <Table.Td>{p.pricePaidMinor === null ? '—' : formatMoney(p.pricePaidMinor, p.currency ?? marketCurrency)}</Table.Td>
              {kind === 'series' && <Table.Td>{p.episodeIds.length} episode(s)</Table.Td>}
              <Table.Td ta="right">
                <ActionIcon variant="subtle" color="red" aria-label="Delete purchase" loading={remove.isPending} onClick={() => remove.mutate(p.id)}><IconTrash size={16} /></ActionIcon>
              </Table.Td>
            </Table.Tr>
          ))}
          {purchases.length === 0 && <Table.Tr><Table.Td><Text c="dimmed">No purchases recorded. Use Add Ownership, or Bought on an offer.</Text></Table.Td></Table.Tr>}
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
    </Page>
  );
}
