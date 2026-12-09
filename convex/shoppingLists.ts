import { authenticatedQuery } from './lib/helpers';
import { listVisible } from './scopes';

/** The user's private items and the household's as one list, with ingredient and category details. */
export const get = authenticatedQuery({
  args: {},
  handler: async (ctx) => {
    const items = await Promise.all(
      (await listVisible(ctx, 'shoppingListItems')).map(async (item) => {
        const ingredient = await ctx.db.get(item.ingredientId);
        const category = ingredient && (await ctx.db.get(ingredient.categoryId));
        return { ...item, userId: item.userId ?? ctx.userId, ingredient, category };
      }),
    );
    return { items };
  },
});
