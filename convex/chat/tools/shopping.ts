import { createTool } from '@convex-dev/agent';
import { z } from 'zod';
import { api } from '../../_generated/api';
import type { Id } from '../../_generated/dataModel';
import { type ChatToolOutcome, scopeDescription } from '../types';

export function createShoppingTools() {
  return {
    getShoppingList: createTool({
      description: 'Read all items currently on the shopping list (private and household), grouped by status.',
      inputSchema: z.object({}),
      execute: async (ctx) => {
        const { items } = await ctx.runQuery(api.shoppingLists.get, {});
        const format = (item: (typeof items)[number]) => ({
          id: item._id,
          ingredientId: item.ingredientId,
          name: item.ingredient?.name ?? 'Unknown ingredient',
          category: item.category?.name ?? null,
          notes: item.notes,
          checked: item.checked,
          skipped: item.skipped,
          scope: item.householdId ? ('household' as const) : ('private' as const),
          recipeId: item.recipeId,
        });

        const formatted = items.map(format);
        return {
          unchecked: formatted.filter((i) => !i.checked && !i.skipped),
          checked: formatted.filter((i) => i.checked),
          skipped: formatted.filter((i) => i.skipped && !i.checked),
        };
      },
    }),

    addToShoppingList: createTool({
      description:
        'Add one or more ingredients to the shopping list. Matches existing ingredients automatically or creates new ones.',
      inputSchema: z.object({
        scope: z.enum(['private', 'household']).optional().describe(scopeDescription),
        items: z
          .array(
            z.object({
              name: z.string().describe('Base ingredient name, e.g. "milk", "eggs", "avocado"'),
              ingredientId: z.string().optional().describe('Optional existing ingredient ID if already known'),
              notes: z.string().optional().describe('Optional quantity or qualifier, e.g. "2 l", "ripe"'),
            }),
          )
          .min(1),
      }),
      execute: async (ctx, input): Promise<ChatToolOutcome & { addedIds: string[]; skippedCount: number }> => {
        const existing = await ctx.runQuery(api.ingredients.getAll, {});
        const byId = new Map(existing.map((i) => [String(i._id), i]));
        const byName = new Map(existing.map((i) => [i.name.toLowerCase().trim(), i]));

        const resolved = input.items.map((item) => {
          const matched =
            (item.ingredientId ? byId.get(item.ingredientId) : undefined) ?? byName.get(item.name.toLowerCase().trim());
          return {
            ingredientId: matched?._id,
            displayName: matched?.name ?? item.name.trim(),
            newName: matched ? undefined : item.name.trim(),
            notes: item.notes,
          };
        });

        const newNames = resolved.flatMap((r) => (r.newName ? [r.newName] : []));
        const createdIds =
          newNames.length > 0 ? await ctx.runAction(api.ingredients.quickCreate, { names: newNames }) : [];

        const addedIds: Id<'shoppingListItems'>[] = [];
        const addedLabels: string[] = [];
        let skippedCount = 0;

        for (const item of resolved) {
          const ingredientId = item.ingredientId ?? createdIds.shift();
          if (!ingredientId) continue;
          const id = await ctx.runMutation(api.shoppingListItems.add, {
            ingredientId,
            notes: item.notes,
            scope: input.scope,
          });
          if (id) {
            addedIds.push(id);
            addedLabels.push(item.notes ? `${item.displayName} (${item.notes})` : item.displayName);
          } else {
            skippedCount++;
          }
        }

        const summary =
          addedLabels.length > 0
            ? `Added to shopping list: ${addedLabels.join(', ')}${skippedCount > 0 ? ` (${skippedCount} already on list)` : ''}`
            : 'All requested items were already on the shopping list';

        return {
          addedIds,
          skippedCount,
          summary,
          link: { path: '/shopping', label: 'Shopping list' },
          undo: addedIds.length > 0 ? { type: 'shoppingItems', ids: addedIds } : undefined,
        };
      },
    }),

    addRecipeIngredientsToShoppingList: createTool({
      description: 'Add all ingredients of a recipe to the shopping list (items already on the list are skipped).',
      inputSchema: z.object({
        recipeId: z.string().describe('Recipe ID'),
        scope: z.enum(['private', 'household']).optional().describe(scopeDescription),
      }),
      execute: async (ctx, input): Promise<ChatToolOutcome & { addedIds: string[] }> => {
        const recipeId = input.recipeId as Id<'recipes'>;
        const recipe = await ctx.runQuery(api.recipes.getById, { id: recipeId });
        const ids = await ctx.runMutation(api.shoppingListItems.addFromRecipe, {
          recipeId,
          scope: input.scope,
        });

        return {
          addedIds: ids,
          summary:
            ids.length > 0
              ? `Added ${ids.length} ingredient${ids.length === 1 ? '' : 's'} of "${recipe.title}" to the shopping list`
              : `All ingredients of "${recipe.title}" are already on the shopping list`,
          link: { path: '/shopping', label: 'Shopping list' },
          undo: ids.length > 0 ? { type: 'shoppingItems', ids } : undefined,
        };
      },
    }),

    toggleShoppingItem: createTool({
      description: 'Check/uncheck or skip/unskip a shopping list item.',
      inputSchema: z.object({
        itemId: z.string().describe('Shopping list item ID from getShoppingList'),
        action: z.enum(['checked', 'skipped']).default('checked'),
      }),
      execute: async (ctx, input): Promise<ChatToolOutcome> => {
        const { items } = await ctx.runQuery(api.shoppingLists.get, {});
        const current = items.find((item) => item._id === input.itemId);
        const id = input.itemId as Id<'shoppingListItems'>;

        if (input.action === 'checked') {
          await ctx.runMutation(api.shoppingListItems.toggleChecked, { id });
        } else {
          await ctx.runMutation(api.shoppingListItems.toggleSkipped, { id });
        }

        const name = current?.ingredient?.name ?? 'item';
        const verb =
          input.action === 'checked'
            ? current?.checked
              ? 'Unchecked'
              : 'Checked off'
            : current?.skipped
              ? 'Unskipped'
              : 'Skipped';

        return {
          summary: `${verb} ${name} on the shopping list`,
          link: { path: '/shopping', label: 'Shopping list' },
          undo: { type: 'shoppingItemToggle', id, action: input.action },
        };
      },
    }),

    updateShoppingItem: createTool({
      description: 'Update notes or sharing scope of a shopping list item.',
      inputSchema: z.object({
        itemId: z.string().describe('Shopping list item ID from getShoppingList'),
        notes: z.string().optional().describe('Updated notes/quantity'),
        scope: z.enum(['private', 'household']).optional().describe('Optional new scope'),
      }),
      execute: async (ctx, input): Promise<ChatToolOutcome> => {
        const { items } = await ctx.runQuery(api.shoppingLists.get, {});
        const current = items.find((item) => item._id === input.itemId);
        const id = input.itemId as Id<'shoppingListItems'>;

        if (input.notes !== undefined) {
          await ctx.runMutation(api.shoppingListItems.update, { id, notes: input.notes });
        }
        if (input.scope !== undefined) {
          await ctx.runMutation(api.shoppingListItems.setScope, { id, scope: input.scope });
        }

        const name = current?.ingredient?.name ?? 'item';
        return {
          summary: `Updated ${name} on the shopping list`,
          link: { path: '/shopping', label: 'Shopping list' },
          undo:
            input.notes !== undefined && current
              ? { type: 'shoppingItemUpdate', id, notes: current.notes, checked: current.checked }
              : undefined,
        };
      },
    }),

    clearCheckedShoppingItems: createTool({
      description: 'Remove all checked items from the shopping list. Always confirm with the user first.',
      needsApproval: true,
      inputSchema: z.object({
        checkedCount: z.number().int().optional().describe('Approximate number of checked items to clear'),
      }),
      execute: async (ctx): Promise<ChatToolOutcome & { removedCount: number }> => {
        const removedCount = await ctx.runMutation(api.shoppingListItems.removeChecked, {});
        return {
          removedCount,
          summary: `Cleared ${removedCount} checked item${removedCount === 1 ? '' : 's'} from the shopping list`,
          link: { path: '/shopping', label: 'Shopping list' },
        };
      },
    }),
  };
}
