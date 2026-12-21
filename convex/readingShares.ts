import { DAY } from '@convex-dev/rate-limiter';
import { v } from 'convex/values';
import { omit, pick } from 'es-toolkit';
import { internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import { internalQuery, type QueryCtx } from './_generated/server';
import { deriveBookStatus, editionFields, withDetails } from './books';
import { NotFoundError, ValidationError } from './lib/errors';
import { authenticatedAction, authenticatedMutation, authenticatedQuery } from './lib/helpers';
import { ensureUser, getUser } from './users';

const INVITE_LIFETIME = 7 * DAY;

async function findShare(ctx: Pick<QueryCtx, 'db'>, ownerId: string, viewerId: string) {
  return await ctx.db
    .query('readingShares')
    .withIndex('by_owner_and_viewer', (q) => q.eq('ownerId', ownerId).eq('viewerId', viewerId))
    .unique();
}

async function findInvite(ctx: Pick<QueryCtx, 'db'>, token: string) {
  const invite = await ctx.db
    .query('readingInvites')
    .withIndex('by_token', (q) => q.eq('token', token))
    .unique();
  return invite && invite.expiresAt > Date.now() ? invite : null;
}

async function deleteInvites(ctx: Parameters<typeof ensureUser>[0], ownerId: string) {
  const invites = await ctx.db
    .query('readingInvites')
    .withIndex('by_owner', (q) => q.eq('ownerId', ownerId))
    .collect();
  for (const invite of invites) await ctx.db.delete(invite._id);
}

async function withProfile<T>(ctx: Pick<QueryCtx, 'db'>, userId: string, row: T) {
  const user = await getUser(ctx, userId);
  return { ...row, userId, name: user?.name ?? 'Former user', imageUrl: user?.imageUrl };
}

/** Books as the people their owner shares with see them, without the notes. */
const withoutNotes = (ctx: QueryCtx, books: Doc<'books'>[]) =>
  Promise.all(books.map(async (book) => omit(await withDetails(ctx, book), ['notes'])));

/** The people who see the signed-in user's books, the people whose books they see, and the open invite link. */
export const get = authenticatedQuery({
  args: {},
  handler: async (ctx) => {
    const [viewers, shelves, invite] = await Promise.all([
      ctx.db
        .query('readingShares')
        .withIndex('by_owner_and_viewer', (q) => q.eq('ownerId', ctx.userId))
        .collect(),
      ctx.db
        .query('readingShares')
        .withIndex('by_viewer', (q) => q.eq('viewerId', ctx.userId))
        .collect(),
      ctx.db
        .query('readingInvites')
        .withIndex('by_owner', (q) => q.eq('ownerId', ctx.userId))
        .first(),
    ]);
    return {
      viewers: await Promise.all(viewers.map((share) => withProfile(ctx, share.viewerId, { shareId: share._id }))),
      shelves: await Promise.all(
        shelves.map((share) =>
          withProfile(ctx, share.ownerId, { shareId: share._id, followed: share.followed !== false }),
        ),
      ),
      invite: invite && invite.expiresAt > Date.now() ? { token: invite.token, expiresAt: invite.expiresAt } : null,
    };
  },
});

/** Creates a new link to share the signed-in user's reading; the previous one stops working. */
export const createInvite = authenticatedMutation({
  args: {},
  handler: async (ctx) => {
    await ensureUser(ctx);
    await deleteInvites(ctx, ctx.userId);
    const token = crypto.randomUUID().replaceAll('-', '');
    await ctx.db.insert('readingInvites', { token, ownerId: ctx.userId, expiresAt: Date.now() + INVITE_LIFETIME });
    return token;
  },
});

export const cancelInvite = authenticatedMutation({
  args: {},
  handler: async (ctx) => {
    await deleteInvites(ctx, ctx.userId);
  },
});

/** Whose reading an invite shares, for the accept screen, or why it can't be accepted. */
export const getInvite = authenticatedQuery({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const invite = await findInvite(ctx, token);
    if (!invite) return { status: 'invalid' as const };
    const { name } = await withProfile(ctx, invite.ownerId, {});
    if (invite.ownerId === ctx.userId) return { status: 'self' as const, ownerName: name };
    if (await findShare(ctx, invite.ownerId, ctx.userId)) {
      return { status: 'already' as const, ownerName: name, ownerId: invite.ownerId };
    }
    return { status: 'ok' as const, ownerName: name, ownerId: invite.ownerId };
  },
});

export const acceptInvite = authenticatedMutation({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const invite = await findInvite(ctx, token);
    if (!invite) throw new ValidationError('This invite link is used or expired. Ask for a new one.');
    if (invite.ownerId === ctx.userId) throw new ValidationError('This is your own link. Send it to someone else.');
    await ensureUser(ctx);
    if (!(await findShare(ctx, invite.ownerId, ctx.userId))) {
      await ctx.db.insert('readingShares', { ownerId: invite.ownerId, viewerId: ctx.userId });
    }
    await ctx.db.delete(invite._id);
    return invite.ownerId;
  },
});

/** Lets someone who shares their reading with the signed-in user see theirs too, without a link. */
export const shareBack = authenticatedMutation({
  args: { viewerId: v.string() },
  handler: async (ctx, { viewerId }) => {
    if (!(await findShare(ctx, viewerId, ctx.userId)))
      throw new ValidationError("They don't share their reading with you");
    if (!(await findShare(ctx, ctx.userId, viewerId))) {
      await ctx.db.insert('readingShares', { ownerId: ctx.userId, viewerId });
    }
  },
});

