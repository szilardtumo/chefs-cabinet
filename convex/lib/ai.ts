import { internal } from '../_generated/api';
import type { ActionCtx } from '../_generated/server';
import { AIError } from './errors';

/** Google Gemini model IDs used across the app. */
export const GEMINI_MODELS = {
  /** Complex reasoning, tool use (recipe parsing from URL/text). */
  pro: 'gemini-3.1-pro-preview',
  /** Fast multimodal understanding (voice commands). */
  flash: 'gemini-3.8-flash',
  /** Simple structured output (ingredient categorization). */
  flashLite: 'gemini-3.5-flash-lite',
} as const;

/**
 * Creates a Google Generative AI instance using the GEMINI_API_KEY environment variable.
 * Requires `aiEnabled` on the signed-in user.
 *
 * @throws AIError if AI is not enabled for the user or API key is not configured
 */
export async function createGoogleAI(ctx: ActionCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity || !(await ctx.runQuery(internal.users.isAiEnabled, { userId: identity.subject }))) {
    throw new AIError('AI features are not enabled for your account.');
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error('Gemini API key not configured. Please add GEMINI_API_KEY to your environment variables.');
    throw new AIError('AI features are not available.');
  }

  const { createGoogleGenerativeAI } = await import('@ai-sdk/google');
  return createGoogleGenerativeAI({
    apiKey: apiKey,
  });
}
