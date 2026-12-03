import { Badge, Group } from '@mantine/core';
import type { TitleState } from '@server/domain/types.js';

const SIMPLE: Record<TitleState, { label: string; color: string }> = {
  at_target: { label: 'Owned', color: 'green' },
  below_target: { label: 'Owned', color: 'green' },
  partial: { label: 'Partial', color: 'yellow' },
  not_owned: { label: 'Not owned', color: 'gray' },
};
const FORMAT: Record<TitleState, { label: string; color: string }> = {
  at_target: { label: 'At target', color: 'green' },
  below_target: { label: 'Below target', color: 'orange' },
  partial: { label: 'Partial', color: 'yellow' },
  not_owned: { label: 'Not owned', color: 'gray' },
};

/** Simple mode: Owned / Not owned / Partial. Format mode: target status plus an Upgrade badge for below_target. */
export function StateBadge({ state, mode }: { state: TitleState; mode: 'simple' | 'format' }) {
  const s = (mode === 'simple' ? SIMPLE : FORMAT)[state];
  return (
    <Group gap={4} wrap="nowrap">
      <Badge color={s.color} variant="light">{s.label}</Badge>
      {mode === 'format' && state === 'below_target' && <Badge color="blue">Upgrade</Badge>}
    </Group>
  );
}
