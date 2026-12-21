import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { Agent, type Config, stepCountIs } from '@convex-dev/agent';
import { components } from '../_generated/api';
import { GEMINI_MODELS } from '../lib/ai';
import { createBookTools } from './tools/books';
import { createIngredientTools } from './tools/ingredients';
import { createRecipeTools } from './tools/recipes';
import { createShoppingTools } from './tools/shopping';
import { createTodoTools } from './tools/todos';
import { createUserAndNavigationTools } from './tools/user';
import type { ChatToolEnv } from './types';

export type ChatContext = ChatToolEnv & {
  path: string;
  localDate: string;
};

export function buildSystemInstructions({ path, localDate }: Pick<ChatContext, 'path' | 'localDate'>) {
  return `You are the AI assistant inside Chef's Cabinet, a personal & household app for recipes, ingredients, shopping lists, to-dos, and reading tracking.

Guidelines:
- Always use tools to look up the user's real data before answering questions about their recipes, shopping list, to-dos, ingredients, household, or books. Never invent IDs or assume what is in their library.
- You can chain multiple tool calls in one turn (for example: find a recipe, check the shopping list, and add only the missing ingredients).
- Match names loosely across languages, singular/plural, nicknames, and speech recognition mishearings.
- Reply in the user's language. Keep answers concise, clear, and scannable (short markdown lists or bold highlights when helpful).
- Name new ingredients in the language of the user's existing ingredient names when possible.
- For logging reading progress: if the user doesn't name a book and only one book is currently in_progress, use that book; otherwise ask which book they mean.
- For destructive tools (deleting a recipe, deleting a to-do, clearing checked shopping items, removing a book), look up the exact item first so its title/count is clear in the confirmation prompt.
- For "open X" or "show me X" requests, look up the item ID first and call navigateTo with its path.
- Never claim an action succeeded unless the corresponding tool returned a result.

Context:
- Today's local date: ${localDate}
- Current page path: ${path} (if the user says "this recipe" on /recipes/<id> or "this book" on /books?book=<id>, use that ID directly).`;
}

export function createChatTools(env: ChatToolEnv) {
  return {
    ...createRecipeTools(),
    ...createIngredientTools(),
    ...createShoppingTools(),
    ...createTodoTools(env),
    ...createBookTools(env),
    ...createUserAndNavigationTools(),
  };
}

export function createCabinetAgent(languageModel: NonNullable<Config['languageModel']>, context: ChatContext) {
  return new Agent(components.agent, {
    name: "Chef's Cabinet",
    languageModel,
    instructions: buildSystemInstructions(context),
    tools: createChatTools(context),
    stopWhen: stepCountIs(8),
  });
}

/**
 * Lightweight Agent instance for mutation-only operations (approvals, thread helpers) that never call the LLM.
 */
export const mutationAgent = new Agent(components.agent, {
  name: "Chef's Cabinet",
  languageModel: createGoogleGenerativeAI({ apiKey: 'unused' })(GEMINI_MODELS.flash),
});
