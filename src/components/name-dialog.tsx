import { useForm } from '@tanstack/react-form';
import { type ReactNode, useEffect } from 'react';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { FieldInput } from '@/components/ui/form-fields';
import { toastError } from '@/lib/toast';

type NameDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  name: string;
  placeholder?: string;
  submitLabel?: string;
  /** Closes the dialog once it resolves */
  onSubmit: (name: string) => Promise<unknown>;
  children?: ReactNode;
};

/** Asks for a name, for creating or renaming something; `children` go below the name field. */
export function NameDialog({
  open,
  onOpenChange,
  title,
  name,
  placeholder,
  submitLabel = 'Save',
  onSubmit,
  children,
}: NameDialogProps) {
  const form = useForm({
    defaultValues: { name },
    validators: { onSubmit: z.object({ name: z.string().trim().min(1, 'Name is required') }) },
    onSubmit: async ({ value }) => {
      try {
        await onSubmit(value.name);
        onOpenChange(false);
      } catch (error) {
        toastError(error);
      }
    },
  });

  useEffect(() => {
    if (open) form.reset({ name });
  }, [open, name, form]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            form.handleSubmit();
          }}
          className="space-y-4"
        >
          <form.Field name="name">
            {(field) => <FieldInput field={field} label="Name" placeholder={placeholder} autoFocus />}
          </form.Field>
          {children}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit">{submitLabel}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
