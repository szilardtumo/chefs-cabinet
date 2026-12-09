import { v } from 'convex/values';
import { groupBy, pick } from 'es-toolkit';
import { isStorageId } from '@/lib/storage';
import { query } from './_generated/server';
import { authenticatedMutation } from './lib/helpers';
import { requireVisible } from './scopes';

/** Turns on the recipe's share link and returns its token; a recipe that is already shared keeps its token. */
export const share = authenticatedMutation({
  args: { id: v.id('recipes') },
  handler: async (ctx, { id }) => {
    const recipe = await requireVisible(ctx, 'recipes', id);
    if (recipe.shareToken) return recipe.shareToken;
    const shareToken = crypto.randomUUID().replaceAll('-', '');
    await ctx.db.patch(id, { shareToken });
    return shareToken;
  },
});

/** Turns off the share link; the old link stops working, and sharing again makes a new one. */
export const stopSharing = authenticatedMutation({
  args: { id: v.id('recipes') },
  handler: async (ctx, { id }) => {
    await requireVisible(ctx, 'recipes', id);
    await ctx.db.patch(id, { shareToken: undefined });
  },
});

/**
 * The recipe behind a share link, for anyone with the link, signed in or not. Ingredients come as names, since the
 * reader's ingredient library is not the owner's. `null` when the link is off or the recipe was deleted.
 */
export const get = query({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const recipe = await ctx.db
      .query('recipes')
      .withIndex('by_share_token', (q) => q.eq('shareToken', token))
      .unique();
    if (!recipe) return null;

    const rows = await ctx.db
      .query('recipeIngredients')
      .withIndex('by_recipe_and_order', (q) => q.eq('recipeId', recipe._id))
      .collect();
    const ingredients = await Promise.all(
      rows.map(async ({ ingredientId, quantity, unit, notes, group }) => {
        const ingredient = await ctx.db.get(ingredientId);
        return { name: ingredient?.name ?? '', emoji: ingredient?.emoji, quantity, unit, notes, group };
      }),
    );

    return {
      ...pick(recipe, [
        'title',
        'description',
        'image',
        'prepTime',
        'cookingTime',
        'servings',
        'instructions',
        'tags',
        'source',
      ]),
      imageUrl: isStorageId(recipe.image) ? ((await ctx.storage.getUrl(recipe.image)) ?? undefined) : recipe.image,
      ingredientGroups: Object.entries(groupBy(ingredients, (item) => item.group ?? '')).map(([title, items]) => ({
        title,
        ingredients: items,
      })),
    };
  },
});
