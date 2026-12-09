import type { Infer } from 'convex/values';
import { sortBy } from 'es-toolkit';
import type { Doc, Id } from './_generated/dataModel';
import type { MutationCtx, QueryCtx } from './_generated/server';
import { NotFoundError, ValidationError } from './lib/errors';
import type { scope } from './schema';
import { ensureUser, getHouseholdId } from './users';

export type Scope = Infer<typeof scope>;
type ScopeKind = keyof NonNullable<Doc<'users'>['defaultScopes']>;

export const DEFAULT_SCOPES: Record<ScopeKind, Scope> = {
  recipe: 'household',
  shoppingItem: 'household',
  todo: 'private',
  todoList: 'private',
};

type ScopedTable = 'recipes' | 'shoppingListItems' | 'todoLists' | 'todos';
type AuthedQueryCtx = QueryCtx & { userId: string };
type AuthedMutationCtx = MutationCtx & { userId: string };

export function isVisible(
  row: { userId?: string; householdId?: Id<'households'> },
  userId: string,
  householdId: Id<'households'> | null,
) {
  return row.householdId ? row.householdId === householdId : row.userId === userId;
}

/** Loads a row the user can see. Throws "not found" for any other, so ids reveal nothing. */
export async function requireVisible<T extends ScopedTable>(ctx: AuthedQueryCtx, table: T, id: Id<T>) {
  const doc = (await ctx.db.get(id)) as Doc<ScopedTable> | null;
  if (!doc || !isVisible(doc, ctx.userId, await getHouseholdId(ctx))) throw new NotFoundError(table, id);
  return doc as unknown as Doc<T>;
}

/** The user's private rows and their household's, oldest first. */
export async function listVisible<T extends Exclude<ScopedTable, 'todos'>>(ctx: AuthedQueryCtx, table: T) {
  const householdId = await getHouseholdId(ctx);
  // The tables share both indexes, which TypeScript can't see through the union
  const query = () => ctx.db.query(table as 'recipes');
  const mine = await query()
    .withIndex('by_user', (q) => q.eq('userId', ctx.userId).eq('householdId', undefined))
    .collect();
  const shared = householdId
    ? await query()
        .withIndex('by_household', (q) => q.eq('householdId', householdId))
        .collect()
    : [];
  return sortBy([...mine, ...shared], [(row) => row._creationTime]) as unknown as Doc<T>[];
}

/** Whether a new thing of this kind goes to the household, from the picked scope or the user's default. */
export async function isHouseholdScope(ctx: AuthedMutationCtx, kind: ScopeKind, picked?: Scope) {
  const user = await ensureUser(ctx);
  const scope = picked ?? user.defaultScopes?.[kind] ?? DEFAULT_SCOPES[kind];
  return { user, isHousehold: scope === 'household' };
}

/** Only who added a household thing may make it private, so nobody can hide another member's thing. */
export function requireMayMakePrivate(ctx: { userId: string }, addedBy: string | undefined) {
  if (addedBy !== ctx.userId) throw new ValidationError('Only the member who added it can make it private');
}

export async function setScope<T extends ScopedTable>(ctx: AuthedMutationCtx, table: T, id: Id<T>, scope: Scope) {
  const doc = await requireVisible(ctx, table, id);
  if (scope === 'private') requireMayMakePrivate(ctx, doc.userId);
  const householdId = scope === 'household' ? (await ensureUser(ctx)).householdId : undefined;
  await ctx.db.patch(id as Id<ScopedTable>, { householdId });
  return householdId;
}
