import { v } from 'convex/values';
import { z } from 'zod';
import { api } from '../_generated/api';
import type { Id } from '../_generated/dataModel';
import type { ActionCtx } from '../_generated/server';
import { defineVoiceAction } from './types';

const scope = z
  .enum(['private', 'household'])
  .nullable()
  .describe(
    'Only when the user names who it is for: "private" for "my private list", "only for me"; "household" for "for the household", "for everyone". Otherwise null',
  );

/** Undo for both shopping actions: removes the items they added. */
export const shoppingItemsUndo = {
  validator: v.object({ type: v.literal('shoppingItems'), ids: v.array(v.id('shoppingListItems')) }),
  run: async (ctx: ActionCtx, { ids }: { ids: Id<'shoppingListItems'>[] }) => {
    await Promise.all(ids.map((id) => ctx.runMutation(api.shoppingListItems.remove, { id })));
  },
};

export const addToShoppingList = defineVoiceAction({
  needs: ['ingredients'],
  instructions: 'Add items to the shopping list.',
  schema: z.object({
    scope,
    items: z
      .array(
        z.object({
          ingredientId: z
            .string()
            .nullable()
            .describe('ID from INGREDIENTS of the matching ingredient, or null when none matches'),
          newIngredientName: z
            .string()
            .optional()
            .describe('Only when ingredientId is null: the base name of the new ingredient'),
          notes: z.string().optional().describe('Quantity or qualifier the user said, e.g. "2 l", "ripe"'),
        }),
      )
      .describe('Items to add to the shopping list'),
  }),
  run: async (output, { ctx, library, report, attempt }) => {
    // Ids the model made up count as no match, so the item is created from its name, if it has one
    const items = output.items
      .map((item) => ({
        ...item,
        ingredientId: library.ingredients.find((i) => i._id === item.ingredientId)?._id ?? null,
      }))
      .filter((item) => item.ingredientId || item.newIngredientName);
    if (items.length === 0) return;

    await attempt('Could not add the items to the shopping list', async () => {
      const newNames = items.flatMap((item) => (item.ingredientId ? [] : [item.newIngredientName ?? '']));
      const newIds = newNames.length > 0 ? await ctx.runAction(api.ingredients.quickCreate, { names: newNames }) : [];
      const ids: Id<'shoppingListItems'>[] = [];
      try {
        for (const item of items) {
          const ingredientId = item.ingredientId ?? newIds.shift();
          if (!ingredientId) continue;
          const id = await ctx.runMutation(api.shoppingListItems.add, {
            ingredientId,
            notes: item.notes,
            scope: output.scope ?? undefined,
          });
          // `null` when it was already on the list
          if (id) ids.push(id);
        }
      } catch (error) {
        // The items added before the failure stay on the list, so they get their own line with Undo
        if (ids.length > 0) {
          report({
            message: `Added only ${ids.length} of ${items.length} items to the shopping list`,
            undo: { type: 'shoppingItems', ids },
          });
        }
        throw error;
      }

      const names = items.map((item) => {
        const name = library.ingredients.find((i) => i._id === item.ingredientId)?.name ?? item.newIngredientName;
        return item.notes ? `${name} (${item.notes})` : name;
      });
      return { message: `Added to the shopping list: ${names.join(', ')}`, undo: { type: 'shoppingItems', ids } };
    });
  },
});

export const addRecipeIngredients = defineVoiceAction({
  needs: ['recipes'],
  instructions: 'Add all ingredients of a recipe to the shopping list.',
  schema: z.object({
    scope,
    recipeIds: z
      .array(z.string())
      .describe('IDs from RECIPES of the recipes whose ingredients should all go on the shopping list'),
  }),
  run: async (output, { ctx, library, attempt }) => {
    for (const recipe of library.recipes.filter((r) => output.recipeIds.includes(r._id))) {
      await attempt(`Could not add the ingredients of ${recipe.title}`, async () => {
        const ids = await ctx.runMutation(api.shoppingListItems.addFromRecipe, {
          recipeId: recipe._id,
          scope: output.scope ?? undefined,
        });
        return {
          message: `Added ${ids.length} ingredients of ${recipe.title} to the shopping list`,
          undo: { type: 'shoppingItems', ids },
        };
      });
    }
  },
});
