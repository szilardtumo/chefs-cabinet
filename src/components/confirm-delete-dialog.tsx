import type { ReactNode } from 'react';
import { ConfirmDialog } from '@/components/confirm-dialog';

type ConfirmDeleteDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  /** What is being deleted, e.g. "recipe". */
  itemType: string;
  itemName?: string;
  /** Replaces the default "Are you sure..." text */
  description?: ReactNode;
};

export function ConfirmDeleteDialog({ itemType, itemName, description, ...props }: ConfirmDeleteDialogProps) {
  return (
    <ConfirmDialog
      {...props}
      title={`Delete ${itemType}`}
      description={
        description ??
        `Are you sure you want to delete ${itemName ? `"${itemName}"` : `this ${itemType}`}? This action cannot be undone.`
      }
      confirmLabel="Delete"
    />
  );
}
