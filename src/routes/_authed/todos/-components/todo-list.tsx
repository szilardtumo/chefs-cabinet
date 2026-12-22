import { api } from '@convex/_generated/api';
import type { Id } from '@convex/_generated/dataModel';
import type { Todo } from '@convex/todos';
import { useConvexMutation } from '@convex-dev/react-query';
import { useMutation } from '@tanstack/react-query';
import type { OptimisticLocalStore } from 'convex/browser';
import { addDays, format, parseISO, startOfToday } from 'date-fns';
import { partition, sortBy, upperFirst } from 'es-toolkit';
import {
  CalendarCheck,
  CalendarClock,
  CalendarX,
  ChevronDown,
  Edit,
  Flag,
  Hourglass,
  ListTodo,
  Plus,
  Trash,
} from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import { useState } from 'react';
import { CheckListItem } from '@/components/check-list-item';
import {
  ScopeFilter,
  ScopeMark,
  ScopeMenuItems,
  ScopeToggle,
  scopeOf,
  useHousehold,
  useScopeFilter,
} from '@/components/scope';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import {
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from '@/components/ui/dropdown-menu';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group';
import { Markdown } from '@/components/ui/markdown';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { toastWithUndo } from '@/lib/toast';
import { cn } from '@/lib/utils';
import { daysUntil, getTodoPoints, PRIORITY_POINTS } from './todo-points';
import { type TodoEditableFields, TodoSheet } from './todo-sheet';

function patchTodos(localStore: OptimisticLocalStore, change: (todos: Todo[]) => Todo[]) {
  for (const { args, value } of localStore.getAllQueries(api.todos.getAll)) {
    if (value) localStore.setQuery(api.todos.getAll, args, change(value));
  }
}

/** 'Today', 'Tue' or 'Mar 3' for a 'yyyy-MM-dd' day. */
function formatDay(day: string, today: Date) {
  const days = daysUntil(day, today);
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days === -1) return 'Yesterday';
  return format(parseISO(day), Math.abs(days) < 7 ? 'EEE' : 'MMM d');
}

/**
 * The add field and the to-dos of a list (the main list without `listId`), shared by the to-dos page and the dashboard.
 * On the main list, each to-do is private or the household's; an extra list's to-dos share the list's scope.
 */
