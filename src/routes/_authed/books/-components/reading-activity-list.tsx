import type { Id } from '@convex/_generated/dataModel';
import { intlFormatDistance } from 'date-fns';
import { groupBy } from 'es-toolkit';
import { Star } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { UserAvatar } from '@/components/user-avatar';
import { BookCover } from './book-cover';
import { BookLink } from './book-link';
import { BookProgressBar } from './book-progress-bar';
import { getDaysToFinish, mergeReadingSessions, SESSION_GAP_MS } from './reading-days';
import { readerFirstName, type StatsBook, type StatsReader } from './stats-charts';

const INITIAL_ACTIVITY_COUNT = 8;

type ReadingActivityItem = {
  id: string;
  userId: string;
  isMe: boolean;
  name: string;
  imageUrl?: string;
  at: number;
  pagesDelta: number;
  pagesBefore: number;
  pagesAfter: number;
  finished: boolean;
  book: {
    _id: Id<'books'>;
    title: string;
    coverUrl: string | null;
    pagesRead: number;
    pageCount?: number;
    rating?: number;
    startedAt?: number;
    completedAt?: number;
  };
};

function buildActivityItems(readers: StatsReader[], period: number | 'all'): ReadingActivityItem[] {
  const inPeriod = (timestamp: number) => period === 'all' || new Date(timestamp).getFullYear() === period;
  const items: ReadingActivityItem[] = [];

  for (const reader of readers) {
    const booksById = new Map(reader.books.map((book) => [book._id, book]));
    const periodEvents = reader.readingEvents.filter((event) => inPeriod(event.at));
    const eventsByBook = groupBy(periodEvents, (event) => event.bookId);
    const finishedBookIds = new Set<string>();

    for (const [bookId, events] of Object.entries(eventsByBook)) {
      const book = booksById.get(bookId as StatsBook['_id']);
      if (!book) continue;
      const sessions = mergeReadingSessions(events);
      // `mergeReadingSessions` returns newest first; fold completion into the latest session if it matches
      const latest = sessions[0];
      if (
        book.status === 'done' &&
        book.completedAt !== undefined &&
        inPeriod(book.completedAt) &&
        latest &&
        !latest.finished &&
        (Math.abs(book.completedAt - latest.at) < SESSION_GAP_MS ||
          (book.pageCount !== undefined && latest.pagesAfter >= book.pageCount))
      ) {
        latest.finished = true;
      }
      if (sessions.some((session) => session.finished)) finishedBookIds.add(bookId);
      for (const session of sessions) {
        items.push({
          ...session,
          userId: reader.userId,
          isMe: reader.isMe,
          name: reader.name,
          imageUrl: reader.imageUrl,
          book,
        });
      }
    }

    for (const book of reader.books) {
      if (
        book.status === 'done' &&
        book.completedAt !== undefined &&
        inPeriod(book.completedAt) &&
        !finishedBookIds.has(book._id)
      ) {
        const pages = book.pagesRead || book.pageCount || 0;
        items.push({
          id: `finish:${book._id}`,
          userId: reader.userId,
          isMe: reader.isMe,
          name: reader.name,
          imageUrl: reader.imageUrl,
          at: book.completedAt,
          pagesDelta: 0,
          pagesBefore: pages,
          pagesAfter: pages,
          finished: true,
          book,
        });
      }
    }
  }

  return items.sort((a, b) => b.at - a.at);
}

/** Chronological reading session feed for the selected readers and period on `/books/stats`. */
export function ReadingActivityCard({ readers, period }: { readers: StatsReader[]; period: number | 'all' }) {
  const resetKey = `${period}:${readers.map((reader) => reader.userId).join(',')}`;
  return <ReadingActivityCardInner key={resetKey} readers={readers} period={period} />;
}

