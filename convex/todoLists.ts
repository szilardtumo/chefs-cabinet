import { v } from 'convex/values';
import type { Doc } from './_generated/dataModel';
import type { MutationCtx } from './_generated/server';
import { ValidationError } from './lib/errors';
import { authenticatedMutation, authenticatedQuery } from './lib/helpers';
import { scope } from './schema';
import { isHouseholdScope, listVisible, requireVisible, setScope } from './scopes';
import { listTodos } from './todos';

export type TodoList = Doc<'todoLists'>;

function requireName(name: string) {
  const trimmed = name.trim();
  if (!trimmed) throw new ValidationError('Give the list a name');
  return trimmed;
}

/** The user's private extra to-do lists and their household's, oldest first; the main list is not among them. */
export const getAll = authenticatedQuery({
  args: {},
  handler: async (ctx) => await listVisible(ctx, 'todoLists'),
});

export const create = authenticatedMutation({
  args: { name: v.string(), scope: v.optional(scope) },
  handler: async (ctx, { name, scope }) => {
    const { user, isHousehold } = await isHouseholdScope(ctx, 'todoList', scope);
    return await ctx.db.insert('todoLists', {
      userId: ctx.userId,
      householdId: isHousehold ? user.householdId : undefined,
      name: requireName(name),
    });
  },
});

/** The to-dos on a list, open and completed. */
const getListTodos = (ctx: MutationCtx, list: Doc<'todoLists'>) =>
  listTodos(ctx, list.householdId ? { householdId: list.householdId } : list, list._id, 0);

/**
 * Shares a list with the household, or makes it private, with all its to-dos. A list made private takes the to-dos
 * other members added to it, since nobody else can see it anymore.
 */
export const setListScope = authenticatedMutation({
  args: { id: v.id('todoLists'), scope },
  handler: async (ctx, { id, scope }) => {
    const list = await requireVisible(ctx, 'todoLists', id);
    const todos = await getListTodos(ctx, list);
    const householdId = await setScope(ctx, 'todoLists', id, scope);
    for (const todo of todos) {
      await ctx.db.patch(todo._id, householdId ? { householdId } : { householdId, userId: list.userId });
    }
  },
});

export const rename = authenticatedMutation({
  args: { id: v.id('todoLists'), name: v.string() },
  handler: async (ctx, { id, name }) => {
    await requireVisible(ctx, 'todoLists', id);
    await ctx.db.patch(id, { name: requireName(name) });
  },
});

/** Deletes a list with all its to-dos. */
export const remove = authenticatedMutation({
  args: { id: v.id('todoLists') },
  handler: async (ctx, { id }) => {
    const todos = await getListTodos(ctx, await requireVisible(ctx, 'todoLists', id));
    await Promise.all(todos.map((todo) => ctx.db.delete(todo._id)));
    await ctx.db.delete(id);
  },
});
