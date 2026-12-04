import { Badge, Checkbox } from '@mantine/core';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { TitleListItem } from '../api/types';
import { ProgressBar, STATE_COLORS, STATE_LABELS, progressOf } from '../components/layout';
import { formatMoney } from '../lib/format';
import { posterThumb } from '../lib/poster';

function PosterImage({ url, title }: { url: string | null; title: string }) {
  const [failed, setFailed] = useState(false);
  // Shown when the *arr has no poster (or it fails to load).
  if (!url || failed) return <div className="legit-poster-placeholder">{title}</div>;
  return <img src={posterThumb(url)} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />;
}

/** *arr-style poster wall: poster, a thin progress bar in the state color, then title and details. */
export function PosterGrid({ rows, currency, selectMode, selected, onToggle }: {
  rows: TitleListItem[];
  currency: string;
  selectMode: boolean;
  selected: Set<number>;
  onToggle: (id: number) => void;
}) {
  return (
    <div className="legit-posters">
      {rows.map((t) => {
        const isSelected = selected.has(t.id);
        const progressLabel = t.kind === 'series'
          ? `${t.doneCount}/${t.totalCount} episodes`
          : STATE_LABELS[t.state];
        return (
          <div key={t.id} className="legit-poster" data-selected={(selectMode && isSelected) || undefined}>
            {selectMode ? (
              <button
                type="button"
                className="legit-poster-image"
                style={{ width: '100%', border: 'none', padding: 0, cursor: 'pointer' }}
                aria-label={`${isSelected ? 'Unselect' : 'Select'} ${t.title}`}
                aria-pressed={isSelected}
                onClick={() => onToggle(t.id)}
              >
                <PosterImage url={t.posterUrl} title={t.title} />
              </button>
            ) : (
              <Link to={`/titles/${t.id}`} className="legit-poster-image" aria-label={t.title}>
                <PosterImage url={t.posterUrl} title={t.title} />
              </Link>
            )}
            {selectMode && (
              <Checkbox
                aria-hidden
                tabIndex={-1}
                checked={isSelected}
                onChange={() => onToggle(t.id)}
                pos="absolute"
                top={8}
                left={8}
                size="md"
              />
            )}
            {t.removedFromArr && <Badge pos="absolute" top={8} right={8} color="gray" size="sm">Removed</Badge>}
            <div title={progressLabel}>
              <ProgressBar percent={progressOf(t)} color={STATE_COLORS[t.state]} />
            </div>
            <div className="legit-poster-info">
              <div className="legit-poster-title" title={t.title}>
                <Link to={`/titles/${t.id}`} className="legit-link">{t.title}</Link>
              </div>
              <div className="legit-poster-meta">
                {t.year ?? '—'}
                {t.kind === 'series' && ` · ${t.doneCount}/${t.totalCount}`}
                {t.state !== 'at_target' && ` · ${formatMoney(t.costToGoMinor, currency)}`}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
