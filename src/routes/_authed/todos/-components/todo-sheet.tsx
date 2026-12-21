import type { Todo } from '@convex/todos';
import { useForm } from '@tanstack/react-form';
import { format, parseISO } from 'date-fns';
import { upperFirst } from 'es-toolkit';
import { useId } from 'react';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Field, FieldLabel } from '@/components/ui/field';
import { FieldDatePicker, FieldInput, FieldSelect } from '@/components/ui/form-fields';
import { MarkdownEditor } from '@/components/ui/markdown-editor';
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { PRIORITY_POINTS } from './todo-points';

export type TodoEditableFields = Pick<Todo, 'title' | 'notes' | 'priority' | 'plannedDate' | 'dueDate'>;

const todoSchema = z.object({
  title: z.string().trim().min(1, 'Title is required'),
  notes: z.string(),
  priority: z.enum(['none', 'low', 'medium', 'high']),
  plannedDate: z.date().optional(),
  dueDate: z.date().optional(),
});

type TodoFormData = z.infer<typeof todoSchema>;

function toFormData(todo: Todo): TodoFormData {
  return {
    title: todo.title,
    notes: todo.notes ?? '',
    priority: todo.priority ?? 'none',
    plannedDate: todo.plannedDate ? parseISO(todo.plannedDate) : undefined,
    dueDate: todo.dueDate ? parseISO(todo.dueDate) : undefined,
  };
}

type TodoSheetProps = {
  todo: Todo | null;
  open: boolean;
  /** Bumped each time the sheet opens so reopening the same to-do after Cancel resets discarded edits */
  session: number;
  isSaving: boolean;
  onSave: (fields: TodoEditableFields) => void;
  onOpenChange: (open: boolean) => void;
};

/** Slide-over detail panel for viewing and editing a to-do and its Markdown notes. */
export function TodoSheet({ todo, open, session, isSaving, onSave, onOpenChange }: TodoSheetProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-lg">
        <SheetHeader className="border-b px-6 py-4">
          <SheetTitle>To-do details</SheetTitle>
          <SheetDescription className="sr-only">View and edit to-do details and Markdown notes.</SheetDescription>
        </SheetHeader>
        {todo && (
          <TodoSheetForm
            key={`${todo._id}-${session}`}
            todo={todo}
            isSaving={isSaving}
            onSave={onSave}
            onClose={() => onOpenChange(false)}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

function TodoSheetForm({
  todo,
  isSaving,
  onSave,
  onClose,
}: {
  todo: Todo;
  isSaving: boolean;
  onSave: (fields: TodoEditableFields) => void;
  onClose: () => void;
}) {
  const formId = useId();
  const notesLabelId = useId();
  const notesInputId = useId();

  const form = useForm({
    defaultValues: toFormData(todo),
    validators: { onSubmit: todoSchema },
    onSubmit: ({ value }) => {
      onSave({
        title: value.title,
        notes: value.notes.trim() ? value.notes : undefined,
        priority: value.priority === 'none' ? undefined : value.priority,
        plannedDate: value.plannedDate && format(value.plannedDate, 'yyyy-MM-dd'),
        dueDate: value.dueDate && format(value.dueDate, 'yyyy-MM-dd'),
      });
    },
  });

  return (
    <>
      <form
        id={formId}
        onSubmit={(e) => {
          e.preventDefault();
          form.handleSubmit();
        }}
        className="flex flex-1 flex-col gap-4 overflow-y-auto px-6 py-4"
      >
        <form.Field name="title">{(field) => <FieldInput field={field} label="Title" />}</form.Field>
        <div className="grid grid-cols-2 gap-4">
          <form.Field name="plannedDate">
            {(field) => (
              <FieldDatePicker
                field={field}
                label="Planned"
                description="When you'll do it"
                placeholder="Not planned"
                allowFuture
                onClear={() => field.handleChange(undefined)}
              />
            )}
          </form.Field>
          <form.Field name="dueDate">
            {(field) => (
              <FieldDatePicker
                field={field}
                label="Due"
                description="When it must be done"
                placeholder="No due date"
                allowFuture
                onClear={() => field.handleChange(undefined)}
              />
            )}
          </form.Field>
        </div>
        <form.Field name="priority">
          {(field) => (
            <FieldSelect
              field={field}
              label="Priority"
              options={[
                { value: 'none', label: 'None' },
                ...Object.entries(PRIORITY_POINTS).map(([priority, points]) => ({
                  value: priority,
                  label: `${upperFirst(priority)} (+${points} pts)`,
                })),
              ]}
            />
          )}
        </form.Field>
        <form.Field name="notes">
          {(field) => (
            <Field>
              <FieldLabel
                id={notesLabelId}
                htmlFor={notesInputId}
                onClick={() => document.getElementById(notesInputId)?.focus()}
              >
                Notes
              </FieldLabel>
              <MarkdownEditor
                id={notesInputId}
                ariaLabelledBy={notesLabelId}
                value={field.state.value}
                onChange={field.handleChange}
                onBlur={field.handleBlur}
                editorClassName="min-h-48"
              />
            </Field>
          )}
        </form.Field>
      </form>
      <SheetFooter className="flex-row justify-end gap-2 border-t px-6 py-4">
        <Button type="button" variant="outline" onClick={onClose} disabled={isSaving}>
          Cancel
        </Button>
        <Button type="submit" form={formId} disabled={isSaving}>
          Save
        </Button>
      </SheetFooter>
    </>
  );
}
