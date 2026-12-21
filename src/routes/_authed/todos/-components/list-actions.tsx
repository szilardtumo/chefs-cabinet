import { api } from '@convex/_generated/api';
import type { TodoList } from '@convex/todoLists';
import { convexQuery, useConvexMutation } from '@convex-dev/react-query';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Pencil, Pin, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDeleteDialog } from '@/components/confirm-delete-dialog';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { ScopeToggle, scopeOf, useHousehold } from '@/components/scope';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { ListNameDialog } from './list-name-dialog';

/** Scope, pin, edit and delete actions for an extra list, aligned on the right of the page header. */
export function ListActions({ list, onDeleted }: { list: TodoList; onDeleted: () => void }) {
  const { myUserId } = useHousehold();
  const { data: pinnedLists = [] } = useQuery(convexQuery(api.todoLists.getPinned, {}));
  const isPinned = pinnedLists.some((pinned) => pinned._id === list._id);
  const { mutate: setListPinned } = useMutation({
    mutationFn: useConvexMutation(api.todoLists.setPinned).withOptimisticUpdate((localStore, { id, pinned }) => {
      const current = localStore.getQuery(api.todoLists.getPinned, {});
      if (!current) return;
      const next = pinned
        ? current.some((item) => item._id === id)
          ? current
          : [...current, list]
        : current.filter((item) => item._id !== id);
      localStore.setQuery(api.todoLists.getPinned, {}, next);
    }),
  });
  const { mutate: setListScope } = useMutation({ mutationFn: useConvexMutation(api.todoLists.setListScope) });
  const { mutate: removeList } = useMutation({
    mutationFn: useConvexMutation(api.todoLists.remove),
    onSuccess: () => {
      onDeleted();
      toast.success(`Deleted ${list.name}`);
    },
  });
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [makePrivateOpen, setMakePrivateOpen] = useState(false);

  const pinLabel = isPinned ? 'Unpin from sidebar' : 'Pin to sidebar';

  return (
    <>
      <div className="flex items-center gap-2">
        <ScopeToggle
          iconOnly
          value={scopeOf(list)}
          onChange={(scope) => (scope === 'private' ? setMakePrivateOpen(true) : setListScope({ id: list._id, scope }))}
          disabledReason={
            list.householdId && list.userId !== myUserId ? 'Only who added it can make it private' : undefined
          }
        />
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="outline"
              size="icon"
              onClick={() => setListPinned({ id: list._id, pinned: !isPinned })}
              aria-label={pinLabel}
              aria-pressed={isPinned}
              className={cn(isPinned && 'bg-accent text-brand-strong')}
            >
              <Pin />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{pinLabel}</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="outline" size="icon" onClick={() => setEditOpen(true)} aria-label="Edit list">
              <Pencil />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Edit list</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="outline" size="icon" onClick={() => setDeleteOpen(true)} aria-label="Delete list">
              <Trash2 />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Delete list</TooltipContent>
        </Tooltip>
      </div>
      <ListNameDialog open={editOpen} onOpenChange={setEditOpen} list={list} />
      <ConfirmDialog
        open={makePrivateOpen}
        onOpenChange={setMakePrivateOpen}
        title={`Make "${list.name}" private?`}
        description="The other members of your household won't see this list or its to-dos anymore."
        confirmLabel="Make private"
        onConfirm={() => setListScope({ id: list._id, scope: 'private' })}
      />
      <ConfirmDeleteDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        onConfirm={() => removeList({ id: list._id })}
        itemType="list"
        description={`Delete "${list.name}" and all its to-dos? This can't be undone.`}
      />
    </>
  );
}