/** Ends a share; the owner stops sharing with a viewer, or a viewer hides someone's books. */
export const remove = authenticatedMutation({
  args: { id: v.id('readingShares') },
  handler: async (ctx, { id }) => {
    const share = await ctx.db.get(id);
    if (!share || (share.ownerId !== ctx.userId && share.viewerId !== ctx.userId)) {
      throw new NotFoundError('readingShares', id);
    }
    await ctx.db.delete(id);
  },
});

/** Shows or hides someone who shares with the signed-in user on their dashboard. */
export const setFollowed = authenticatedMutation({
  args: { id: v.id('readingShares'), followed: v.boolean() },
  handler: async (ctx, { id, followed }) => {
    const share = await ctx.db.get(id);
    if (!share || share.viewerId !== ctx.userId) throw new NotFoundError('readingShares', id);
    await ctx.db.patch(id, { followed });
  },
});

/**
 * The books and logged reading of each of `userIds` ('me' for the signed-in user) that the user may see: their own,
 * and those of people who share with them, without private books. People who don't share are left out.
 */
export const getReaders = authenticatedQuery({
  args: { userIds: v.array(v.string()) },
  handler: async (ctx, { userIds }) => {
    const readers = await Promise.all(
      userIds.map(async (id) => {
        const userId = id === 'me' ? ctx.userId : id;
        const isMe = userId === ctx.userId;
        if (!isMe && !(await findShare(ctx, userId, ctx.userId))) return null;
        const [books, events] = await Promise.all([
          ctx.db
            .query('books')
            .withIndex('by_user', (q) => q.eq('userId', userId))
            .collect(),
          ctx.db
            .query('readingEvents')
            .withIndex('by_user_and_at', (q) => q.eq('userId', userId))
            .collect(),
        ]);
        const visibleBooks = books.filter((book) => isMe || !book.private);
        const visibleIds = new Set(visibleBooks.map((book) => book._id));
        return withProfile(ctx, userId, {
          isMe,
          books: await withoutNotes(ctx, visibleBooks),
          readingEvents: events.filter((event) => visibleIds.has(event.bookId)),
        });
      }),
    );
    return readers.filter((reader) => reader !== null);
  },
});

/**
 * The followed people who share their reading with the signed-in user: the books they're reading, their reading since
 * `since` and when they last read, without private books.
 */
export const friends = authenticatedQuery({
  args: { since: v.number() },
  handler: async (ctx, { since }) => {
    const shares = await ctx.db
      .query('readingShares')
      .withIndex('by_viewer', (q) => q.eq('viewerId', ctx.userId))
      .collect();
    return await Promise.all(
      shares
        .filter((share) => share.followed !== false)
        .map(async ({ ownerId }) => {
          const books = await ctx.db
            .query('books')
            .withIndex('by_user', (q) => q.eq('userId', ownerId))
            .collect();
          const privateIds = new Set(books.filter((book) => book.private).map((book) => book._id));
          const events = ctx.db
            .query('readingEvents')
            .withIndex('by_user_and_at', (q) => q.eq('userId', ownerId))
            .order('desc');
          const readingEvents = [];
          let lastReadAt: number | undefined;
          for await (const event of events) {
            if (privateIds.has(event.bookId)) continue;
            lastReadAt ??= event.at;
            if (event.at < since) break;
            readingEvents.push(event);
          }
          return withProfile(ctx, ownerId, {
            books: await withoutNotes(
              ctx,
              books.filter((book) => !book.private && deriveBookStatus(book) === 'in_progress'),
            ),
            readingEvents,
            lastReadAt,
          });
        }),
    );
  },
});

export const getBook = authenticatedQuery({
  args: { userId: v.string(), id: v.id('books') },
  handler: async (ctx, { userId, id }) => {
    const book = await ctx.db.get(id);
    if (!book || book.userId !== userId || book.private || !(await findShare(ctx, userId, ctx.userId))) {
      throw new NotFoundError('books', id);
    }
    const [owner, detailedBook, readingEvents] = await Promise.all([
      withProfile(ctx, userId, {}),
      withDetails(ctx, book),
      ctx.db
        .query('readingEvents')
        .withIndex('by_book_and_at', (q) => q.eq('bookId', book._id))
        .collect(),
    ]);
    return {
      owner,
      book: omit(detailedBook, ['notes']),
      readingEvents,
    };
  },
});

export const getSharedBook = internalQuery({
  args: { id: v.id('books'), viewerId: v.string() },
  handler: async (ctx, { id, viewerId }) => {
    const book = await ctx.db.get(id);
    if (!book || book.private || !(await findShare(ctx, book.userId, viewerId))) throw new NotFoundError('books', id);
    return book;
  },
});

/** Copies the edition of someone's book, with its cover, into the signed-in user's library as "Want to read". */
export const addToLibrary = authenticatedAction({
  args: { id: v.id('books') },
  returns: v.id('books'),
  handler: async (ctx, { id }): Promise<Id<'books'>> => {
    const book = await ctx.runQuery(internal.readingShares.getSharedBook, { id, viewerId: ctx.userId });
    const blob = book.cover && (await ctx.storage.get(book.cover));
    const cover = blob ? await ctx.storage.store(blob) : undefined;
    return await ctx.runMutation(internal.books.create, {
      ...pick(book, Object.keys(editionFields) as (keyof typeof editionFields)[]),
      userId: ctx.userId,
      cover,
    });
  },
});
