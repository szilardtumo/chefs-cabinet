import { api } from '@convex/_generated/api';
import type { Id } from '@convex/_generated/dataModel';
import type { Scope } from '@convex/scopes';
import type { TodoList } from '@convex/todoLists';
import { useConvexMutation } from '@convex-dev/react-query';
import { useForm } from '@tanstack/react-form';
import { useMutation } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { z } from 'zod';
import { ScopeToggle, useHousehold } from '@/components/scope';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field, FieldLabel } from '@/components/ui/field';
import { FieldEmojiPicker, FieldInput } from '@/components/ui/form-fields';
import { Switch } from '@/components/ui/switch';

type ListNameDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The list to edit; without it, the dialog creates a list */
  list?: TodoList;
  onCreated?: (id: Id<'todoLists'>) => void;
};

export function ListNameDialog({ open, onOpenChange, list, onCreated }: ListNameDialogProps) {
  const [prevOpen, setPrevOpen] = useState(open);
  const [session, setSession] = useState(0);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) setSession((prev) => prev + 1);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{list ? 'Edit list' : 'New list'}</DialogTitle>
          <DialogDescription className="sr-only">
            {list
              ? 'Update the list icon and name.'
              : 'Choose an icon, name, and sidebar pin setting for the new list.'}
          </DialogDescription>
        </DialogHeader>
        <ListNameForm
          key={`${list?._id ?? 'new'}-${session}`}
          list={list}
          onCreated={onCreated}
          onClose={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

function ListNameForm({
  list,
  onCreated,
  onClose,
}: {
  list?: TodoList;
  onCreated?: (id: Id<'todoLists'>) => void;
  onClose: () => void;
}) {
  const { mutate: createList, isPending: isCreating } = useMutation({
    mutationFn: useConvexMutation(api.todoLists.create),
  });
  const { mutate: updateList, isPending: isUpdating } = useMutation({
    mutationFn: useConvexMutation(api.todoLists.update),
  });
  const { defaultScopes } = useHousehold();
  const [scope, setScope] = useState<Scope>(defaultScopes.todoList);
  const [pinned, setPinned] = useState(false);
  const pinId = useId();
  const isSaving = isCreating || isUpdating;

  const form = useForm({
    defaultValues: {
      name: list?.name ?? '',
      emoji: list?.emoji ?? '',
    },
    validators: {
      onSubmit: z.object({
        name: z.string().trim().min(1, 'Name is required'),
        emoji: z.string(),
      }),
    },
    onSubmit: ({ value }) => {
      const emoji = value.emoji.trim() || undefined;
      if (list) {
        updateList({ id: list._id, name: value.name, emoji }, { onSuccess: onClose });
      } else {
        createList(
          { name: value.name, emoji, scope, pinned },
          {
            onSuccess: (id) => {
              onCreated?.(id);
              onClose();
            },
          },
        );
      }
    },
  });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        form.handleSubmit();
      }}
      className="space-y-4"
    >
      <div className="grid grid-cols-[auto_1fr] items-start gap-3">
        <form.Field name="emoji">{(field) => <FieldEmojiPicker field={field} label="Icon" />}</form.Field>
        <form.Field name="name">
          {(field) => <FieldInput field={field} label="Name" placeholder="e.g. Wishlist" autoFocus />}
        </form.Field>
      </div>
      {!list && (
        <>
          <ScopeToggle value={scope} onChange={setScope} />
          <Field orientation="horizontal">
            <FieldLabel htmlFor={pinId} className="font-normal">
              Pin to sidebar
            </FieldLabel>
            <Switch id={pinId} checked={pinned} onCheckedChange={setPinned} />
          </Field>
        </>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={isSaving}>
          Cancel
        </Button>
        <Button type="submit" disabled={isSaving}>
          {list ? 'Save' : 'Create'}
        </Button>
      </DialogFooter>
    </form>
  );
}
