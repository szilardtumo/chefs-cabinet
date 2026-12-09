import { defineSchema, defineTable } from 'convex/server';
import { v } from 'convex/values';
import { literals } from 'convex-helpers/validators';

/** What a recipe holds, shared by the recipe and its history entries. */
const recipeContent = {
  title: v.string(),
  description: v.string(),
  image: v.optional(v.union(v.id('_storage'), v.string())),
  cookingTime: v.optional(v.number()),
  prepTime: v.optional(v.number()),
  servings: v.optional(v.number()),
  instructions: v.array(
    v.object({
      title: v.optional(v.string()),
      steps: v.array(v.string()),
    }),
  ),
  tags: v.array(v.string()),
  source: v.optional(v.string()),
};

export default defineSchema({
  // One row per user, with the name and picture copied from Clerk
  users: defineTable({
    userId: v.string(),
    name: v.string(),
    imageUrl: v.optional(v.string()),
    householdId: v.id('households'),
  })
    .index('by_user', ['userId'])
    .index('by_household', ['householdId']),

  // People who cook together; every user is in exactly one, alone at first
  households: defineTable({
    name: v.string(),
    ownerId: v.string(),
  }),

  // A link that lets one person join a household; it works once, until `expiresAt`
  invites: defineTable({
    token: v.string(),
    householdId: v.id('households'),
    expiresAt: v.number(),
  })
    .index('by_token', ['token'])
    .index('by_household', ['householdId']),

  // Categories for organizing ingredients, shared by the household
  categories: defineTable({
    householdId: v.optional(v.id('households')),
    // Owner from before households; moved to `householdId` when the user's household is created
    userId: v.optional(v.string()),
    name: v.string(),
    description: v.optional(v.string()),
    emoji: v.optional(v.string()),
    color: v.optional(v.string()),
    order: v.number(),
  })
    .index('by_user', ['userId'])
    .index('by_household_and_order', ['householdId', 'order']),

  // Ingredients, shared by the household
  ingredients: defineTable({
    householdId: v.optional(v.id('households')),
    // Owner from before households; moved to `householdId` when the user's household is created
    userId: v.optional(v.string()),
    name: v.string(),
    categoryId: v.id('categories'),
    defaultUnit: v.optional(v.string()),
    notes: v.optional(v.string()),
    emoji: v.optional(v.string()),
    usageScore: v.number(),
    lastUsageAt: v.number(),
  })
    .index('by_user', ['userId'])
    .index('by_household', ['householdId'])
    .index('by_category', ['categoryId'])
    .searchIndex('search_by_name', {
      searchField: 'name',
      filterFields: ['householdId'],
      staged: false,
    }),

  // Recipes
  recipes: defineTable({
    userId: v.string(),
    ...recipeContent,
    updatedAt: v.number(),
    // Set while the recipe can be opened by anyone through its share link
    shareToken: v.optional(v.string()),
  })
    .index('by_user', ['userId'])
    .index('by_image', ['image'])
    .index('by_share_token', ['shareToken']),

  // Recipe Ingredients (join table)
  recipeIngredients: defineTable({
    recipeId: v.id('recipes'),
    ingredientId: v.id('ingredients'),
    quantity: v.optional(v.number()),
    unit: v.optional(v.string()),
    notes: v.optional(v.string()),
    group: v.optional(v.string()),
    order: v.number(),
  })
    .index('by_recipe', ['recipeId'])
    .index('by_ingredient', ['ingredientId'])
    .index('by_recipe_and_order', ['recipeId', 'order']),

  // One row per save of a recipe, holding the recipe as it was after the save
  recipeHistories: defineTable({
    recipeId: v.id('recipes'),
    type: literals('created', 'edited'),
    aiPrompt: v.optional(v.string()),
    ...recipeContent,
    // With the name each ingredient had at the time, so the entry still reads right after it is renamed or deleted
    ingredients: v.array(
      v.object({
        ingredientId: v.id('ingredients'),
        name: v.string(),
        quantity: v.optional(v.number()),
        unit: v.optional(v.string()),
        notes: v.optional(v.string()),
        group: v.optional(v.string()),
      }),
    ),
  }).index('by_recipe', ['recipeId']),

  // An AI recipe import, shown on the recipes page until the user opens the recipe from it or dismisses it
  recipeImports: defineTable({
    userId: v.string(),
    prompt: v.string(),
    images: v.array(v.id('_storage')),
    status: literals('pending', 'done', 'failed'),
    recipeId: v.optional(v.id('recipes')),
    error: v.optional(v.string()),
    startedAt: v.number(),
  }).index('by_user', ['userId']),

  // Shopping Lists
  shoppingLists: defineTable({
    userId: v.string(),
    name: v.string(),
    status: v.union(v.literal('active'), v.literal('completed'), v.literal('archived')),
    completedAt: v.optional(v.number()),
  })
    .index('by_user', ['userId'])
    .index('by_user_and_status', ['userId', 'status']),

  // Shopping List Items
  shoppingListItems: defineTable({
    shoppingListId: v.id('shoppingLists'),
    ingredientId: v.id('ingredients'),
    recipeId: v.optional(v.id('recipes')),
    checked: v.boolean(),
    skipped: v.boolean(),
    notes: v.optional(v.string()),
    order: v.number(),
  })
    .index('by_list', ['shoppingListId'])
    .index('by_list_and_order', ['shoppingListId', 'order'])
    .index('by_ingredient', ['ingredientId']),

  // Extra to-do lists; the main list has no row
  todoLists: defineTable({
    userId: v.string(),
    name: v.string(),
  }).index('by_user', ['userId']),

  todos: defineTable({
    userId: v.string(),
    // Unset for the main list
    listId: v.optional(v.id('todoLists')),
    title: v.string(),
    notes: v.optional(v.string()),
    priority: v.optional(literals('low', 'medium', 'high')),
    // Local days as 'yyyy-MM-dd': when the user plans to do it, and when it must be done
    plannedDate: v.optional(v.string()),
    dueDate: v.optional(v.string()),
    completedAt: v.optional(v.number()),
  }).index('by_user_list_and_completedAt', ['userId', 'listId', 'completedAt']),

  books: defineTable({
    userId: v.string(),
    title: v.string(),
    author: v.string(),
    genres: v.array(v.string()),
    pagesRead: v.number(),
    pageCount: v.optional(v.number()),
    readingFormat: v.optional(literals('book', 'ebook', 'audiobook', 'pdf', 'article')),
    startedAt: v.optional(v.number()),
    completedAt: v.optional(v.number()),
    cancelledAt: v.optional(v.number()),
    rating: v.optional(v.number()),
    goodreadsUrl: v.optional(v.string()),
    notes: v.optional(v.string()),
    cover: v.optional(v.id('_storage')),
    isbn: v.optional(v.string()),
    description: v.optional(v.string()),
    publisher: v.optional(v.string()),
    publishedYear: v.optional(v.number()),
    seriesName: v.optional(v.string()),
    seriesPosition: v.optional(v.string()),
    language: v.optional(v.string()),
  })
    .index('by_user', ['userId'])
    .index('by_cover', ['cover']),

  // One row per change of a book's current page, for reading history and daily stats
  readingEvents: defineTable({
    userId: v.string(),
    bookId: v.id('books'),
    // The page reached, and the pages added since the previous page (negative after a correction)
    pagesRead: v.number(),
    pagesDelta: v.number(),
    // When the pages were read; reading logged for an earlier day gets 12:00 local time on that day
    at: v.number(),
    // `finish` when finishing the book filled the remaining pages
    source: literals('progress', 'finish'),
  })
    .index('by_user_and_at', ['userId', 'at'])
    .index('by_book_and_at', ['bookId', 'at']),
});
