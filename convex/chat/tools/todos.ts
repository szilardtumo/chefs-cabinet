import { createTool } from '@convex-dev/agent';
import { z } from 'zod';
import { api } from '../../_generated/api';
import type { Id } from '../../_generated/dataModel';
import { type ChatToolEnv, type ChatToolOutcome, scopeDescription } from '../types';

export function createTodoTools(env: ChatToolEnv) {
  return {
    listTodoLists: createTool({
      description: 'List all extra named to-do lists visible to the user (the main list has no listId).',
      inputSchema: z.object({}),
      execute: async (ctx) => {
        const lists = await ctx.runQuery(api.todoLists.getAll, {});
        return {
          lists: lists.map((list) => ({
            id: list._id,
            name: list.name,
            scope: list.householdId ? ('household' as const) : ('private' as const),
          })),
        };
      },
    }),

    listTodos: createTool({
      description:
        'List open to-dos (and those completed today). Pass listId for one extra list, or omit listId with includeExtraLists=true to inspect everything.',
      inputSchema: z.object({
        listId: z.string().optional().describe('Specific extra to-do list ID; omit for main list'),
        includeExtraLists: z
          .boolean()
          .default(true)
          .describe('When listId is omitted, also include items from all extra named lists'),
      }),
      execute: async (ctx, input) => {
        const format = (
          todo: {
            _id: Id<'todos'>;
            title: string;
            notes?: string;
            priority?: 'low' | 'medium' | 'high';
            plannedDate?: string;
            dueDate?: string;
            completedAt?: number;
            listId?: Id<'todoLists'>;
            householdId?: Id<'households'>;
          },
          listName: string,
        ) => ({
          id: todo._id,
          title: todo.title,
          notes: todo.notes,
          priority: todo.priority,
          plannedDate: todo.plannedDate,
          dueDate: todo.dueDate,
          completed: todo.completedAt !== undefined,
          listId: todo.listId,
          listName,
          scope: todo.householdId ? ('household' as const) : ('private' as const),
        });

        if (input.listId) {
          const lists = await ctx.runQuery(api.todoLists.getAll, {});
          const list = lists.find((l) => l._id === input.listId);
          const todos = await ctx.runQuery(api.todos.getAll, {
            listId: input.listId as Id<'todoLists'>,
            completedSince: env.localMidnight,
          });
          return { todos: todos.map((t) => format(t, list?.name ?? 'List')) };
        }

        const [mainTodos, extraLists] = await Promise.all([
          ctx.runQuery(api.todos.getAll, { completedSince: env.localMidnight }),
          input.includeExtraLists ? ctx.runQuery(api.todoLists.getAll, {}) : Promise.resolve([]),
        ]);

        const extraResults = await Promise.all(
          extraLists.map(async (list) => {
            const items = await ctx.runQuery(api.todos.getAll, {
              listId: list._id,
              completedSince: env.localMidnight,
            });
            return items.map((t) => format(t, list.name));
          }),
        );

        return {
          todos: [...mainTodos.map((t) => format(t, 'Main')), ...extraResults.flat()],
        };
      },
    }),

    addTodos: createTool({
      description: 'Add one or more to-dos to the main list or an extra named list.',
      inputSchema: z.object({
        todos: z
          .array(
            z.object({
              title: z.string().describe('Short, clear task title'),
              notes: z
                .string()
                .optional()
                .describe(
                  'Optional Markdown notes (use standard `- ` bullets and indented `  - ` sub-bullets, never Unicode `•` bullets)',
                ),
              listId: z.string().optional().describe('ID of an extra list from listTodoLists; omit for the main list'),
              scope: z.enum(['private', 'household']).optional().describe(scopeDescription),
              priority: z.enum(['low', 'medium', 'high']).optional(),
              plannedDate: z.string().optional().describe('yyyy-MM-dd when the user plans to do it'),
              dueDate: z.string().optional().describe('yyyy-MM-dd when it must be done by'),
            }),
          )
          .min(1),
      }),
      execute: async (ctx, input): Promise<ChatToolOutcome & { ids: string[] }> => {
        const extraLists = await ctx.runQuery(api.todoLists.getAll, {});
        const listById = new Map(extraLists.map((l) => [String(l._id), l]));

        const ids: Id<'todos'>[] = [];
        const labels: string[] = [];

        for (const item of input.todos) {
          const list = item.listId ? listById.get(item.listId) : undefined;
          const id = await ctx.runMutation(api.todos.add, {
            title: item.title,
            notes: item.notes,
            priority: item.priority,
            plannedDate: item.plannedDate,
            dueDate: item.dueDate,
            listId: list?._id,
            scope: list ? undefined : item.scope,
          });
          ids.push(id);
          labels.push(list ? `${item.title} (${list.name})` : item.title);
        }

        return {
          ids,
          summary: `Added to-do${ids.length === 1 ? '' : 's'}: ${labels.join(', ')}`,
          link: { path: '/todos', label: 'To-dos' },
          undo: { type: 'todos', ids },
        };
      },
    }),

    updateTodo: createTool({
      description:
        'Update an existing to-do. Fields omitted keep their current values; pass null to clear an optional field.',
      inputSchema: z.object({
        todoId: z.string().describe('To-do ID from listTodos'),
        title: z.string().optional(),
        notes: z
          .string()
          .nullable()
          .optional()
          .describe(
            'Markdown notes (use standard `- ` bullets and indented `  - ` sub-bullets, never Unicode `•` bullets), or null to clear',
          ),
        priority: z.enum(['low', 'medium', 'high']).nullable().optional(),
        plannedDate: z.string().nullable().optional().describe('yyyy-MM-dd or null to clear'),
        dueDate: z.string().nullable().optional().describe('yyyy-MM-dd or null to clear'),
      }),
      execute: async (ctx, input): Promise<ChatToolOutcome> => {
        const [mainTodos, extraLists] = await Promise.all([
          ctx.runQuery(api.todos.getAll, { completedSince: 0 }),
          ctx.runQuery(api.todoLists.getAll, {}),
        ]);
        const extraTodos = (
          await Promise.all(extraLists.map((l) => ctx.runQuery(api.todos.getAll, { listId: l._id, completedSince: 0 })))
        ).flat();
        const current = [...mainTodos, ...extraTodos].find((t) => t._id === input.todoId);

        const id = input.todoId as Id<'todos'>;
        const nextTitle = input.title ?? current?.title ?? '';
        const resolve = <T>(incoming: T | null | undefined, existing: T | undefined) =>
          incoming === null ? undefined : incoming !== undefined ? incoming : existing;

        await ctx.runMutation(api.todos.update, {
          id,
          title: nextTitle,
          notes: resolve(input.notes, current?.notes),
          priority: resolve(input.priority, current?.priority),
          plannedDate: resolve(input.plannedDate, current?.plannedDate),
          dueDate: resolve(input.dueDate, current?.dueDate),
        });

        return {
          summary: `Updated to-do "${nextTitle}"`,
          link: { path: '/todos', label: 'To-dos' },
          undo: current
            ? {
                type: 'todoUpdate',
                id,
                title: current.title,
                notes: current.notes,
                priority: current.priority,
                plannedDate: current.plannedDate,
                dueDate: current.dueDate,
              }
            : undefined,
        };
      },
    }),

    toggleTodoCompleted: createTool({
      description: 'Mark a to-do as completed or reopen a completed to-do.',
      inputSchema: z.object({
        todoId: z.string().describe('To-do ID from listTodos'),
        title: z.string().optional().describe('To-do title for the summary'),
      }),
      execute: async (ctx, input): Promise<ChatToolOutcome> => {
        const id = input.todoId as Id<'todos'>;
        await ctx.runMutation(api.todos.toggleCompleted, { id });
        return {
          summary: input.title ? `Toggled completion of "${input.title}"` : 'Toggled to-do completion',
          link: { path: '/todos', label: 'To-dos' },
          undo: { type: 'todoToggle', id },
        };
      },
    }),

    createTodoList: createTool({
      description: 'Create a new extra named to-do list.',
      inputSchema: z.object({
        name: z.string().describe('Name of the new to-do list'),
        scope: z.enum(['private', 'household']).optional().describe(scopeDescription),
      }),
      execute: async (ctx, input): Promise<ChatToolOutcome & { listId: string }> => {
        const id = await ctx.runMutation(api.todoLists.create, {
          name: input.name,
          scope: input.scope,
        });
        return {
          listId: id,
          summary: `Created to-do list "${input.name}"`,
          link: { path: '/todos', label: input.name },
          undo: { type: 'todoList', id },
        };
      },
    }),

    deleteTodo: createTool({
      description: 'Permanently delete a to-do. Always confirm with the user first.',
      needsApproval: true,
      inputSchema: z.object({
        todoId: z.string().describe('To-do ID to delete'),
        title: z.string().describe('Title of the to-do being deleted, shown in the confirmation prompt'),
      }),
      execute: async (ctx, { todoId, title }): Promise<ChatToolOutcome> => {
        await ctx.runMutation(api.todos.remove, { id: todoId as Id<'todos'> });
        return {
          summary: `Deleted to-do "${title}"`,
          link: { path: '/todos', label: 'To-dos' },
        };
      },
    }),
  };
}
