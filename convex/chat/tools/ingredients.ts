import { createTool } from '@convex-dev/agent';
import { z } from 'zod';
import { api } from '../../_generated/api';

export function createIngredientTools() {
  return {
    searchIngredients: createTool({
      description: 'List or search household ingredients by name or category.',
      inputSchema: z.object({
        query: z.string().optional().describe('Optional substring to match against ingredient names or notes'),
        categoryName: z.string().optional().describe('Optional category name filter'),
      }),
      execute: async (ctx, input) => {
        const ingredients = await ctx.runQuery(api.ingredients.getAll, {});
        const query = input.query?.trim().toLowerCase();
        const categoryName = input.categoryName?.trim().toLowerCase();

        const filtered = ingredients.filter((ing) => {
          if (categoryName && !ing.category?.name.toLowerCase().includes(categoryName)) return false;
          if (query) {
            const haystack = `${ing.name} ${ing.notes ?? ''}`.toLowerCase();
            return haystack.includes(query);
          }
          return true;
        });

        return {
          total: filtered.length,
          ingredients: filtered.slice(0, 80).map((ing) => ({
            id: ing._id,
            name: ing.name,
            category: ing.category?.name ?? null,
            defaultUnit: ing.defaultUnit,
            notes: ing.notes,
          })),
        };
      },
    }),

    listCategories: createTool({
      description: 'List household ingredient categories in shopping aisle order.',
      inputSchema: z.object({}),
      execute: async (ctx) => {
        const categories = await ctx.runQuery(api.categories.getAll, {});
        return {
          categories: categories.map((c) => ({
            id: c._id,
            name: c.name,
            emoji: c.emoji,
            description: c.description,
          })),
        };
      },
    }),
  };
}
