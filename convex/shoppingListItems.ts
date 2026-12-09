import { v } from 'convex/values';
import { increaseUsageScore } from '@/lib/usage-score';
import type { Doc, Id } from './_generated/dataModel';
import type { MutationCtx } from './_generated/server';
import { requireInHousehold } from './households';
import type { Ingredient } from './ingredients';
import { authenticatedMutation } from './lib/helpers';
import { scope } from './schema';
import {
  isHouseholdScope,
  listVisible,
  requireMayMakePrivate,
  requireVisible,
  type Scope,
  setScope as setRowScope,
} from './scopes';

export type ShoppingListItem = Doc<'shoppingListItems'>;
export type ShoppingListItemWithIngredient = ShoppingListItem & {
  ingredient: Ingredient | null;
};

/** Adds ingredients as items of the picked scope, skipping those the user can already see. */
async function addItems(
  ctx: MutationCtx & { userId: string },
  picked: Scope | undefined,
  items: { ingredientId: Id<'ingredients'>; recipeId?: Id<'recipes'>; notes?: string }[],
) {
  const { user, isHousehold } = await isHouseholdScope(ctx, 'shoppingItem', picked);
  const visible = await listVisible(ctx, 'shoppingListItems');
  const seen = new Set(visible.map((item) => item.ingredientId));
  let order = Math.max(0, ...visible.map((item) => item.order));

  const ids: Id<'shoppingListItems'>[] = [];
  for (const item of items) {
    await requireInHousehold(ctx, 'ingredients', item.ingredientId);
    if (seen.has(item.ingredientId)) continue;
    seen.add(item.ingredientId);
    ids.push(
      await ctx.db.insert('shoppingListItems', {
        ...item,
        userId: ctx.userId,
        householdId: isHousehold ? user.householdId : undefined,
        checked: false,
        skipped: false,
        order: ++order,
      }),
    );
  }
  return ids;
}

/**
 * Adds an ingredient to the shopping list, as a household or a private item.
 *
 * @returns The ID of the created item, or `null` when the user already sees the ingredient on their list.
 */
export const add = authenticatedMutation({
  args: {
    ingredientId: v.id('ingredients'),
    recipeId: v.optional(v.id('recipes')),
    notes: v.optional(v.string()),
    scope: v.optional(scope),
  },
  handler: async (ctx, { scope, ...item }) => {
    if (item.recipeId) await requireVisible(ctx, 'recipes', item.recipeId);
    const [id] = await addItems(ctx, scope, [item]);
    return id ?? null;
  },
});

/**
 * Adds all ingredients of a recipe to the shopping list.
 *
 * @returns The IDs of the created items; ingredients already on the list, or listed twice in the recipe, are skipped.
 */
export const addFromRecipe = authenticatedMutation({
  args: { recipeId: v.id('recipes'), scope: v.optional(scope) },
  handler: async (ctx, { recipeId, scope }) => {
    await requireVisible(ctx, 'recipes', recipeId);
    const recipeIngredients = await ctx.db
      .query('recipeIngredients')
      .withIndex('by_recipe_and_order', (q) => q.eq('recipeId', recipeId))
      .collect();
    return await addItems(
      ctx,
      scope,
      recipeIngredients.map((ri) => ({ recipeId, ingredientId: ri.ingredientId, notes: `${ri.quantity} ${ri.unit}` })),
    );
  },
});

export const toggleChecked = authenticatedMutation({
  args: { id: v.id('shoppingListItems') },
  handler: async (ctx, args) => {
    const item = await requireVisible(ctx, 'shoppingListItems', args.id);
    await ctx.db.patch(args.id, { checked: !item.checked, skipped: false });
    return args.id;
  },
});

export const toggleSkipped = authenticatedMutation({
  args: { id: v.id('shoppingListItems') },
  handler: async (ctx, args) => {
    const item = await requireVisible(ctx, 'shoppingListItems', args.id);
    await ctx.db.patch(args.id, { skipped: !item.skipped });
    return args.id;
  },
});

export const update = authenticatedMutation({
  args: {
    id: v.id('shoppingListItems'),
    notes: v.optional(v.string()),
    checked: v.optional(v.boolean()),
  },
  handler: async (ctx, { id, ...updates }) => {
    await requireVisible(ctx, 'shoppingListItems', id);
    await ctx.db.patch(id, updates);
    return id;
  },
});

export const remove = authenticatedMutation({
  args: { id: v.id('shoppingListItems') },
  handler: async (ctx, args) => {
    await requireVisible(ctx, 'shoppingListItems', args.id);
    await ctx.db.delete(args.id);
    return args.id;
  },
});

/**
 * Shares an item with the household or makes it private. When the user already has the ingredient there, the item is
 * dropped instead, since the list never shows an ingredient twice.
 */
export const setScope = authenticatedMutation({
  args: { id: v.id('shoppingListItems'), scope },
  handler: async (ctx, { id, scope }) => {
    const item = await requireVisible(ctx, 'shoppingListItems', id);
    if (scope === 'private') requireMayMakePrivate(ctx, item.userId);
    const twin = (await listVisible(ctx, 'shoppingListItems')).some(
      (other) =>
        other._id !== id && other.ingredientId === item.ingredientId && !other.householdId === (scope === 'private'),
    );
    if (twin) await ctx.db.delete(id);
    else await setRowScope(ctx, 'shoppingListItems', id, scope);
  },
});

/**
 * Removes the checked household items and the user's checked private items, and counts each purchase in the
 * ingredient's usage score. Other members' private items stay.
 *
 * @returns The number of items removed.
 */
export const removeChecked = authenticatedMutation({
  args: {},
  handler: async (ctx) => {
    const checkedItems = (await listVisible(ctx, 'shoppingListItems')).filter((item) => item.checked);
    for (const item of checkedItems) {
      const ingredient = await ctx.db.get(item.ingredientId);
      if (ingredient) {
        await ctx.db.patch(item.ingredientId, increaseUsageScore(ingredient.usageScore, ingredient.lastUsageAt));
      }
      await ctx.db.delete(item._id);
    }
    return checkedItems.length;
  },
});

/** Removes an ingredient from the list wherever the user sees it. */
export const removeByIngredient = authenticatedMutation({
  args: { ingredientId: v.id('ingredients') },
  handler: async (ctx, args) => {
    const items = (await listVisible(ctx, 'shoppingListItems')).filter(
      (item) => item.ingredientId === args.ingredientId,
    );
    for (const item of items) await ctx.db.delete(item._id);
    return items.length;
  },
});
