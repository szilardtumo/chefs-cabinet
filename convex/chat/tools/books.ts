import { createTool } from '@convex-dev/agent';
import { DAY, HOUR, MINUTE } from '@convex-dev/rate-limiter';
import { z } from 'zod';
import { api } from '../../_generated/api';
import type { Id } from '../../_generated/dataModel';
import type { ChatToolEnv, ChatToolOutcome } from '../types';

function localDayKey(timestamp: number, timezoneOffset: number) {
  const shifted = new Date(timestamp - timezoneOffset * MINUTE);
  return shifted.toISOString().slice(0, 10);
}

export function createBookTools(env: ChatToolEnv) {
  return {
    listBooks: createTool({
      description: 'List or search books in the user library, optionally filtered by reading status.',
      inputSchema: z.object({
        status: z
          .enum(['not_started', 'in_progress', 'done', 'cancelled'])
          .optional()
          .describe('Optional reading status filter ("not_started" = want to read)'),
        query: z.string().optional().describe('Optional search matched against title, author, genres, or series'),
      }),
      execute: async (ctx, input) => {
        const books = await ctx.runQuery(api.books.getAll, {});
        const query = input.query?.trim().toLowerCase();

        const filtered = books.filter((book) => {
          if (input.status && book.status !== input.status) return false;
          if (query) {
            const haystack = [book.title, book.author, book.seriesName ?? '', ...book.genres].join(' ').toLowerCase();
            return haystack.includes(query);
          }
          return true;
        });

        return {
          total: filtered.length,
          books: filtered.map((b) => ({
            id: b._id,
            title: b.title,
            author: b.author,
            status: b.status,
            pagesRead: b.pagesRead,
            pageCount: b.pageCount,
            progressPercent: b.pageCount ? Math.round((b.pagesRead / b.pageCount) * 100) : null,
            rating: b.rating,
            genres: b.genres,
            seriesName: b.seriesName,
            seriesPosition: b.seriesPosition,
            notes: b.notes,
            startedAt: b.startedAt ? localDayKey(b.startedAt, env.timezoneOffset) : null,
            completedAt: b.completedAt ? localDayKey(b.completedAt, env.timezoneOffset) : null,
            private: b.private ?? false,
          })),
        };
      },
    }),

    getReadingStats: createTool({
      description:
        'Compute reading statistics from reading events and books (pages read, active reading days, weekly goal progress, books finished, recent sessions).',
      inputSchema: z.object({
        daysBack: z
          .number()
          .int()
          .min(1)
          .max(3650)
          .optional()
          .describe('Optional rolling window in days (e.g. 7, 30, 365). Omit for year-to-date + all-time summary.'),
      }),
      execute: async (ctx, input) => {
        const [events, books, settings] = await Promise.all([
          ctx.runQuery(api.readingEvents.getAll, {}),
          ctx.runQuery(api.books.getAll, {}),
          ctx.runQuery(api.users.getSettings, {}),
        ]);

        const booksById = new Map(books.map((b) => [String(b._id), b]));
        const todayLocal = new Date(Date.now() - env.timezoneOffset * MINUTE);
        const startOfYearTs = Date.UTC(todayLocal.getUTCFullYear(), 0, 1) + env.timezoneOffset * MINUTE;
        const windowStart = input.daysBack ? env.localMidnight - (input.daysBack - 1) * DAY : startOfYearTs;

        const windowEvents = events.filter((e) => e.at >= windowStart);
        const pagesInWindow = windowEvents.reduce((sum, e) => sum + e.pagesDelta, 0);
        const activeDaysInWindow = new Set(
          windowEvents.filter((e) => e.pagesDelta > 0).map((e) => localDayKey(e.at, env.timezoneOffset)),
        ).size;

        // Last 7 days (including today) for weekly reading goal progress
        const last7Start = env.localMidnight - 6 * DAY;
        const last7Days = new Set(
          events
            .filter((e) => e.at >= last7Start && e.pagesDelta > 0)
            .map((e) => localDayKey(e.at, env.timezoneOffset)),
        ).size;

        const booksFinishedInWindow = books
          .filter((b) => b.completedAt !== undefined && b.completedAt >= windowStart)
          .map((b) => ({
            title: b.title,
            author: b.author,
            rating: b.rating,
            completedOn: b.completedAt ? localDayKey(b.completedAt, env.timezoneOffset) : null,
          }));

        const recentSessions = events
          .slice(-10)
          .reverse()
          .map((e) => ({
            date: localDayKey(e.at, env.timezoneOffset),
            bookTitle: booksById.get(String(e.bookId))?.title ?? 'Unknown book',
            pagesDelta: e.pagesDelta,
            pagesRead: e.pagesRead,
          }));

        return {
          window: input.daysBack ? `last ${input.daysBack} days` : `year ${todayLocal.getUTCFullYear()}`,
          pagesReadInWindow: pagesInWindow,
          activeReadingDaysInWindow: activeDaysInWindow,
          booksFinishedInWindow,
          totalBooksInLibrary: books.length,
          currentlyReadingCount: books.filter((b) => b.status === 'in_progress').length,
          totalFinishedAllTime: books.filter((b) => b.status === 'done').length,
          weeklyReadingGoalDays: settings.weeklyReadingGoal ?? null,
          readingDaysLast7Days: last7Days,
          recentSessions,
        };
      },
    }),

    listFriendsReading: createTool({
      description: 'Check what followed reading friends are currently reading and their recent pages (last 30 days).',
      inputSchema: z.object({}),
      execute: async (ctx) => {
        const friends = await ctx.runQuery(api.readingShares.friends, { since: Date.now() - 30 * DAY });
        return {
          friends: friends.map((friend) => ({
            name: friend.name,
            lastReadOn: friend.lastReadAt ? localDayKey(friend.lastReadAt, env.timezoneOffset) : null,
            pagesLast30Days: friend.readingEvents.reduce((sum, e) => sum + e.pagesDelta, 0),
            currentlyReading: friend.books.map((b) => ({
              title: b.title,
              author: b.author,
              pagesRead: b.pagesRead,
              pageCount: b.pageCount,
            })),
          })),
        };
      },
    }),

    searchBookCatalog: createTool({
      description: 'Search the external Hardcover book catalog by title or author.',
      inputSchema: z.object({
        query: z.string().describe('Title and/or author to search'),
      }),
      execute: async (ctx, { query }) => {
        const results = await ctx.runAction(api.bookLookup.searchBooks, { query });
        return { results: results.slice(0, 8) };
      },
    }),

    getBookEditions: createTool({
      description: 'List catalog editions for a Hardcover bookId or an ISBN so a specific edition can be added.',
      inputSchema: z.object({
        bookId: z.number().int().optional().describe('Hardcover bookId from searchBookCatalog'),
        isbn: z.string().optional().describe('ISBN-10 or ISBN-13'),
      }),
      execute: async (ctx, { bookId, isbn }) => {
        const editions = await ctx.runAction(api.bookLookup.getEditions, { bookId, isbn });
        return { editions: editions.slice(0, 8) };
      },
    }),

    addBookFromCatalog: createTool({
      description:
        'Add a book edition from the catalog to the user library as "Not started" (Want to read). Pass editionId from getBookEditions or an ISBN.',
      inputSchema: z.object({
        editionId: z.number().int().optional().describe('Hardcover editionId from getBookEditions'),
        isbn: z.string().optional().describe('ISBN-10 or ISBN-13'),
        title: z.string().describe('Book title for the summary'),
      }),
      execute: async (ctx, { editionId, isbn, title }): Promise<ChatToolOutcome & { bookId: string }> => {
        const id = await ctx.runAction(api.bookLookup.addBook, { editionId, isbn });
        return {
          bookId: id,
          summary: `Added "${title}" to your reading list`,
          link: { path: `/books?book=${id}`, label: title },
          undo: { type: 'book', id },
        };
      },
    }),

    logReadingProgress: createTool({
      description:
        'Log reading progress on a book. Pass either pagesReadNow ("read 20 pages") or currentPage ("at page 120").',
      inputSchema: z.object({
        bookId: z.string().describe('Book ID from listBooks'),
        pagesReadNow: z.number().int().optional().describe('Pages read in this session'),
        currentPage: z.number().int().optional().describe('Absolute page reached'),
        daysAgo: z.number().int().min(0).default(0).describe('0 for today, 1 for yesterday, etc.'),
      }),
      execute: async (ctx, input): Promise<ChatToolOutcome> => {
        const bookId = input.bookId as Id<'books'>;
        const book = await ctx.runQuery(api.books.getById, { id: bookId });
        const pagesRead = input.currentPage ?? book.pagesRead + (input.pagesReadNow ?? 0);
        const eventId = await ctx.runMutation(api.books.updateProgress, {
          id: bookId,
          pagesRead,
          readOn: input.daysAgo > 0 ? env.localMidnight - input.daysAgo * DAY + 12 * HOUR : undefined,
        });
        const delta = pagesRead - book.pagesRead;
        const daySuffix = input.daysAgo === 0 ? '' : input.daysAgo === 1 ? ' yesterday' : ` ${input.daysAgo} days ago`;

        return {
          summary: `${book.title}: page ${pagesRead} (${delta >= 0 ? '+' : ''}${delta} pages${daySuffix})`,
          link: { path: `/books?book=${bookId}`, label: book.title },
          undo: eventId ? { type: 'reading', eventId } : undefined,
        };
      },
    }),

    updateBookStatus: createTool({
      description: 'Change a book status (not_started, in_progress, done, or cancelled).',
      inputSchema: z.object({
        bookId: z.string().describe('Book ID from listBooks'),
        status: z.enum(['not_started', 'in_progress', 'done', 'cancelled']),
      }),
      execute: async (ctx, input): Promise<ChatToolOutcome> => {
        const bookId = input.bookId as Id<'books'>;
        const before = await ctx.runQuery(api.books.getById, { id: bookId });
        const eventId = await ctx.runMutation(api.books.setStatus, {
          id: bookId,
          status: input.status,
        });

        const labels: Record<typeof input.status, string> = {
          not_started: 'Not started',
          in_progress: 'Currently reading',
          done: 'Finished',
          cancelled: 'Stopped reading',
        };

        return {
          summary: `Marked "${before.title}" as ${labels[input.status]}`,
          link: { path: `/books?book=${bookId}`, label: before.title },
          undo: {
            type: 'bookStatus',
            id: bookId,
            startedAt: before.startedAt,
            completedAt: before.completedAt,
            cancelledAt: before.cancelledAt,
            pagesRead: before.pagesRead,
            eventId,
          },
        };
      },
    }),

    updateBookDetails: createTool({
      description: 'Update rating, notes, genres, or private flag on a book.',
      inputSchema: z.object({
        bookId: z.string().describe('Book ID from listBooks'),
        rating: z.number().min(0.5).max(5).nullable().optional().describe('Rating from 0.5 to 5, or null to clear'),
        notes: z.string().nullable().optional().describe('Personal notes, or null to clear'),
        genres: z.array(z.string()).optional(),
        private: z.boolean().optional().describe('Hide book from reading friends'),
      }),
      execute: async (ctx, input): Promise<ChatToolOutcome> => {
        const bookId = input.bookId as Id<'books'>;
        const before = await ctx.runQuery(api.books.getById, { id: bookId });
        await ctx.runMutation(api.books.updateDetails, {
          id: bookId,
          rating: input.rating,
          notes: input.notes,
          genres: input.genres,
          private: input.private,
        });

        return {
          summary: `Updated details for "${before.title}"`,
          link: { path: `/books?book=${bookId}`, label: before.title },
          undo: {
            type: 'bookDetails',
            id: bookId,
            genres: before.genres,
            rating: before.rating ?? null,
            notes: before.notes ?? null,
            private: before.private,
          },
        };
      },
    }),

    removeBook: createTool({
      description: 'Permanently delete a book and all its reading events. Always confirm with the user first.',
      needsApproval: true,
      inputSchema: z.object({
        bookId: z.string().describe('Book ID to delete'),
        title: z.string().describe('Title of the book being deleted, shown in the confirmation prompt'),
      }),
      execute: async (ctx, { bookId, title }): Promise<ChatToolOutcome> => {
        await ctx.runMutation(api.books.remove, { id: bookId as Id<'books'> });
        return {
          summary: `Deleted book "${title}"`,
          link: { path: '/books', label: 'Books' },
        };
      },
    }),
  };
}
