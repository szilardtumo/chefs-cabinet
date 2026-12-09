import { api } from '@convex/_generated/api';
import type { Id } from '@convex/_generated/dataModel';
import type { TodoList } from '@convex/todoLists';
import { useConvexMutation } from '@convex-dev/react-query';
import { useMutation } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { NameDialog } from '@/components/name-dialog';
import { ScopeToggle, useHousehold } from '@/components/scope';

type ListNameDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The list to rename; without it, the dialog creates a list */
  list?: TodoList;
  onCreated?: (id: Id<'todoLists'>) => void;
};

export function ListNameDialog({ open, onOpenChange, list, onCreated }: ListNameDialogProps) {
  const { mutateAsync: createList } = useMutation({ mutationFn: useConvexMutation(api.todoLists.create) });
  const { mutateAsync: renameList } = useMutation({ mutationFn: useConvexMutation(api.todoLists.rename) });
  const { defaultScopes } = useHousehold();
  const [scope, setScope] = useState(defaultScopes.todoList);

  useEffect(() => {
    if (open) setScope(defaultScopes.todoList);
  }, [open, defaultScopes.todoList]);

  return (
    <NameDialog
      open={open}
      onOpenChange={onOpenChange}
      title={list ? 'Rename list' : 'New list'}
      name={list?.name ?? ''}
      placeholder="e.g. Movies to watch"
      submitLabel={list ? 'Save' : 'Create'}
      onSubmit={async (name) => {
        if (list) await renameList({ id: list._id, name });
        else onCreated?.(await createList({ name, scope }));
      }}
    >
      {!list && <ScopeToggle value={scope} onChange={setScope} />}
    </NameDialog>
  );
}
