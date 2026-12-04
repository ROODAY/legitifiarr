import type { Icon } from '@tabler/icons-react';
import { forwardRef, type ReactNode } from 'react';
import type { TitleState } from '@server/domain/types.js';

/** A page: optional toolbar on top, padded content, optional footer, and a bar stuck to the bottom (select mode). */
export function Page({ toolbar, children, footer, bottomBar }: { toolbar?: ReactNode; children: ReactNode; footer?: ReactNode; bottomBar?: ReactNode }) {
  return (
    <div className="legit-page">
      {toolbar}
      <div className="legit-content">{children}</div>
      {footer}
      {bottomBar}
    </div>
  );
}

export function PageToolbar({ left, right }: { left?: ReactNode; right?: ReactNode }) {
  return (
    <div className="legit-toolbar" role="toolbar">
      <div className="legit-toolbar-section">{left}</div>
      <div className="legit-toolbar-section">{right}</div>
    </div>
  );
}

export function ToolbarSeparator() {
  return <div className="legit-toolbar-separator" />;
}

/** *arr toolbar button: an icon over a small label. Forwards its ref so it can open a Menu. */
export const ToolbarButton = forwardRef<HTMLButtonElement, {
  icon: Icon; label: string; onClick?: () => void; disabled?: boolean; active?: boolean; spinning?: boolean;
  type?: 'button' | 'submit'; className?: string;
}>(function ToolbarButton({ icon: IconComponent, label, onClick, disabled, active, spinning, type = 'button', className, ...rest }, ref) {
  return (
    <button
      ref={ref}
      type={type}
      {...rest}
      className={className ? `legit-toolbar-button ${className}` : "legit-toolbar-button"}
      onClick={onClick}
      disabled={disabled}
      data-active={active || undefined}
      aria-pressed={active}
    >
      <IconComponent size={21} stroke={1.6} className={spinning ? 'legit-spin' : undefined} />
      <span className="legit-toolbar-button-label">{label}</span>
    </button>
  );
});

export function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="legit-section-title">{children}</h2>;
}

/** Settings row: bold label on the left, input and help text on the right. */
export function FormGroup({ label, help, children, htmlFor }: { label: string; help?: ReactNode; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="legit-form-group">
      <label className="legit-form-label" htmlFor={htmlFor}>{label}</label>
      <div className="legit-form-input">
        {children}
        {help && <div className="legit-form-help">{help}</div>}
      </div>
    </div>
  );
}

/** Colors per ownership state, as the *arrs color downloaded / partial / missing. */
export const STATE_COLORS: Record<TitleState, string> = {
  at_target: 'var(--legit-success)',
  below_target: 'var(--legit-accent)',
  partial: 'var(--legit-warning)',
  not_owned: 'var(--legit-danger)',
};

export const STATE_LABELS: Record<TitleState, string> = {
  at_target: 'Owned at target',
  below_target: 'Owned, below target',
  partial: 'Partly owned',
  not_owned: 'Not owned',
};

/** Thin bar (posters) or labelled bar (tables). */
export function ProgressBar({ percent, color, label, size = 'sm' }: { percent: number; color: string; label?: string; size?: 'sm' | 'md' }) {
  return (
    <div className="legit-progress" data-size={size} role="progressbar" aria-valuenow={Math.round(percent)} aria-valuemin={0} aria-valuemax={100}>
      <div className="legit-progress-fill" style={{ width: `${Math.max(0, Math.min(100, percent))}%`, background: color }} />
      {label && size === 'md' && <div className="legit-progress-label">{label}</div>}
    </div>
  );
}

/**
 * Share of the title that is legit. Movies: full bar in the state color (as the *arrs show a
 * downloaded or missing movie). Series: episodes owned out of aired.
 */
export function progressOf(t: { kind: string; state: TitleState; doneCount: number; totalCount: number }): number {
  if (t.kind === 'series') return t.totalCount === 0 ? 0 : (t.doneCount / t.totalCount) * 100;
  return 100;
}
