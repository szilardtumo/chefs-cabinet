import {
  createThread as createAgentThread,
  listUIMessages,
  saveMessage,
  syncStreams,
  updateThreadMetadata,
  vStreamArgs,
} from '@convex-dev/agent';
import { DAY, MINUTE } from '@convex-dev/rate-limiter';
import { generateText } from 'ai';
import { paginationOptsValidator } from 'convex/server';
import { v } from 'convex/values';
import { api, components, internal } from './_generated/api';
import type { ActionCtx, MutationCtx, QueryCtx } from './_generated/server';
import { internalMutation } from './_generated/server';
import { createCabinetAgent, mutationAgent } from './chat/agent';
import type { ChatToolOutcome } from './chat/types';
import { chatUndoValidator, runUndo } from './chat/undo';
import { createGoogleAI, GEMINI_MODELS } from './lib/ai';
import { NotFoundError, ValidationError } from './lib/errors';
import { authenticatedAction, authenticatedMutation, authenticatedQuery } from './lib/helpers';
import { enforceRateLimit } from './lib/rateLimiter';

const MAX_AUDIO_BYTES = 2_000_000;

async function requireOwnedThread(ctx: QueryCtx | MutationCtx, threadId: string, userId: string) {
  const thread = await ctx.runQuery(components.agent.threads.getThread, { threadId });
  if (!thread || thread.userId !== userId) {
    throw new NotFoundError('threads', threadId);
  }
  return thread;
}

function buildTimeContext(timezoneOffset: number) {
  const offsetMs = timezoneOffset * MINUTE;
  const localNow = new Date(Date.now() - offsetMs);
  const localMidnight = Math.floor(localNow.getTime() / DAY) * DAY + offsetMs;
  const localDate = localNow.toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });
  return { localMidnight, localDate };
}

function makeThreadTitle(text: string) {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'New chat';
  return cleaned.length <= 60 ? cleaned : `${cleaned.slice(0, 57)}…`;
}

async function transcribeClip(ctx: ActionCtx, audio: ArrayBuffer, mimeType?: string) {
  if (!audio.byteLength) return '';
  if (audio.byteLength > MAX_AUDIO_BYTES) {
    throw new ValidationError('Keep the recording under a minute');
  }

  const google = await createGoogleAI(ctx);
  const { text } = await generateText({
    model: google(GEMINI_MODELS.flash),
    providerOptions: { google: { thinkingConfig: { thinkingLevel: 'minimal' } } },
    system:
      'Transcribe the spoken audio accurately in the exact language spoken. Return ONLY the transcribed text with normal punctuation. If there is no intelligible speech (silence or background noise only), return an empty string.',
    messages: [
      {
        role: 'user',
        content: [{ type: 'file', data: new Uint8Array(audio), mediaType: mimeType ?? 'audio/webm' }],
      },
    ],
  });
  return text.trim();
}

function isToolOutcome(value: unknown): value is ChatToolOutcome {
  return typeof value === 'object' && value !== null && typeof (value as { summary?: unknown }).summary === 'string';
}

export type SendMessageResult = {
  threadId: string | null;
  transcript: string;
  text: string;
  outcomes: ChatToolOutcome[];
  navigateTo?: string;
  awaitingApproval: boolean;
  empty?: boolean;
};

/** Lists the signed-in user's chat threads, newest first. */
export const listThreads = authenticatedQuery({
  args: {},
  handler: async (ctx) => {
    const result = await ctx.runQuery(components.agent.threads.listThreadsByUserId, {
      userId: ctx.userId,
      order: 'desc',
      paginationOpts: { cursor: null, numItems: 50 },
    });
    return result.page;
  },
});

/** Loads one thread if owned by the signed-in user, or `null` otherwise. */
export const getThread = authenticatedQuery({
  args: { threadId: v.string() },
  handler: async (ctx, { threadId }) => {
    const thread = await ctx.runQuery(components.agent.threads.getThread, { threadId });
    if (!thread || thread.userId !== ctx.userId) return null;
    return thread;
  },
});

