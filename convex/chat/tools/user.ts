import { createTool } from '@convex-dev/agent';
import { z } from 'zod';
import { api } from '../../_generated/api';
import type { ChatToolOutcome } from '../types';

const ALLOWED_PATH_PREFIXES = [
  '/dashboard',
  '/recipes',
  '/ingredients',
  '/books',
  '/shopping',
  '/todos',
  '/settings',
  '/chat',
];

export function createUserAndNavigationTools() {
  return {
    getUserAndHousehold: createTool({
      description: "Read the user's household name, members, default sharing scopes, and weekly reading goal.",
      inputSchema: z.object({}),
      execute: async (ctx) => {
        const [settings, household] = await Promise.all([
          ctx.runQuery(api.users.getSettings, {}),
          ctx.runQuery(api.households.get, {}),
        ]);
        return {
          defaultScopes: settings.defaultScopes,
          weeklyReadingGoal: settings.weeklyReadingGoal ?? null,
          household: household
            ? {
                name: household.name,
                members: household.members.map((m) => ({ name: m.name, isOwner: m.isOwner })),
              }
            : null,
        };
      },
    }),

    navigateTo: createTool({
      description:
        'Open a specific page in the app when the user asks to open/view/go to a recipe, book, or section (e.g. "/recipes/<id>", "/books?book=<id>", "/shopping", "/todos").',
      inputSchema: z.object({
        path: z.string().describe('Internal app path starting with "/"'),
        label: z.string().describe('Human-readable label for the destination, e.g. recipe or book title'),
      }),
      execute: async (_ctx, { path, label }): Promise<ChatToolOutcome> => {
        const safePath = ALLOWED_PATH_PREFIXES.some(
          (prefix) => path === prefix || path.startsWith(`${prefix}/`) || path.startsWith(`${prefix}?`),
        )
          ? path
          : '/dashboard';
        return {
          summary: `Opened ${label}`,
          link: { path: safePath, label },
          navigate: true,
        };
      },
    }),
  };
}
