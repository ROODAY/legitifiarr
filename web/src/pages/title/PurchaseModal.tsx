import { Button, Modal, NumberInput, Select, Stack, TextInput } from '@mantine/core';
import { useState } from 'react';
import type { Coverage, Episode, Format, Offer, PurchaseInput } from '../../api/types';
import { FORMAT_LABELS, minorUnitDigits } from '../../lib/format';
import { CoverageFields, DEFAULT_COVERAGE, isCoverageValid, toSeriesCoverage } from './CoverageEditor';

const FORMAT_OPTIONS = Object.entries(FORMAT_LABELS).map(([value, label]) => ({ value, label }));

/** "Bought" (prefilled from an offer) and manual "Add ownership" (offer = null) dialog. */
export function PurchaseModal({ opened, onClose, offer, titleId, kind, currency, episodes, onSubmit, saving }: {
  opened: boolean; onClose: () => void; offer: Offer | null; titleId: number; kind: 'movie' | 'series';
  currency: string; episodes: Episode[]; onSubmit: (body: PurchaseInput) => void; saving: boolean;
}) {
  return (
    <Modal opened={opened} onClose={onClose} title={offer ? 'Mark as bought' : 'Add ownership'}>
      {opened && (
        <PurchaseForm key={offer?.id ?? 'manual'} {...{ offer, titleId, kind, currency, episodes, onSubmit, saving }} />
      )}
    </Modal>
  );
}

function PurchaseForm({ offer, titleId, kind, currency, episodes, onSubmit, saving }: {
  offer: Offer | null; titleId: number; kind: 'movie' | 'series'; currency: string; episodes: Episode[];
  onSubmit: (body: PurchaseInput) => void; saving: boolean;
}) {
  const digits = minorUnitDigits(offer?.currency ?? currency);
  const [format, setFormat] = useState<string | null>(offer?.format ?? null);
  const [price, setPrice] = useState<number | string>(offer ? offer.priceMinor / 10 ** digits : '');
  const [store, setStore] = useState(offer?.store ?? '');
  const [coverage, setCoverage] = useState(toSeriesCoverage(offer?.coverage ?? DEFAULT_COVERAGE));

  const submit = () => {
    if (!format) return;
    const body: PurchaseInput = { titleId, format: format as Format };
    if (store) body.store = store;
    if (price !== '') body.pricePaidMinor = Math.round(Number(price) * 10 ** digits);
    if (kind === 'series') body.coverage = coverage as Coverage;
    if (offer) body.offerId = offer.id;
    onSubmit(body);
  };

  return (
    <Stack>
      <Select label="Format" data={FORMAT_OPTIONS} value={format} onChange={setFormat} placeholder="Choose a format" />
      <NumberInput
        label={`Price paid (${offer?.currency ?? currency})`}
        value={price}
        onChange={setPrice}
        min={0}
        decimalScale={digits}
        fixedDecimalScale
      />
      <TextInput label="Store" value={store} onChange={(e) => setStore(e.currentTarget.value)} />
      {kind === 'series' && <CoverageFields value={coverage} onChange={setCoverage} episodes={episodes} />}
      <Button disabled={!format || (kind === 'series' && !isCoverageValid(coverage))} loading={saving} onClick={submit}>Save</Button>
    </Stack>
  );
}
