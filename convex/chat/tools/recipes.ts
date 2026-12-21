import { createTool } from '@convex-dev/agent';
import { z } from 'zod';
import { api } from '../../_generated/api';
import type { Id } from '../../_generated/dataModel';
import { type ChatToolOutcome, scopeDescription } from '../types';

const ingredientInputSchema = z.object({
  ingredientName: z.string().describe('Base ingredient name, e.g. "egg", "flour", "lemon"'),
  quantity: z.number().optional().describe('Numeric quantity'),
  unit: z.string().optional().describe('Unit such as g, ml, tsp, tbsp, pinch'),
  notes: z.string().optional().describe('Meaningful qualifiers only (e.g. "zest", "to taste", "smoked")'),
  group: z.string().optional().describe('Optional section name, e.g. "Dough" or "Frosting"'),
});

const instructionGroupSchema = z.object({
  title: z.string().optional().describe('Optional section heading for these steps'),
  steps: z.array(z.string()).min(1).describe('Ordered steps in this section'),
});

export function createRecipeTools() {
  return {
    listRecipes: createTool({
      description: 'List or search recipes visible to the user (private and household).',
      inputSchema: z.object({
        query: z.string().optional().describe('Optional search text matched against title, description, or tags'),
        tag: z.string().optional().describe('Optional tag filter'),
        scope: z.enum(['private', 'household']).optional().describe('Optional visibility filter'),
      }),
      execute: async (ctx, input) => {
        const recipes = await ctx.runQuery(api.recipes.getAll, {});
        const query = input.query?.trim().toLowerCase();
        const tag = input.tag?.trim().toLowerCase();

        const filtered = recipes.filter((recipe) => {
          if (input.scope === 'private' && recipe.householdId !== undefined) return false;
          if (input.scope === 'household' && recipe.householdId === undefined) return false;
          if (tag && !recipe.tags.some((t) => t.toLowerCase().includes(tag))) return false;
          if (query) {
            const haystack = [recipe.title, recipe.description, ...recipe.tags].join(' ').toLowerCase();
            return haystack.includes(query);
          }
          return true;
        });

        return {
          total: filtered.length,
          recipes: filtered.map((r) => ({
            id: r._id,
            title: r.title,
            description: r.description,
            prepTime: r.prepTime,
            cookingTime: r.cookingTime,
            servings: r.servings,
            tags: r.tags,
            scope: r.householdId ? ('household' as const) : ('private' as const),
          })),
        };
      },
    }),

    getRecipe: createTool({
      description: 'Get full details of one recipe, including grouped ingredients and step-by-step instructions.',
      inputSchema: z.object({
        recipeId: z.string().describe('The recipe ID returned by listRecipes or from the current page path'),
      }),
      execute: async (ctx, { recipeId }) => {
        const recipe = await ctx.runQuery(api.recipes.getById, { id: recipeId as Id<'recipes'> });
        return {
          id: recipe._id,
          title: recipe.title,
          description: recipe.description,
          prepTime: recipe.prepTime,
          cookingTime: recipe.cookingTime,
          servings: recipe.servings,
          tags: recipe.tags,
          source: recipe.source,
          scope: recipe.householdId ? ('household' as const) : ('private' as const),
          ingredientGroups: recipe.ingredientGroups.map((group) => ({
            title: group.title || undefined,
            ingredients: group.ingredients.map((item) => ({
              ingredientId: item.ingredientId,
              name: item.ingredient?.name ?? 'Unknown ingredient',
              quantity: item.quantity,
              unit: item.unit,
              notes: item.notes,
            })),
          })),
          instructions: recipe.instructions,
        };
      },
    }),

    createRecipe: createTool({
      description:
        'Create a new recipe in the cookbook. Matches existing household ingredients by name or creates missing ones.',
      inputSchema: z.object({
        title: z.string().describe('Recipe title'),
        description: z.string().describe('Short description of the dish'),
        prepTime: z.number().optional().describe('Prep time in minutes'),
        cookingTime: z.number().optional().describe('Cooking time in minutes'),
        servings: z.number().int().optional().describe('Number of servings'),
        tags: z.array(z.string()).default([]).describe('Tags/categories'),
        source: z.string().optional().describe('Optional source URL or attribution'),
        scope: z.enum(['private', 'household']).optional().describe(scopeDescription),
        ingredients: z.array(ingredientInputSchema).describe('Recipe ingredients'),
        instructions: z.array(instructionGroupSchema).min(1).describe('Recipe instruction sections'),
      }),
      execute: async (ctx, input): Promise<ChatToolOutcome & { recipeId: string }> => {
        const existingIngredients = await ctx.runQuery(api.ingredients.getAll, {});
        const byName = new Map(existingIngredients.map((i) => [i.name.toLowerCase().trim(), i._id]));

        const mappedIngredients = input.ingredients.map((item) => {
          const matchedId = byName.get(item.ingredientName.toLowerCase().trim());
          return {
            quantity: item.quantity,
            unit: item.unit,
            notes: item.notes,
            group: item.group,
            ...(matchedId ? { ingredientId: matchedId } : { newIngredientName: item.ingredientName.trim() }),
          };
        });

        const id = await ctx.runAction(api.recipes.create, {
          title: input.title,
          description: input.description,
          prepTime: input.prepTime,
          cookingTime: input.cookingTime,
          servings: input.servings,
          tags: input.tags,
          source: input.source,
          scope: input.scope,
          instructions: input.instructions,
          ingredients: mappedIngredients,
          aiPrompt: `Created via AI chat: ${input.title}`,
        });

        return {
          recipeId: id,
          summary: `Created recipe "${input.title}"`,
          link: { path: `/recipes/${id}`, label: input.title },
          undo: { type: 'recipe', id },
        };
      },
    }),

    updateRecipe: createTool({
      description:
        'Update an existing recipe. Preserves any fields not provided and records a history entry automatically.',
      inputSchema: z.object({
        recipeId: z.string().describe('ID of the recipe to update'),
        changeReason: z.string().describe('Short summary of what changed, saved in recipe history'),
        title: z.string().optional(),
        description: z.string().optional(),
        prepTime: z.number().optional(),
        cookingTime: z.number().optional(),
        servings: z.number().int().optional(),
        tags: z.array(z.string()).optional(),
        source: z.string().optional(),
        ingredients: z
          .array(ingredientInputSchema)
          .optional()
          .describe('Full replacement ingredient list when ingredients changed; omit to keep existing ingredients'),
        instructions: z
          .array(instructionGroupSchema)
          .optional()
          .describe('Full replacement instructions when steps changed; omit to keep existing instructions'),
      }),
      execute: async (ctx, input): Promise<ChatToolOutcome & { recipeId: string }> => {
        const recipeId = input.recipeId as Id<'recipes'>;
        const current = await ctx.runQuery(api.recipes.getById, { id: recipeId });

        let mappedIngredients: Array<{
          ingredientId?: Id<'ingredients'>;
          newIngredientName?: string;
          quantity?: number;
          unit?: string;
          notes?: string;
          group?: string;
        }>;

        if (input.ingredients) {
          const existingIngredients = await ctx.runQuery(api.ingredients.getAll, {});
          const byName = new Map(existingIngredients.map((i) => [i.name.toLowerCase().trim(), i._id]));
          mappedIngredients = input.ingredients.map((item) => {
            const matchedId = byName.get(item.ingredientName.toLowerCase().trim());
            return {
              quantity: item.quantity,
              unit: item.unit,
              notes: item.notes,
              group: item.group,
              ...(matchedId ? { ingredientId: matchedId } : { newIngredientName: item.ingredientName.trim() }),
            };
          });
        } else {
          mappedIngredients = current.ingredientGroups.flatMap((group) =>
            group.ingredients.map((item) => ({
              ingredientId: item.ingredientId,
              quantity: item.quantity,
              unit: item.unit,
              notes: item.notes,
              group: group.title || undefined,
            })),
          );
        }

        const nextTitle = input.title ?? current.title;
        await ctx.runAction(api.recipes.update, {
          id: recipeId,
          title: nextTitle,
          description: input.description ?? current.description,
          image: current.image,
          prepTime: input.prepTime ?? current.prepTime,
          cookingTime: input.cookingTime ?? current.cookingTime,
          servings: input.servings ?? current.servings,
          tags: input.tags ?? current.tags,
          source: input.source ?? current.source,
          instructions: input.instructions ?? current.instructions,
          ingredients: mappedIngredients,
          aiPrompt: input.changeReason,
        });

        return {
          recipeId,
          summary: `Updated recipe "${nextTitle}": ${input.changeReason}`,
          link: { path: `/recipes/${recipeId}`, label: nextTitle },
        };
      },
    }),

    importRecipeFromUrl: createTool({
      description: 'Import a recipe from a URL or pasted recipe instructions using the AI recipe importer.',
      inputSchema: z.object({
        prompt: z.string().describe('The URL and/or instructions describing the recipe to import'),
      }),
      execute: async (ctx, { prompt }): Promise<ChatToolOutcome> => {
        await ctx.runAction(api.recipesAi.importRecipe, { prompt, images: [] });
        return {
          summary: 'Imported recipe into your cookbook',
          link: { path: '/recipes', label: 'Open recipes' },
        };
      },
    }),

    deleteRecipe: createTool({
      description: 'Permanently delete a recipe and its history. Always confirm with the user first.',
      needsApproval: true,
      inputSchema: z.object({
        recipeId: z.string().describe('ID of the recipe to delete'),
        title: z.string().describe('Title of the recipe being deleted, shown in the confirmation prompt'),
      }),
      execute: async (ctx, { recipeId, title }): Promise<ChatToolOutcome> => {
        await ctx.runMutation(api.recipes.remove, { id: recipeId as Id<'recipes'> });
        return {
          summary: `Deleted recipe "${title}"`,
          link: { path: '/recipes', label: 'Recipes' },
        };
      },
    }),
  };
}