export function TodoList({ todos, listId }: { todos: Todo[]; listId?: Id<'todoLists'> }) {
  const { isShared, members } = useHousehold();
  const { scope, setScope, filter, setFilter, matches } = useScopeFilter('todo');
  const { mutate: setTodoScope } = useMutation({ mutationFn: useConvexMutation(api.todos.setTodoScope) });
  const { mutateAsync: addTodo } = useMutation({ mutationFn: useConvexMutation(api.todos.add) });
  const { mutate: updateTodo, isPending: isUpdating } = useMutation({
    mutationFn: useConvexMutation(api.todos.update).withOptimisticUpdate((localStore, { id, ...fields }) =>
      patchTodos(localStore, (todos) => todos.map((todo) => (todo._id === id ? { ...todo, ...fields } : todo))),
    ),
  });
  const { mutate: toggleCompleted } = useMutation({
    mutationFn: useConvexMutation(api.todos.toggleCompleted).withOptimisticUpdate((localStore, { id }) =>
      patchTodos(localStore, (todos) =>
        todos.map((todo) =>
          todo._id === id ? { ...todo, completedAt: todo.completedAt ? undefined : Date.now() } : todo,
        ),
      ),
    ),
  });
  const { mutateAsync: removeTodo } = useMutation({
    mutationFn: useConvexMutation(api.todos.remove).withOptimisticUpdate((localStore, { id }) =>
      patchTodos(localStore, (todos) => todos.filter((todo) => todo._id !== id)),
    ),
  });

  const [title, setTitle] = useState('');
  const [selectedId, setSelectedId] = useState<Id<'todos'> | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetSession, setSheetSession] = useState(0);
  const selectedTodo = todos.find((todo) => todo._id === selectedId) ?? null;

  const openSheet = (todo: Todo) => {
    setSelectedId(todo._id);
    setSheetSession((prev) => prev + 1);
    setSheetOpen(true);
  };

  const today = startOfToday();
  const todayKey = format(today, 'yyyy-MM-dd');
  const tomorrowKey = format(addDays(today, 1), 'yyyy-MM-dd');

  const handleAdd = async () => {
    const newTitle = title.trim();
    if (!newTitle) return;
    setTitle('');
    try {
      await addTodo({ listId, title: newTitle, scope });
    } catch {
      setTitle(newTitle);
    }
  };

  const save = (todo: Todo, changes: Partial<TodoEditableFields>) => {
    const { title, notes, priority, plannedDate, dueDate } = todo;
    updateTodo({ id: todo._id, title, notes, priority, plannedDate, dueDate, ...changes });
  };

  const handleRemove = async (todo: Todo) => {
    if (selectedId === todo._id) setSheetOpen(false);
    try {
      await removeTodo({ id: todo._id });
      const { title, notes, priority, plannedDate, dueDate } = todo;
      toastWithUndo('To-do deleted', () =>
        addTodo({ listId, title, notes, priority, plannedDate, dueDate, scope: scopeOf(todo) }),
      );
    } catch {
      // The mutation cache shows the error
    }
  };

  // Open to-dos by points, then the ones done today, in the order they were done
  const [done, open] = partition(todos.filter(matches), (todo) => !!todo.completedAt);
  const rows = [
    ...sortBy(
      open.map((todo) => ({ todo, ...getTodoPoints(todo, today) })),
      [(row) => -row.points, (row) => row.todo.dueDate ?? '9999', (row) => row.todo._creationTime],
    ),
    ...sortBy(done, [(todo) => todo.completedAt ?? 0]).map((todo) => ({ todo, points: undefined, parts: [] })),
  ];

  return (
    <div className="space-y-6">
      {!listId && <ScopeFilter value={filter} onChange={setFilter} />}
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          handleAdd();
        }}
      >
        <InputGroup className="min-w-0 flex-1">
          <InputGroupInput value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Add a to-do..." />
          <InputGroupAddon align="inline-end">
            <InputGroupButton type="submit" size="icon-xs" disabled={!title.trim()} aria-label="Add to-do">
              <Plus />
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
        {!listId && <ScopeToggle value={scope} onChange={setScope} iconOnly />}
      </form>

      {rows.length === 0 ? (
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ListTodo />
            </EmptyMedia>
            <EmptyTitle>Nothing to do</EmptyTitle>
            <EmptyDescription>Type a to-do above and press Enter</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="space-y-2">
          <AnimatePresence>
            {rows.map(({ todo, points, parts }) => (
              <CheckListItem
                key={todo._id}
                id={todo._id}
                checked={!!todo.completedAt}
                onCheckedChange={() => toggleCompleted({ id: todo._id })}
                dimmed={!!todo.plannedDate && daysUntil(todo.plannedDate, today) > 1}
                title={todo.title}
                onSelect={() => openSheet(todo)}
                selected={sheetOpen && selectedId === todo._id}
                footer={
                  todo.notes ? <TodoNotesDropdown notes={todo.notes} onEdit={() => openSheet(todo)} /> : undefined
                }
                description={
                  (todo.plannedDate || todo.dueDate || (isShared && todo.householdId && todo.completedBy)) && (
                    <>
                      {todo.plannedDate && (
                        <span className="flex items-center gap-1">
                          <CalendarClock className="size-3.5" />
                          {formatDay(todo.plannedDate, today)}
                        </span>
                      )}
                      {todo.dueDate && <DueDate day={todo.dueDate} today={today} done={!!todo.completedAt} />}
                      {isShared && todo.householdId && todo.completedBy && (
                        <span>
                          Done by {members.find((m) => m.userId === todo.completedBy)?.name ?? 'a former member'}
                        </span>
                      )}
                    </>
                  )
                }
                trailing={
                  <>
                    {!listId && <ScopeMark row={todo} />}
                    {points !== undefined && (
                      <Popover>
                        <PopoverTrigger asChild>
                          <Badge
                            asChild
                            variant={points >= 8 ? 'destructive-soft' : points >= 4 ? 'brand-soft' : 'secondary'}
                            // No taller than the title line, so checking a to-do, which hides the badge, keeps the row height
                            className="h-5 py-0 cursor-default tabular-nums"
                          >
                            <button type="button">{points} pts</button>
                          </Badge>
                        </PopoverTrigger>
                        <PopoverContent side="top" className="w-fit py-3 text-sm">
                          {parts.length === 0 ? (
                            <p className="text-muted-foreground">No priority or dates yet</p>
                          ) : (
                            parts.map((part) => (
                              <p key={part.label} className="flex justify-between gap-4">
                                <span className="text-muted-foreground">{part.label}</span>+{part.points}
                              </p>
                            ))
                          )}
                        </PopoverContent>
                      </Popover>
                    )}
                  </>
                }
                menu={
                  <>
                    {todo.plannedDate !== todayKey && (
                      <DropdownMenuItem onSelect={() => save(todo, { plannedDate: todayKey })}>
                        <CalendarCheck /> Plan for today
                      </DropdownMenuItem>
                    )}
                    {todo.plannedDate !== tomorrowKey && (
                      <DropdownMenuItem onSelect={() => save(todo, { plannedDate: tomorrowKey })}>
                        <CalendarClock /> Plan for tomorrow
                      </DropdownMenuItem>
                    )}
                    {todo.plannedDate && (
                      <DropdownMenuItem onSelect={() => save(todo, { plannedDate: undefined })}>
                        <CalendarX /> Clear plan
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuSub>
                      <DropdownMenuSubTrigger>
                        <Flag /> Priority
                      </DropdownMenuSubTrigger>
                      <DropdownMenuSubContent>
                        <DropdownMenuRadioGroup
                          value={todo.priority ?? 'none'}
                          onValueChange={(value) =>
                            save(todo, { priority: value === 'none' ? undefined : (value as Todo['priority']) })
                          }
                        >
                          <DropdownMenuRadioItem value="none">None</DropdownMenuRadioItem>
                          {Object.entries(PRIORITY_POINTS).map(([priority, points]) => (
                            <DropdownMenuRadioItem key={priority} value={priority}>
                              {upperFirst(priority)}
                              <DropdownMenuShortcut>+{points} pts</DropdownMenuShortcut>
                            </DropdownMenuRadioItem>
                          ))}
                        </DropdownMenuRadioGroup>
                      </DropdownMenuSubContent>
                    </DropdownMenuSub>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onSelect={() => openSheet(todo)}>
                      <Edit /> Edit
                    </DropdownMenuItem>
                    {!listId && (
                      <ScopeMenuItems row={todo} onChange={(scope) => setTodoScope({ id: todo._id, scope })} />
                    )}
                    <DropdownMenuItem onSelect={() => handleRemove(todo)}>
                      <Trash /> Delete
                    </DropdownMenuItem>
                  </>
                }
              />
            ))}
          </AnimatePresence>
        </div>
      )}
      <TodoSheet
        todo={selectedTodo}
        open={sheetOpen && !!selectedTodo}
        session={sheetSession}
        isSaving={isUpdating}
        onSave={(fields) => {
          if (!selectedTodo) return;
          updateTodo({ id: selectedTodo._id, ...fields }, { onSuccess: () => setSheetOpen(false) });
        }}
        onOpenChange={setSheetOpen}
      />
    </div>
  );
}

