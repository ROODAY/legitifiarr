import { Badge, Button, Group } from '@mantine/core';
import { IconPlus } from '@tabler/icons-react';
import type { ReactNode } from 'react';

export interface CardLabel { text: string; color: string; title?: string }

/** A settings card (connector, price source, profile): name and labels; click to edit. */
export function SettingsCard({ name, labels, children, onClick }: { name: string; labels: CardLabel[]; children?: ReactNode; onClick: () => void }) {
  return (
    <button type="button" className="legit-card" onClick={onClick} aria-label={`Edit ${name}`}>
      <div className="legit-card-name" title={name}>{name}</div>
      <Group gap={6}>
        {labels.map((l) => (
          <Badge key={l.text} color={l.color} variant="filled" size="md" title={l.title} style={{ maxWidth: '100%' }}>{l.text}</Badge>
        ))}
      </Group>
      {children}
    </button>
  );
}

export function AddCard({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="legit-card legit-card-add" onClick={onClick} aria-label={label} title={label}>
      <IconPlus size={40} stroke={1.4} />
    </button>
  );
}

/** *arr modal footer: Delete on the left; Test, Cancel and Save on the right. */
export function ModalFooter({ onDelete, onTest, testing, onCancel, saving, saveLabel = 'Save' }: {
  onDelete?: () => void; onTest?: () => void; testing?: boolean; onCancel: () => void; saving?: boolean; saveLabel?: string;
}) {
  return (
    <Group justify="space-between" mt="lg" pt="md" style={{ borderTop: '1px solid var(--legit-border)' }}>
      <div>{onDelete && <Button color="red" onClick={onDelete}>Delete</Button>}</div>
      <Group gap="sm">
        {onTest && <Button variant="default" loading={testing} onClick={onTest}>Test</Button>}
        <Button variant="default" onClick={onCancel}>Cancel</Button>
        <Button type="submit" loading={saving}>{saveLabel}</Button>
      </Group>
    </Group>
  );
}
