import { DAY } from '@convex-dev/rate-limiter';
import { v } from 'convex/values';
import { isStorageId } from '@/lib/storage';
import { internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import type { MutationCtx, QueryCtx } from './_generated/server';
import { NotFoundError, ValidationError } from './lib/errors';
import { authenticatedMutation, authenticatedQuery } from './lib/helpers';
import { recordRecipeHistory } from './recipeHistories';
import { listVisible } from './scopes';
import { defaultHouseholdName, ensureUser, getHouseholdId, getUser } from './users';

const INVITE_LIFETIME = 7 * DAY;

/** Loads a category or ingredient of the user's household. Throws "not found" for other households' too. */
export async function requireInHousehold<T extends 'categories' | 'ingredients'>(
  ctx: QueryCtx & { userId: string },
  table: T,
  id: Id<T>,
): Promise<Doc<T>> {
  const doc = (await ctx.db.get(id)) as Doc<T> | null;
  const householdId = await getHouseholdId(ctx);
  if (!doc || !householdId || doc.householdId !== householdId) throw new NotFoundError(table, id);
  return doc;
}

async function getMembers(ctx: Pick<QueryCtx, 'db'>, householdId: Id<'households'>) {
  return await ctx.db
    .query('users')
    .withIndex('by_household', (q) => q.eq('householdId', householdId))
    .collect();
}

/** Loads the household of the signed-in user and checks that they own it. */
async function requireOwnedHousehold(ctx: MutationCtx & { userId: string }) {
  const user = await ensureUser(ctx);
  const household = (await ctx.db.get(user.householdId))!;
  if (household.ownerId !== ctx.userId) throw new ValidationError('Only the owner of the household can do this');
  return household;
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The answers to "share my recipes" and "share my current shopping items", asked when someone joins. */
const shareArgs = { shareRecipes: v.boolean(), shareShopping: v.boolean() };

/**
 * Applies the join answers to the user's things: their private recipes and shopping items, and those of `from`, their
 * previous household, which were theirs alone. Shared things move into `into`; the others become private. For an owner
 * who is still alone, `from` is `into`.
 */
async function bringThings(
  ctx: MutationCtx & { userId: string },
  into: Id<'households'>,
  from: Id<'households'>,
  share: { shareRecipes: boolean; shareShopping: boolean },
) {
  const { userId } = ctx;
  const privateRecipes = share.shareRecipes
    ? await ctx.db
        .query('recipes')
        .withIndex('by_user', (q) => q.eq('userId', userId).eq('householdId', undefined))
        .collect()
    : [];
  const previousRecipes = await ctx.db
    .query('recipes')
    .withIndex('by_household', (q) => q.eq('householdId', from))
    .collect();
  for (const recipe of [...privateRecipes, ...previousRecipes]) {
    await ctx.db.patch(recipe._id, share.shareRecipes ? { householdId: into } : { householdId: undefined, userId });
  }

  const privateItems = share.shareShopping
    ? await ctx.db
        .query('shoppingListItems')
        .withIndex('by_user', (q) => q.eq('userId', userId).eq('householdId', undefined))
        .collect()
    : [];
  const previousItems = await ctx.db
    .query('shoppingListItems')
    .withIndex('by_household', (q) => q.eq('householdId', from))
    .collect();
  // The list never shows an ingredient twice, so one the household already has is dropped
  const onList = new Set(
    share.shareShopping && from !== into
      ? (
          await ctx.db
            .query('shoppingListItems')
            .withIndex('by_household', (q) => q.eq('householdId', into))
            .collect()
        ).map((item) => item.ingredientId)
      : [],
  );
  for (const item of [...privateItems, ...previousItems]) {
    if (onList.has(item.ingredientId)) await ctx.db.delete(item._id);
    else await ctx.db.patch(item._id, share.shareShopping ? { householdId: into } : { householdId: undefined, userId });
  }

  // To-dos aren't asked about: those of the previous household, or of the owner while alone, become private
  const lists = await ctx.db
    .query('todoLists')
    .withIndex('by_household', (q) => q.eq('householdId', from))
    .collect();
  const todos = await ctx.db
    .query('todos')
    .withIndex('by_household_list_and_completedAt', (q) => q.eq('householdId', from))
    .collect();
  for (const row of [...lists, ...todos]) await ctx.db.patch(row._id, { householdId: undefined, userId });
}

/**
 * The signed-in user's household with its members, and the open invite for its owner. `null` before the user's
 * first visit created it.
 */
export const get = authenticatedQuery({
  args: {},
  handler: async (ctx) => {
    const user = await getUser(ctx, ctx.userId);
    if (!user) return null;
    const household = (await ctx.db.get(user.householdId))!;
    const isOwner = household.ownerId === ctx.userId;
    const members = await getMembers(ctx, household._id);
    const invite = isOwner
      ? await ctx.db
          .query('invites')
          .withIndex('by_household', (q) => q.eq('householdId', household._id))
          .first()
      : null;

    return {
      _id: household._id,
      name: household.name,
      isOwner,
      members: members
        .map(({ userId, name, imageUrl }) => ({
          userId,
          name,
          imageUrl,
          isOwner: userId === household.ownerId,
          isMe: userId === ctx.userId,
        }))
        .sort((a, b) => Number(b.isOwner) - Number(a.isOwner) || a.name.localeCompare(b.name)),
      invite: invite && invite.expiresAt > Date.now() ? { token: invite.token, expiresAt: invite.expiresAt } : null,
    };
  },
});

export const rename = authenticatedMutation({
  args: { name: v.string() },
  handler: async (ctx, args) => {
    const household = await requireOwnedHousehold(ctx);
    const name = args.name.trim();
    if (!name) throw new ValidationError('Give the household a name');
    await ctx.db.patch(household._id, { name });
  },
});

/**
 * Creates a new invite link for the household; the previous one stops working. While the owner is alone, it also
 * applies their answers to the join questions, so the joiner finds what the owner chose to share.
 */
export const createInvite = authenticatedMutation({
  args: { ...shareArgs },
  handler: async (ctx, share) => {
    const household = await requireOwnedHousehold(ctx);
    // Only the first link applies them; "New link" mustn't share again what the owner made private since
    const hasInvite = (
      await ctx.db
        .query('invites')
        .withIndex('by_household', (q) => q.eq('householdId', household._id))
        .collect()
    ).some((invite) => invite.expiresAt > Date.now());
    if (!hasInvite && (await getMembers(ctx, household._id)).length === 1) {
      await bringThings(ctx, household._id, household._id, share);
    }
    await deleteInvites(ctx, household._id);
    const token = crypto.randomUUID().replaceAll('-', '');
    await ctx.db.insert('invites', {
      token,
      householdId: household._id,
      expiresAt: Date.now() + INVITE_LIFETIME,
    });
    return token;
  },
});

export const cancelInvite = authenticatedMutation({
  args: {},
  handler: async (ctx) => {
    const household = await requireOwnedHousehold(ctx);
    await deleteInvites(ctx, household._id);
  },
});

async function deleteInvites(ctx: MutationCtx, householdId: Id<'households'>) {
  const invites = await ctx.db
    .query('invites')
    .withIndex('by_household', (q) => q.eq('householdId', householdId))
    .collect();
  await Promise.all(invites.map((invite) => ctx.db.delete(invite._id)));
}

async function findInvite(ctx: Pick<QueryCtx, 'db'>, token: string) {
  const invite = await ctx.db
    .query('invites')
    .withIndex('by_token', (q) => q.eq('token', token))
    .unique();
  return invite && invite.expiresAt > Date.now() ? invite : null;
}

/**
 * What accepting an invite would do, for the accept screen. `status` says why it can't be accepted: the link is
 * used or expired, the user is already a member, or they share a household with others and must leave it first.
 */
export const getInvite = authenticatedQuery({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const invite = await findInvite(ctx, token);
    if (!invite) return { status: 'invalid' as const };
    const household = (await ctx.db.get(invite.householdId))!;
    const owner = (await getUser(ctx, household.ownerId))!;
    const details = { householdName: household.name, ownerName: owner.name };

    const user = await getUser(ctx, ctx.userId);
    if (user?.householdId === household._id) return { status: 'member' as const, ...details };
    if (user && (await getMembers(ctx, user.householdId)).length > 1) return { status: 'busy' as const, ...details };

    const [theirs, mine] = await Promise.all([
      ctx.db
        .query('ingredients')
        .withIndex('by_household', (q) => q.eq('householdId', household._id))
        .collect(),
      user
        ? ctx.db
            .query('ingredients')
            .withIndex('by_household', (q) => q.eq('householdId', user.householdId))
            .collect()
        : [],
    ]);
    const recipes = await listVisible(ctx, 'recipes');
    return {
      status: 'ok' as const,
      ...details,
      recipes: recipes.length,
      newIngredients: mine.filter((ingredient) => !theirs.some((other) => sameName(other.name, ingredient.name)))
        .length,
    };
  },
});

/**
 * Joins the household of the invite. The user's ingredients and categories merge into the household's by name, and
 * their recipes and shopping items point at the household's ingredients afterwards, shared or private as they chose.
 */
export const acceptInvite = authenticatedMutation({
  args: { token: v.string(), ...shareArgs },
  handler: async (ctx, { token, ...share }) => {
    const invite = await findInvite(ctx, token);
    if (!invite) throw new ValidationError('This invite link is used or expired. Ask for a new one.');
    const user = await ensureUser(ctx);
    if (user.householdId === invite.householdId) throw new ValidationError("You're already in this household");
    if ((await getMembers(ctx, user.householdId)).length > 1) {
      throw new ValidationError('Leave your current household before joining another one');
    }

    await mergeKitchen(ctx, user.householdId, invite.householdId);
    await bringThings(ctx, invite.householdId, user.householdId, share);
    await deleteInvites(ctx, user.householdId);
    await ctx.db.delete(user.householdId);
    await ctx.db.patch(user._id, { householdId: invite.householdId });
    await ctx.db.delete(invite._id);
  },
});

/** Leaves the household for a new one of the user's own, with a copy of the household's ingredients. */
export const leave = authenticatedMutation({
  args: {},
  handler: async (ctx) => {
    const user = await ensureUser(ctx);
    const household = (await ctx.db.get(user.householdId))!;
    if (household.ownerId === ctx.userId) {
      throw new ValidationError('Make another member the owner before leaving');
    }
    await splitOff(ctx, user);
  },
});

/** Removes a member, who gets a household of their own as if they had left. */
export const removeMember = authenticatedMutation({
  args: { userId: v.string() },
  handler: async (ctx, args) => {
    const household = await requireOwnedHousehold(ctx);
    const member = await getUser(ctx, args.userId);
    if (!member || member.householdId !== household._id) throw new NotFoundError('users', args.userId);
    if (member.userId === ctx.userId) throw new ValidationError("You can't remove yourself");
    await splitOff(ctx, member);
  },
});

export const transferOwnership = authenticatedMutation({
  args: { userId: v.string() },
  handler: async (ctx, args) => {
    const household = await requireOwnedHousehold(ctx);
    const member = await getUser(ctx, args.userId);
    if (!member || member.householdId !== household._id) throw new NotFoundError('users', args.userId);
    await ctx.db.patch(household._id, { ownerId: member.userId });
    // Invites belong to the owner who made them
    await deleteInvites(ctx, household._id);
  },
});

async function householdKitchen(ctx: MutationCtx, householdId: Id<'households'>) {
  const [categories, ingredients] = await Promise.all([
    ctx.db
      .query('categories')
      .withIndex('by_household_and_order', (q) => q.eq('householdId', householdId))
      .collect(),
    ctx.db
      .query('ingredients')
      .withIndex('by_household', (q) => q.eq('householdId', householdId))
      .collect(),
  ]);
  return { categories, ingredients };
}

/**
 * Moves the categories and ingredients of `from` into `into`. One with the same name as one in `into` is replaced by
 * it everywhere it is used; the others move over, after the household's categories.
 */
async function mergeKitchen(ctx: MutationCtx, from: Id<'households'>, into: Id<'households'>) {
  const source = await householdKitchen(ctx, from);
  const target = await householdKitchen(ctx, into);

  const categoryIds = new Map<Id<'categories'>, Id<'categories'>>();
  let order = Math.max(0, ...target.categories.map((category) => category.order));
  for (const category of source.categories) {
    const match = target.categories.find((other) => sameName(other.name, category.name));
    if (match) {
      categoryIds.set(category._id, match._id);
      await ctx.db.delete(category._id);
    } else {
      order++;
      await ctx.db.patch(category._id, { householdId: into, order });
    }
  }

  for (const ingredient of source.ingredients) {
    const match = target.ingredients.find((other) => sameName(other.name, ingredient.name));
    if (!match) {
      await ctx.db.patch(ingredient._id, {
        householdId: into,
        categoryId: categoryIds.get(ingredient.categoryId) ?? ingredient.categoryId,
      });
      continue;
    }

    for (const table of ['recipeIngredients', 'shoppingListItems'] as const) {
      const uses = await ctx.db
        .query(table)
        .withIndex('by_ingredient', (q) => q.eq('ingredientId', ingredient._id))
        .collect();
      for (const use of uses) await ctx.db.patch(use._id, { ingredientId: match._id });
    }

    await ctx.db.delete(ingredient._id);
  }
}

/**
 * Moves a member into a new household of their own, with a copy of the household's categories, ingredients and
 * recipes. Their private recipes and shopping items point at the copies afterwards; the household's items stay.
 */
async function splitOff(ctx: MutationCtx, member: Doc<'users'>) {
  const source = await householdKitchen(ctx, member.householdId);
  const householdId = await ctx.db.insert('households', {
    name: defaultHouseholdName(member.name),
    ownerId: member.userId,
  });

  const categoryIds = new Map<Id<'categories'>, Id<'categories'>>();
  for (const { _id, _creationTime, ...category } of source.categories) {
    categoryIds.set(_id, await ctx.db.insert('categories', { ...category, householdId }));
  }
  const ingredientIds = new Map<Id<'ingredients'>, Id<'ingredients'>>();
  for (const { _id, _creationTime, ...ingredient } of source.ingredients) {
    ingredientIds.set(
      _id,
      await ctx.db.insert('ingredients', {
        ...ingredient,
        householdId,
        categoryId: categoryIds.get(ingredient.categoryId) ?? ingredient.categoryId,
      }),
    );
  }

  const repoint = async (doc: Doc<'recipeIngredients'> | Doc<'shoppingListItems'>) => {
    const ingredientId = ingredientIds.get(doc.ingredientId);
    if (ingredientId) await ctx.db.patch(doc._id, { ingredientId });
  };
  const householdRecipes = await ctx.db
    .query('recipes')
    .withIndex('by_household', (q) => q.eq('householdId', member.householdId))
    .collect();
  for (const { _id, _creationTime, shareToken, image, ...recipe } of householdRecipes) {
    // A stored image gets its own copy, since deleting a recipe deletes its file
    const recipeId = await ctx.db.insert('recipes', {
      ...recipe,
      image: isStorageId(image) ? undefined : image,
      userId: member.userId,
      householdId,
    });
    if (isStorageId(image)) await ctx.scheduler.runAfter(0, internal.recipes.copyImage, { recipeId, image });
    const rows = await ctx.db
      .query('recipeIngredients')
      .withIndex('by_recipe', (q) => q.eq('recipeId', _id))
      .collect();
    for (const { _id: rowId, _creationTime: rowTime, ...row } of rows) {
      await ctx.db.insert('recipeIngredients', {
        ...row,
        recipeId,
        ingredientId: ingredientIds.get(row.ingredientId) ?? row.ingredientId,
      });
    }
    await recordRecipeHistory(ctx, recipeId, 'created', member.userId);
  }
  const privateRecipes = await ctx.db
    .query('recipes')
    .withIndex('by_user', (q) => q.eq('userId', member.userId).eq('householdId', undefined))
    .collect();
  for (const recipe of privateRecipes) {
    const rows = await ctx.db
      .query('recipeIngredients')
      .withIndex('by_recipe', (q) => q.eq('recipeId', recipe._id))
      .collect();
    for (const row of rows) await repoint(row);
  }
  const privateItems = await ctx.db
    .query('shoppingListItems')
    .withIndex('by_user', (q) => q.eq('userId', member.userId).eq('householdId', undefined))
    .collect();
  for (const item of privateItems) await repoint(item);

  let pinnedTodoLists = member.pinnedTodoLists;
  if (pinnedTodoLists?.length) {
    const lists = await Promise.all(pinnedTodoLists.map((id) => ctx.db.get(id)));
    pinnedTodoLists = lists
      .filter((list): list is Doc<'todoLists'> => list !== null && !list.householdId && list.userId === member.userId)
      .map((list) => list._id);
  }

  await ctx.db.patch(member._id, { householdId, pinnedTodoLists });
}
