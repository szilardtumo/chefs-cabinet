import { v } from 'convex/values';
import { literals } from 'convex-helpers/validators';
import type { Doc, Id } from './_generated/dataModel';
import type { MutationCtx, QueryCtx } from './_generated/server';
import { internalQuery } from './_generated/server';
import { ValidationError } from './lib/errors';
import { authenticatedMutation, authenticatedQuery } from './lib/helpers';
import { scope } from './schema';
import { DEFAULT_SCOPES } from './scopes';

export function defaultHouseholdName(userName: string) {
  return `${userName.split(' ')[0]}'s household`;
}

type AuthedQueryCtx = QueryCtx & { userId: string };
type AuthedMutationCtx = MutationCtx & { userId: string };

export async function getUser(ctx: Pick<QueryCtx, 'db'>, userId: string) {
  return await ctx.db
    .query('users')
    .withIndex('by_user', (q) => q.eq('userId', userId))
    .unique();
}

/**
 * The household of the signed-in user, or `null` before their first visit created it. Queries show nothing then;
 * the `sync` mutation the app runs on load creates it a moment later.
 */
export async function getHouseholdId(ctx: AuthedQueryCtx): Promise<Id<'households'> | null> {
  return (await getUser(ctx, ctx.userId))?.householdId ?? null;
}

/** The household of the signed-in user, created on their first write if `sync` hasn't run yet. */
export async function requireHouseholdId(ctx: AuthedMutationCtx) {
  return (await ensureUser(ctx)).householdId;
}

/**
 * Loads the signed-in user, creating them with a household of their own on their first visit, and keeps the name and
 * picture in step with Clerk. A new household takes over the categories and ingredients the user had before
 * households existed.
 */
export async function ensureUser(ctx: AuthedMutationCtx): Promise<Doc<'users'>> {
  const identity = await ctx.auth.getUserIdentity();
  const user = await getUser(ctx, ctx.userId);
  // A token without the profile claims keeps what is stored
  const profile = {
    name: identity?.name ?? identity?.nickname ?? user?.name ?? 'Someone',
    imageUrl: identity?.pictureUrl ?? user?.imageUrl,
  };

  if (user) {
    if (user.name !== profile.name || user.imageUrl !== profile.imageUrl) {
      await ctx.db.patch(user._id, profile);
    }
    return { ...user, ...profile };
  }

  const householdId = await ctx.db.insert('households', {
    name: defaultHouseholdName(profile.name),
    ownerId: ctx.userId,
  });
  for (const table of ['categories', 'ingredients'] as const) {
    const legacy = await ctx.db
      .query(table)
      .withIndex('by_user', (q) => q.eq('userId', ctx.userId))
      .collect();
    for (const doc of legacy) {
      await ctx.db.patch(doc._id, { householdId, userId: undefined });
    }
  }
  const id = await ctx.db.insert('users', { userId: ctx.userId, ...profile, householdId });
  return (await ctx.db.get(id))!;
}

/** Creates the user and their household on their first visit, and copies name and picture changes from Clerk. */
export const sync = authenticatedMutation({
  args: {},
  handler: async (ctx) => {
    await ensureUser(ctx);
  },
});

/** The signed-in user's settings, with the defaults filled in. */
export const getSettings = authenticatedQuery({
  args: {},
  handler: async (ctx) => {
    const user = await getUser(ctx, ctx.userId);
    return {
      defaultScopes: { ...DEFAULT_SCOPES, ...user?.defaultScopes },
      weeklyReadingGoal: user?.weeklyReadingGoal,
      aiEnabled: user?.aiEnabled === true,
    };
  },
});

export const setDefaultScope = authenticatedMutation({
  args: { kind: literals('recipe', 'shoppingItem', 'todo', 'todoList'), scope },
  handler: async (ctx, { kind, scope }) => {
    const user = await ensureUser(ctx);
    await ctx.db.patch(user._id, { defaultScopes: { ...user.defaultScopes, [kind]: scope } });
  },
});

/** Sets how many days a week the user means to read; none clears the goal. */
export const setWeeklyReadingGoal = authenticatedMutation({
  args: { days: v.optional(v.number()) },
  handler: async (ctx, { days }) => {
    if (days !== undefined && !(Number.isInteger(days) && days >= 1 && days <= 7)) {
      throw new ValidationError('A weekly goal is 1 to 7 days');
    }
    const user = await ensureUser(ctx);
    await ctx.db.patch(user._id, { weeklyReadingGoal: days });
  },
});

export const isAiEnabled = internalQuery({
  args: { userId: v.string() },
  handler: async (ctx, { userId }) => (await getUser(ctx, userId))?.aiEnabled === true,
});
