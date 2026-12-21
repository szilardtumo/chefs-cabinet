import { type Infer, v } from 'convex/values';
import { literals } from 'convex-helpers/validators';
import { api } from '../_generated/api';
import type { ActionCtx } from '../_generated/server';

/** Reversible changes made by chat tools, handed back to `api.chat.undo`. */
export const chatUndoValidator = v.union(
  v.object({ type: v.literal('shoppingItems'), ids: v.array(v.id('shoppingListItems')) }),
  v.object({
    type: v.literal('shoppingItemToggle'),
    id: v.id('shoppingListItems'),
    action: literals('checked', 'skipped'),
  }),
  v.object({
    type: v.literal('shoppingItemUpdate'),
    id: v.id('shoppingListItems'),
    notes: v.optional(v.string()),
    checked: v.optional(v.boolean()),
  }),
  v.object({ type: v.literal('todos'), ids: v.array(v.id('todos')) }),
  v.object({ type: v.literal('todoToggle'), id: v.id('todos') }),
  v.object({
    type: v.literal('todoUpdate'),
    id: v.id('todos'),
    title: v.string(),
    notes: v.optional(v.string()),
    priority: v.optional(literals('low', 'medium', 'high')),
    plannedDate: v.optional(v.string()),
    dueDate: v.optional(v.string()),
  }),
  v.object({ type: v.literal('todoList'), id: v.id('todoLists') }),
  v.object({ type: v.literal('reading'), eventId: v.id('readingEvents') }),
  v.object({
    type: v.literal('bookStatus'),
    id: v.id('books'),
    startedAt: v.optional(v.number()),
    completedAt: v.optional(v.number()),
    cancelledAt: v.optional(v.number()),
    pagesRead: v.number(),
    eventId: v.optional(v.union(v.id('readingEvents'), v.null())),
  }),
  v.object({
    type: v.literal('bookDetails'),
    id: v.id('books'),
    genres: v.optional(v.array(v.string())),
    rating: v.union(v.number(), v.null()),
    notes: v.union(v.string(), v.null()),
    private: v.optional(v.boolean()),
  }),
  v.object({ type: v.literal('recipe'), id: v.id('recipes') }),
  v.object({ type: v.literal('book'), id: v.id('books') }),
);

export type ChatUndo = Infer<typeof chatUndoValidator>;

/** Reverts a single tool change via the authenticated domain mutations. */
export async function runUndo(ctx: ActionCtx, change: ChatUndo) {
  switch (change.type) {
    case 'shoppingItems':
      await Promise.all(change.ids.map((id) => ctx.runMutation(api.shoppingListItems.remove, { id })));
      return;
    case 'shoppingItemToggle':
      if (change.action === 'checked') {
        await ctx.runMutation(api.shoppingListItems.toggleChecked, { id: change.id });
      } else {
        await ctx.runMutation(api.shoppingListItems.toggleSkipped, { id: change.id });
      }
      return;
    case 'shoppingItemUpdate':
      await ctx.runMutation(api.shoppingListItems.update, {
        id: change.id,
        notes: change.notes,
        checked: change.checked,
      });
      return;
    case 'todos':
      await Promise.all(change.ids.map((id) => ctx.runMutation(api.todos.remove, { id })));
      return;
    case 'todoToggle':
      await ctx.runMutation(api.todos.toggleCompleted, { id: change.id });
      return;
    case 'todoUpdate':
      await ctx.runMutation(api.todos.update, {
        id: change.id,
        title: change.title,
        notes: change.notes,
        priority: change.priority,
        plannedDate: change.plannedDate,
        dueDate: change.dueDate,
      });
      return;
    case 'todoList':
      await ctx.runMutation(api.todoLists.remove, { id: change.id });
      return;
    case 'reading':
      await ctx.runMutation(api.books.undoProgress, { eventId: change.eventId });
      return;
    case 'bookStatus':
      await ctx.runMutation(api.books.restoreStatus, {
        id: change.id,
        startedAt: change.startedAt,
        completedAt: change.completedAt,
        cancelledAt: change.cancelledAt,
        pagesRead: change.pagesRead,
        eventId: change.eventId,
      });
      return;
    case 'bookDetails':
      await ctx.runMutation(api.books.updateDetails, {
        id: change.id,
        genres: change.genres,
        rating: change.rating,
        notes: change.notes,
        private: change.private,
      });
      return;
    case 'recipe':
      await ctx.runMutation(api.recipes.remove, { id: change.id });
      return;
    case 'book':
      await ctx.runMutation(api.books.remove, { id: change.id });
      return;
  }
}
