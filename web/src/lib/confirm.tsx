import { Text } from '@mantine/core';
import { modals } from '@mantine/modals';

/** In-app confirmation for destructive actions (replaces window.confirm). */
export function confirmDelete(name: string, onConfirm: () => void): void {
  modals.openConfirmModal({
    title: `Delete ${name}?`,
    children: <Text size="sm">This can't be undone.</Text>,
    labels: { confirm: 'Delete', cancel: 'Cancel' },
    confirmProps: { color: 'red' },
    onConfirm,
  });
}
