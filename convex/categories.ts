import { v } from 'convex/values';
import { requireInHousehold } from './households';
import { InvalidOperationError } from './lib/errors';
import { authenticatedMutation, authenticatedQuery } from './lib/helpers';
import { getHouseholdId, requireHouseholdId } from './users';

/**
 * Retrieves all categories for the currently authenticated user.
 *
 * @returns A promise that resolves to an array of categories belonging to the user.
 */
export const getAll = authenticatedQuery({
  args: {},
  handler: async (ctx) => {
    const householdId = await getHouseholdId(ctx);
    if (!householdId) return [];
    return await ctx.db
      .query('categories')
      .withIndex('by_household_and_order', (q) => q.eq('householdId', householdId))
      .order('asc')
      .collect();
  },
});

/**
 * Retrieves a single category by ID for the currently authenticated user.
 *
 * @param args - The arguments object containing the category ID.
 * @param args.id - The ID of the category to retrieve.
 *
 * @returns A promise that resolves to the category object.
 */
export const getById = authenticatedQuery({
  args: { id: v.id('categories') },
  handler: async (ctx, args) => {
    return await requireInHousehold(ctx, 'categories', args.id);
  },
});

/**
 * Creates a new category for the currently authenticated user.
 *
 * @param args - The arguments object containing the category details.
 *
 * @returns A promise that resolves to the ID of the created category.
 */
export const create = authenticatedMutation({
  args: {
    name: v.string(),
    description: v.optional(v.string()),
    emoji: v.optional(v.string()),
    color: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const householdId = await requireHouseholdId(ctx);
    const categories = await ctx.db
      .query('categories')
      .withIndex('by_household_and_order', (q) => q.eq('householdId', householdId))
      .collect();

    const maxOrder = categories.reduce((max, cat) => Math.max(max, cat.order), 0);

    const categoryId = await ctx.db.insert('categories', {
      ...args,
      householdId,
      order: maxOrder + 1,
    });

    return categoryId;
  },
});

/**
 * Updates a category for the currently authenticated user.
 *
 * @param args - The arguments object containing the category details.
 * @param args.id - The ID of the category to update.
 *
 * @returns A promise that resolves to the ID of the updated category.
 */
export const update = authenticatedMutation({
  args: {
    id: v.id('categories'),
    name: v.optional(v.string()),
    description: v.optional(v.string()),
    emoji: v.optional(v.string()),
    color: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireInHousehold(ctx, 'categories', args.id);

    const { id, ...updates } = args;
    await ctx.db.patch(id, updates);

    return id;
  },
});

/**
 * Deletes a category for the currently authenticated user.
 *
 * @param args.id - The ID of the category to delete.
 *
 * @returns A promise that resolves to the ID of the deleted category.
 */
export const remove = authenticatedMutation({
  args: { id: v.id('categories') },
  handler: async (ctx, args) => {
    await requireInHousehold(ctx, 'categories', args.id);

    // Check if any ingredients use this category
    const ingredients = await ctx.db
      .query('ingredients')
      .withIndex('by_category', (q) => q.eq('categoryId', args.id))
      .first();

    if (ingredients) {
      throw new InvalidOperationError('Cannot delete category with ingredients');
    }

    await ctx.db.delete(args.id);

    return args.id;
  },
});

/**
 * Reorders categories for the currently authenticated user.
 *
 * @param args - The arguments object containing the category updates.
 * @param args.ids - An array of category IDs in the desired order.
 *
 */
export const reorder = authenticatedMutation({
  args: {
    ids: v.array(v.id('categories')),
  },
  handler: async (ctx, args) => {
    for (const id of args.ids) {
      await requireInHousehold(ctx, 'categories', id);
    }

    // Update all orders
    for (const [index, id] of args.ids.entries()) {
      await ctx.db.patch(id, { order: index + 1 });
    }
  },
});
