import { v } from 'convex/values';
import type { Doc, Id } from './_generated/dataModel';
import type { MutationCtx } from './_generated/server';
import { ValidationError } from './lib/errors';
import { authenticatedMutation, authenticatedQuery } from './lib/helpers';
import { scope } from './schema';
import { isHouseholdScope, isVisible, listVisible, requireVisible, setScope } from './scopes';
import { listTodos } from './todos';
import { ensureUser, getUser } from './users';

export type TodoList = Doc<'todoLists'>;

function requireName(name: string) {
  const trimmed = name.trim();
  if (!trimmed) throw new ValidationError('Give the list a name');
  return trimmed;
}

function normalizeEmoji(emoji: string | undefined) {
  const trimmed = emoji?.trim();
  return trimmed || undefined;
}

async function unpinFromUser(ctx: MutationCtx, user: Doc<'users'>, id: Id<'todoLists'>) {
  if (!user.pinnedTodoLists?.includes(id)) return;
  await ctx.db.patch(user._id, {
    pinnedTodoLists: user.pinnedTodoLists.filter((pinnedId) => pinnedId !== id),
  });
}

async function unpinFromHousehold(
  ctx: MutationCtx,
  householdId: Id<'households'>,
  id: Id<'todoLists'>,
  excludeUserId?: string,
) {
  const members = await ctx.db
    .query('users')
    .withIndex('by_household', (q) => q.eq('householdId', householdId))
    .collect();
  for (const member of members) {
    if (member.userId === excludeUserId) continue;
    await unpinFromUser(ctx, member, id);
  }
}

/** The user's private extra to-do lists and their household's, oldest first; the main list is not among them. */
export const getAll = authenticatedQuery({
  args: {},
  handler: async (ctx) => await listVisible(ctx, 'todoLists'),
});

/** The user's pinned extra to-do lists that they can still see, in pin order. */
export const getPinned = authenticatedQuery({
  args: {},
  handler: async (ctx) => {
    const user = await getUser(ctx, ctx.userId);
    if (!user?.pinnedTodoLists?.length) return [];
    const { householdId, pinnedTodoLists } = user;
    const uniqueIds = [...new Set(pinnedTodoLists)];
    const lists = await Promise.all(uniqueIds.map((id) => ctx.db.get(id)));
    return lists.filter((list): list is Doc<'todoLists'> => list !== null && isVisible(list, ctx.userId, householdId));
  },
});

/** Pins or unpins an extra to-do list on the signed-in user's sidebar. */
export const setPinned = authenticatedMutation({
  args: { id: v.id('todoLists'), pinned: v.boolean() },
  handler: async (ctx, { id, pinned }) => {
    if (pinned) await requireVisible(ctx, 'todoLists', id);
    const user = await ensureUser(ctx);
    const current = user.pinnedTodoLists ?? [];
    const hasId = current.includes(id);
    if (pinned === hasId) return;
    const next = pinned ? [...current, id] : current.filter((pinnedId) => pinnedId !== id);
    await ctx.db.patch(user._id, { pinnedTodoLists: next });
  },
});

export const create = authenticatedMutation({
  args: {
    name: v.string(),
    emoji: v.optional(v.string()),
    scope: v.optional(scope),
    pinned: v.optional(v.boolean()),
  },
  handler: async (ctx, { name, emoji, scope, pinned }) => {
    const { user, isHousehold } = await isHouseholdScope(ctx, 'todoList', scope);
    const id = await ctx.db.insert('todoLists', {
      userId: ctx.userId,
      householdId: isHousehold ? user.householdId : undefined,
      name: requireName(name),
      emoji: normalizeEmoji(emoji),
    });
    if (pinned) {
      const current = user.pinnedTodoLists ?? [];
      await ctx.db.patch(user._id, { pinnedTodoLists: [...current, id] });
    }
    return id;
  },
});

/** The to-dos on a list, open and completed. */
const getListTodos = (ctx: MutationCtx, list: Doc<'todoLists'>) =>
  listTodos(ctx, list.householdId ? { householdId: list.householdId } : list, list._id, 0);

/**
 * Shares a list with the household, or makes it private, with all its to-dos. A list made private takes the to-dos
 * other members added to it, since nobody else can see it anymore, and drops other members' sidebar pins.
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
    if (!householdId && list.householdId) {
      await unpinFromHousehold(ctx, list.householdId, id, ctx.userId);
    }
  },
});

export const update = authenticatedMutation({
  args: { id: v.id('todoLists'), name: v.string(), emoji: v.optional(v.string()) },
  handler: async (ctx, { id, name, emoji }) => {
    await requireVisible(ctx, 'todoLists', id);
    await ctx.db.patch(id, { name: requireName(name), emoji: normalizeEmoji(emoji) });
  },
});

/** Deletes a list with all its to-dos and removes any sidebar pins pointing to it. */
export const remove = authenticatedMutation({
  args: { id: v.id('todoLists') },
  handler: async (ctx, { id }) => {
    const list = await requireVisible(ctx, 'todoLists', id);
    const todos = await getListTodos(ctx, list);
    await Promise.all(todos.map((todo) => ctx.db.delete(todo._id)));
    await ctx.db.delete(id);
    if (list.householdId) {
      await unpinFromHousehold(ctx, list.householdId, id);
    } else {
      const user = await getUser(ctx, ctx.userId);
      if (user) await unpinFromUser(ctx, user, id);
    }
  },
});