/** Lists messages and live stream deltas for an owned thread, for `useUIMessages`. */
export const listMessages = authenticatedQuery({
  args: {
    threadId: v.string(),
    paginationOpts: paginationOptsValidator,
    streamArgs: vStreamArgs,
  },
  handler: async (ctx, args) => {
    const thread = await ctx.runQuery(components.agent.threads.getThread, { threadId: args.threadId });
    if (!thread) {
      return { page: [], isDone: true, continueCursor: '', streams: undefined };
    }
    if (thread.userId !== ctx.userId) {
      throw new NotFoundError('threads', args.threadId);
    }
    const paginated = await listUIMessages(ctx, components.agent, args);
    const streams = await syncStreams(ctx, components.agent, args);
    return { ...paginated, streams };
  },
});

/** Creates a new empty chat thread for the signed-in user. */
export const createThread = authenticatedMutation({
  args: { title: v.optional(v.string()) },
  handler: async (ctx, { title }) => {
    return await createAgentThread(ctx, components.agent, {
      userId: ctx.userId,
      title: title?.trim() || undefined,
    });
  },
});

/** Renames an owned chat thread. */
export const renameThread = authenticatedMutation({
  args: { threadId: v.string(), title: v.string() },
  handler: async (ctx, { threadId, title }) => {
    await requireOwnedThread(ctx, threadId, ctx.userId);
    const trimmed = title.trim();
    if (!trimmed) throw new ValidationError('Give the chat a title');
    await updateThreadMetadata(ctx, components.agent, {
      threadId,
      patch: { title: trimmed },
    });
  },
});

/** Deletes an owned chat thread and all its messages asynchronously. */
export const deleteThread = authenticatedMutation({
  args: { threadId: v.string() },
  handler: async (ctx, { threadId }) => {
    await requireOwnedThread(ctx, threadId, ctx.userId);
    await ctx.runMutation(components.agent.threads.deleteAllForThreadIdAsync, { threadId });
  },
});

/** Internal mutation to persist a tool approval decision before resuming generation. */
export const recordToolApproval = internalMutation({
  args: {
    threadId: v.string(),
    userId: v.string(),
    approvalId: v.string(),
    approved: v.boolean(),
    reason: v.optional(v.string()),
  },
  handler: async (ctx, { threadId, userId, approvalId, approved, reason }) => {
    await requireOwnedThread(ctx, threadId, userId);
    if (approved) {
      return await mutationAgent.approveToolCall(ctx, { threadId, approvalId, reason });
    }
    return await mutationAgent.denyToolCall(ctx, { threadId, approvalId, reason });
  },
});

/** Transcribes a recorded voice clip into text for the chat composer. */
export const transcribeAudio = authenticatedAction({
  args: {
    audio: v.bytes(),
    mimeType: v.optional(v.string()),
  },
  handler: async (ctx, { audio, mimeType }): Promise<{ transcript: string }> => {
    await enforceRateLimit(ctx, 'audioTranscribe');
    const transcript = await transcribeClip(ctx, audio, mimeType);
    return { transcript };
  },
});

const STREAM_DELTAS = {
  chunking: 'word' as const,
  throttleMs: 80,
};

/**
 * Creates a thread (if needed) and persists the user's prompt message immediately so subscribed clients
 * render the question before the AI action starts streaming tool calls and text.
 */
export const createPrompt = authenticatedMutation({
  args: {
    threadId: v.optional(v.string()),
    text: v.string(),
  },
  handler: async (ctx, args) => {
    const prompt = args.text.trim();
    if (!prompt) throw new ValidationError('Say or type a message');

    let threadId = args.threadId;
    if (threadId) {
      const existing = await requireOwnedThread(ctx, threadId, ctx.userId);
      if (!existing.title) {
        await updateThreadMetadata(ctx, components.agent, {
          threadId,
          patch: { title: makeThreadTitle(prompt) },
        });
      }
    } else {
      threadId = await createAgentThread(ctx, components.agent, {
        userId: ctx.userId,
        title: makeThreadTitle(prompt),
      });
    }

    const { messageId } = await saveMessage(ctx, components.agent, {
      threadId,
      userId: ctx.userId,
      prompt,
    });

    return { threadId, promptMessageId: messageId };
  },
});

/**
 * Sends a text, pre-saved prompt, or voice message to the AI assistant, executes multi-step tool calls
 * against the user's data, and streams deltas to the database so connected clients update in real time.
 */