/** First non-empty text line of a Markdown note for the collapsed snippet trigger. */
function markdownSnippet(markdown: string) {
  const lines = markdown
    .replace(/&nbsp;|\u00a0/g, ' ')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .split(/\r?\n/)
    .filter((line) => !/^\s*(?:```|~~~)/.test(line) && !/^\s*([-*_])(\s*\1){2,}\s*$/.test(line))
    .map((line) =>
      line
        .replace(/^\s{0,3}(?:#{1,6}\s+|>\s*|[-*+]\s+\[[ xX]\]\s+|[-*+•]\s+|\d+\.\s+)/, '')
        .replace(/\*\*|__|~~|`/g, '')
        .replace(/(^|\s)[*_](?=\S)|(?<=\S)[*_](?=\s|$|[.,!?;:])/g, '$1')
        .trim(),
    )
    .filter(Boolean);
  if (lines.length === 0) return '';
  return lines.length > 1 ? `${lines[0]}…` : lines[0];
}

function TodoNotesDropdown({ notes, onEdit }: { notes: string; onEdit: () => void }) {
  const [open, setOpen] = useState(false);
  const snippet = markdownSnippet(notes);

  return (
    <Collapsible open={open} onOpenChange={setOpen} className="min-w-0">
      <CollapsibleTrigger asChild>
        <button
          type="button"
          className="flex max-w-full items-center gap-1 text-left text-xs text-muted-foreground transition-colors hover:text-foreground"
        >
          <ChevronDown className={cn('size-3.5 shrink-0 transition-transform', open && 'rotate-180')} />
          <span className="truncate">{open ? 'Notes' : snippet || 'Notes'}</span>
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent data-no-row-select className="mt-2 cursor-auto border-t pt-2">
        <Markdown>{notes}</Markdown>
        <div className="mt-2 flex justify-end">
          <Button type="button" variant="ghost" size="sm" className="h-7 gap-1.5 px-2 text-xs" onClick={onEdit}>
            <Edit className="size-3" /> Edit notes
          </Button>
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

function DueDate({ day, today, done }: { day: string; today: Date; done: boolean }) {
  const days = daysUntil(day, today);
  const label =
    days < 0
      ? `${-days}d overdue`
      : days === 0
        ? 'Due today'
        : days === 1
          ? 'Due tomorrow'
          : `Due ${formatDay(day, today)}`;
  return (
    <span className={cn('flex items-center gap-1', days <= 0 && !done && 'text-destructive')}>
      <Hourglass className="size-3.5" />
      {label}
    </span>
  );
}
