import { Badge, Group } from '@mantine/core';
import type { Format, TitleState } from '@server/domain/types.js';
import { formatLabel } from '../lib/format';

const SIMPLE: Record<TitleState, { label: string; color: string }> = {
  at_target: { label: 'Owned', color: 'green' },
  below_target: { label: 'Owned', color: 'green' },
  partial: { label: 'Partial', color: 'yellow' },
  not_owned: { label: 'Not owned', color: 'gray' },
};

/** Simple mode: Owned / Not owned / Partial. Format mode: owned format badges plus Upgrade for below_target. */
export function StateBadge({ state, mode, ownedFormats = [], nothingAired = false }: {
  state: TitleState; mode: 'simple' | 'format'; ownedFormats?: Format[];
  /** Series with no aired (countable) episodes yet: not really "Owned". */
  nothingAired?: boolean;
}) {
  if (nothingAired) return <Badge color="gray" variant="light">Nothing aired yet</Badge>;
  if (mode === 'simple') {
    const s = SIMPLE[state];
    return <Badge color={s.color} variant="light">{s.label}</Badge>;
  }
  if (ownedFormats.length === 0) return <Badge color="gray" variant="light">Not owned</Badge>;
  return (
    <Group gap={4} wrap="wrap">
      {ownedFormats.map((f) => <Badge key={f} color={state === 'at_target' ? 'green' : 'yellow'} variant="light">{formatLabel(f)}</Badge>)}
      {state === 'below_target' && <Badge color="blue">Upgrade</Badge>}
    </Group>
  );
}