function ReadingActivityCardInner({ readers, period }: { readers: StatsReader[]; period: number | 'all' }) {
  const [visibleCount, setVisibleCount] = useState(INITIAL_ACTIVITY_COUNT);
  const items = buildActivityItems(readers, period);
  const visibleItems = items.slice(0, visibleCount);
  const now = new Date();

  return (
    <Card>
      <CardHeader>
        <CardTitle>Reading activity</CardTitle>
        <CardDescription>
          Recent reading sessions {period === 'all' ? 'across all time' : `in ${period}`}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {visibleItems.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">
            {period === 'all' ? 'No reading activity yet.' : `No reading activity logged in ${period}.`}
          </p>
        ) : (
          <div className="flex flex-col gap-2">
            {visibleItems.map((session) => {
              const readerName = readerFirstName(session);
              const pageCount = session.book.pageCount;
              const beforePercent = pageCount
                ? Math.min(100, Math.round((session.pagesBefore / pageCount) * 100))
                : undefined;
              const afterPercent = pageCount
                ? Math.min(100, Math.round((session.pagesAfter / pageCount) * 100))
                : undefined;
              const daysToFinish = session.finished ? getDaysToFinish(session.book) : undefined;
              const totalPages = session.book.pagesRead || session.book.pageCount;

              return (
                <BookLink
                  key={session.id}
                  bookId={session.book._id}
                  userId={session.isMe ? undefined : session.userId}
                  className="group flex items-start gap-2.5 rounded-lg border p-2.5 transition-colors hover:bg-muted/50"
                >
                  <UserAvatar user={session} size="sm" className="mt-0.5 shrink-0" />
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <p className="text-sm leading-snug">
                      <span className="font-medium">{readerName}</span>{' '}
                      {session.finished ? (
                        <>
                          finished <span className="font-medium group-hover:underline">{session.book.title}</span>
                        </>
                      ) : session.pagesBefore === 0 ? (
                        <>
                          started <span className="font-medium group-hover:underline">{session.book.title}</span>
                          {session.pagesDelta > 0 && (
                            <span className="font-medium text-brand-strong tabular-nums">
                              {' '}
                              · +{session.pagesDelta}p
                            </span>
                          )}
                        </>
                      ) : (
                        <>
                          read{' '}
                          <span className="font-medium text-brand-strong tabular-nums">
                            +{session.pagesDelta} {session.pagesDelta === 1 ? 'page' : 'pages'}
                          </span>{' '}
                          of <span className="font-medium group-hover:underline">{session.book.title}</span>
                        </>
                      )}
                      <span className="text-xs text-muted-foreground">
                        {' '}
                        · {intlFormatDistance(session.at, now, { locale: 'en-US' })}
                      </span>
                    </p>

                    {session.finished ? (
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground tabular-nums">
                        {session.book.rating !== undefined && (
                          <span className="flex items-center gap-0.5 font-medium text-brand">
                            <Star className="size-3 fill-current" />
                            {session.book.rating}
                          </span>
                        )}
                        {daysToFinish !== undefined && (
                          <span>
                            read in {daysToFinish} {daysToFinish === 1 ? 'day' : 'days'}
                          </span>
                        )}
                        {totalPages ? <span>{totalPages} pages</span> : null}
                      </div>
                    ) : beforePercent !== undefined && afterPercent !== undefined ? (
                      <div className="flex items-center gap-2 text-xs text-muted-foreground tabular-nums">
                        <BookProgressBar
                          value={afterPercent}
                          delta={Math.max(0, afterPercent - beforePercent)}
                          className="max-w-44 flex-1"
                        />
                        <span>
                          {beforePercent}% → {afterPercent}%
                        </span>
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground tabular-nums">
                        p. {session.pagesBefore} → {session.pagesAfter}
                      </span>
                    )}
                  </div>
                  <BookCover book={session.book} className="w-8 shrink-0" />
                </BookLink>
              );
            })}
          </div>
        )}

        {items.length > INITIAL_ACTIVITY_COUNT && (
          <div className="flex items-center gap-2">
            {visibleCount < items.length && (
              <Button variant="outline" size="sm" onClick={() => setVisibleCount((count) => count + 15)}>
                Show more ({items.length - visibleCount} remaining)
              </Button>
            )}
            {visibleCount > INITIAL_ACTIVITY_COUNT && (
              <Button variant="ghost" size="sm" onClick={() => setVisibleCount(INITIAL_ACTIVITY_COUNT)}>
                Show fewer
              </Button>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
