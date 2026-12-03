import { Modal, Button, MultiSelect, Radio, Select, Stack } from '@mantine/core';
import { useState } from 'react';
import type { Coverage, Episode, Offer } from '../../api/types';

type SeriesCoverage = Exclude<Coverage, { kind: 'movie' }>;

export const DEFAULT_COVERAGE: SeriesCoverage = { kind: 'complete_series' };

export function toSeriesCoverage(c: Coverage | null): SeriesCoverage {
  return c && c.kind !== 'movie' ? c : DEFAULT_COVERAGE;
}

/** Controlled editor: complete series / seasons (multi-select) / single episode. */
export function CoverageFields({ value, onChange, episodes }: { value: SeriesCoverage; onChange: (c: SeriesCoverage) => void; episodes: Episode[] }) {
  const seasons = [...new Set(episodes.map((e) => e.season))].sort((a, b) => a - b);
  const seasonOptions = seasons.map((s) => ({ value: String(s), label: `Season ${s}` }));
  const epSeason = value.kind === 'episode' ? value.season : (seasons[0] ?? 1);
  const epOptions = episodes.filter((e) => e.season === epSeason).map((e) => ({ value: String(e.episode), label: `Episode ${e.episode}` }));
  const setKind = (k: string) => {
    if (k === 'complete_series') onChange({ kind: 'complete_series' });
    else if (k === 'seasons') onChange({ kind: 'seasons', seasons: [] });
    else onChange({ kind: 'episode', season: epSeason, episode: episodes.find((e) => e.season === epSeason)?.episode ?? 1 });
  };
  return (
    <Stack gap="xs">
      <Radio.Group label="Coverage" value={value.kind} onChange={setKind}>
        <Stack gap={4} mt={4}>
          <Radio value="complete_series" label="Complete series" />
          <Radio value="seasons" label="Seasons" />
          <Radio value="episode" label="Single episode" />
        </Stack>
      </Radio.Group>
      {value.kind === 'seasons' && (
        <MultiSelect
          label="Seasons"
          data={seasonOptions}
          value={value.seasons.map(String)}
          onChange={(v) => onChange({ kind: 'seasons', seasons: v.map(Number).sort((a, b) => a - b) })}
        />
      )}
      {value.kind === 'episode' && (
        <>
          <Select
            label="Season"
            data={seasonOptions}
            value={String(value.season)}
            allowDeselect={false}
            onChange={(v) => {
              const s = Number(v);
              onChange({ kind: 'episode', season: s, episode: episodes.find((e) => e.season === s)?.episode ?? 1 });
            }}
          />
          <Select
            label="Episode"
            data={epOptions}
            value={String(value.episode)}
            allowDeselect={false}
            onChange={(v) => onChange({ kind: 'episode', season: value.season, episode: Number(v) })}
          />
        </>
      )}
    </Stack>
  );
}

export function isCoverageValid(c: SeriesCoverage): boolean {
  return c.kind !== 'seasons' || c.seasons.length > 0;
}

/** Modal that PATCHes a low-confidence offer's coverage with userConfirmed: true. */
export function CoverageEditor({ offer, episodes, onClose, onSave, saving }: {
  offer: Offer | null; episodes: Episode[]; onClose: () => void; onSave: (coverage: Coverage) => void; saving: boolean;
}) {
  return (
    <Modal opened={offer !== null} onClose={onClose} title="Edit coverage">
      {offer && <CoverageForm key={offer.id} offer={offer} episodes={episodes} onSave={onSave} saving={saving} />}
    </Modal>
  );
}

function CoverageForm({ offer, episodes, onSave, saving }: { offer: Offer; episodes: Episode[]; onSave: (c: Coverage) => void; saving: boolean }) {
  const [value, setValue] = useState<SeriesCoverage>(toSeriesCoverage(offer.coverage));
  return (
    <Stack>
      <CoverageFields value={value} onChange={setValue} episodes={episodes} />
      <Button disabled={!isCoverageValid(value)} loading={saving} onClick={() => onSave(value)}>Save and confirm</Button>
    </Stack>
  );
}
