import { v } from 'convex/values';
import { literals } from 'convex-helpers/validators';
import type { Doc, Id } from './_generated/dataModel';
import type { QueryCtx } from './_generated/server';
import { ValidationError } from './lib/errors';
import { authenticatedMutation, authenticatedQuery } from './lib/helpers';
import { scope } from './schema';
import { isHouseholdScope, requireVisible, setScope } from './scopes';
import { getHouseholdId } from './users';

export type Todo = Doc<'todos'>;

const todoFields = {
  title: v.string(),
  notes: v.optional(v.string()),
  priority: v.optional(literals('low', 'medium', 'high')),
  plannedDate: v.optional(v.string()),
  dueDate: v.optional(v.string()),
};

/** Checks the fields, and returns them with the title trimmed. */
function validate<T extends { title: string; plannedDate?: string; dueDate?: string }>(fields: T) {
  const title = fields.title.trim();
  if (!title) throw new ValidationError('Give the to-do a title');
  for (const day of [fields.plannedDate, fields.dueDate]) {
    if (day && !/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new ValidationError(`${day} is not a yyyy-MM-dd date`);
  }
  return { ...fields, title };
}

/** The open to-dos of a list and the ones completed since `completedSince`, private ones or a household's. */
export async function listTodos(
  ctx: Pick<QueryCtx, 'db'>,
  owner: { userId: string } | { householdId: Id<'households'> },
  listId: Id<'todoLists'> | undefined,
  completedSince: number,
) {
  const query = (completed: 'open' | 'done') =>
    'householdId' in owner
      ? ctx.db.query('todos').withIndex('by_household_list_and_completedAt', (q) => {
          const list = q.eq('householdId', owner.householdId).eq('listId', listId);
          return completed === 'open' ? list.eq('completedAt', undefined) : list.gte('completedAt', completedSince);
        })
      : ctx.db.query('todos').withIndex('by_user_list_and_completedAt', (q) => {
          const list = q.eq('userId', owner.userId).eq('householdId', undefined).eq('listId', listId);
          return completed === 'open' ? list.eq('completedAt', undefined) : list.gte('completedAt', completedSince);
        });
  const [open, done] = await Promise.all([query('open').collect(), query('done').collect()]);
  return [...open, ...done];
}

/**
 * The open to-dos of a list, and the ones completed since `completedSince` (the start of the user's day), which the
 * list shows checked at its end. The main list (no `listId`) holds the user's private to-dos and the household's.
 */
export const getAll = authenticatedQuery({
  args: { listId: v.optional(v.id('todoLists')), completedSince: v.number() },
  handler: async (ctx, { listId, completedSince }) => {
    if (listId) {
      const list = await requireVisible(ctx, 'todoLists', listId);
      return await listTodos(ctx, list.householdId ? { householdId: list.householdId } : list, listId, completedSince);
    }
    const householdId = await getHouseholdId(ctx);
    return [
      ...(await listTodos(ctx, { userId: ctx.userId }, undefined, completedSince)),
      ...(householdId ? await listTodos(ctx, { householdId }, undefined, completedSince) : []),
    ];
  },
});

/** Adds a to-do. One on an extra list takes the list's scope; one on the main list the picked or default scope. */
export const add = authenticatedMutation({
  args: { listId: v.optional(v.id('todoLists')), scope: v.optional(scope), ...todoFields },
  handler: async (ctx, { scope, ...args }) => {
    let householdId: Id<'households'> | undefined;
    if (args.listId) householdId = (await requireVisible(ctx, 'todoLists', args.listId)).householdId;
    else {
      const { user, isHousehold } = await isHouseholdScope(ctx, 'todo', scope);
      if (isHousehold) householdId = user.householdId;
    }
    return await ctx.db.insert('todos', { ...validate(args), userId: ctx.userId, householdId });
  },
});

/** Shares a main-list to-do with the household, or makes it private. One on an extra list follows its list. */
export const setTodoScope = authenticatedMutation({
  args: { id: v.id('todos'), scope },
  handler: async (ctx, { id, scope }) => {
    const todo = await requireVisible(ctx, 'todos', id);
    if (todo.listId) throw new ValidationError("A to-do on a list is shared with the list. Change the list's sharing");
    await setScope(ctx, 'todos', id, scope);
  },
});

/** Replaces all editable fields of a to-do; a field left out is cleared. */
export const update = authenticatedMutation({
  args: { id: v.id('todos'), ...todoFields },
  handler: async (ctx, { id, ...args }) => {
    await requireVisible(ctx, 'todos', id);
    const { title, notes, priority, plannedDate, dueDate } = validate(args);
    // Named one by one, so the ones left out are set to undefined, which removes them
    await ctx.db.patch(id, { title, notes, priority, plannedDate, dueDate });
  },
});

export const toggleCompleted = authenticatedMutation({
  args: { id: v.id('todos') },
  handler: async (ctx, { id }) => {
    const todo = await requireVisible(ctx, 'todos', id);
    await ctx.db.patch(
      id,
      todo.completedAt
        ? { completedAt: undefined, completedBy: undefined }
        : { completedAt: Date.now(), completedBy: ctx.userId },
    );
  },
});

export const remove = authenticatedMutation({
  args: { id: v.id('todos') },
  handler: async (ctx, { id }) => {
    await requireVisible(ctx, 'todos', id);
    await ctx.db.delete(id);
  },
});