export const sendMessage = authenticatedAction({
  args: {
    threadId: v.optional(v.string()),
    promptMessageId: v.optional(v.string()),
    text: v.optional(v.string()),
    audio: v.optional(v.bytes()),
    mimeType: v.optional(v.string()),
    path: v.string(),
    timezoneOffset: v.number(),
  },
  handler: async (ctx, args): Promise<SendMessageResult> => {
    const typed = args.text?.trim();
    if (!args.promptMessageId && !args.audio?.byteLength && !typed) {
      throw new ValidationError('Say or type a message');
    }
    await enforceRateLimit(ctx, 'chatMessage');

    const google = await createGoogleAI(ctx);

    let threadId = args.threadId;
    let promptMessageId = args.promptMessageId;
    let transcript = typed ?? '';

    if (promptMessageId) {
      if (!threadId) throw new ValidationError('threadId is required with promptMessageId');
      const existing = await ctx.runQuery(api.chat.getThread, { threadId });
      if (!existing) throw new NotFoundError('threads', threadId);
    } else {
      transcript = args.audio ? await transcribeClip(ctx, args.audio, args.mimeType) : (typed ?? '');
      if (!transcript) {
        return {
          threadId: args.threadId ?? null,
          transcript: '',
          text: '',
          outcomes: [],
          awaitingApproval: false,
          empty: true,
        };
      }
      const created = await ctx.runMutation(api.chat.createPrompt, {
        threadId: args.threadId,
        text: transcript,
      });
      threadId = created.threadId;
      promptMessageId = created.promptMessageId;
    }

    const { localMidnight, localDate } = buildTimeContext(args.timezoneOffset);
    const agent = createCabinetAgent(google(GEMINI_MODELS.flash), {
      path: args.path,
      timezoneOffset: args.timezoneOffset,
      localMidnight,
      localDate,
    });

    const result = await agent.streamText(
      ctx,
      { threadId, userId: ctx.userId },
      {
        promptMessageId,
        providerOptions: { google: { thinkingConfig: { thinkingLevel: 'low' } } },
      },
      { saveStreamDeltas: STREAM_DELTAS },
    );

    const [text, steps] = await Promise.all([result.text, result.steps]);

    const outcomes: ChatToolOutcome[] = [];
    let navigateTo: string | undefined;
    let awaitingApproval = false;

    for (const step of steps) {
      for (const part of step.content) {
        if (part.type === 'tool-approval-request') {
          awaitingApproval = true;
        }
      }
      for (const toolResult of step.toolResults) {
        if (isToolOutcome(toolResult.output)) {
          outcomes.push(toolResult.output);
          if (toolResult.output.navigate && toolResult.output.link) {
            navigateTo = toolResult.output.link.path;
          }
        }
      }
    }

    return {
      threadId,
      transcript,
      text: text.trim(),
      outcomes,
      navigateTo,
      awaitingApproval,
    };
  },
});

/** Approves or denies a pending destructive tool call and streams the assistant's continuation. */
export const respondToToolApproval = authenticatedAction({
  args: {
    threadId: v.string(),
    approvalId: v.string(),
    approved: v.boolean(),
    reason: v.optional(v.string()),
    path: v.string(),
    timezoneOffset: v.number(),
  },
  handler: async (ctx, args): Promise<void> => {
    await enforceRateLimit(ctx, 'chatMessage');
    const google = await createGoogleAI(ctx);

    const { messageId } = await ctx.runMutation(internal.chat.recordToolApproval, {
      threadId: args.threadId,
      userId: ctx.userId,
      approvalId: args.approvalId,
      approved: args.approved,
      reason: args.reason,
    });

    const { localMidnight, localDate } = buildTimeContext(args.timezoneOffset);
    const agent = createCabinetAgent(google(GEMINI_MODELS.flash), {
      path: args.path,
      timezoneOffset: args.timezoneOffset,
      localMidnight,
      localDate,
    });

    const result = await agent.streamText(
      ctx,
      { threadId: args.threadId, userId: ctx.userId },
      {
        promptMessageId: messageId,
        providerOptions: { google: { thinkingConfig: { thinkingLevel: 'low' } } },
      },
      { saveStreamDeltas: STREAM_DELTAS },
    );

    await result.consumeStream();
  },
});

/** Reverts a reversible change made by a chat tool. */
export const undo = authenticatedAction({
  args: { change: chatUndoValidator },
  handler: async (ctx, { change }) => {
    await runUndo(ctx, change);
  },
});
