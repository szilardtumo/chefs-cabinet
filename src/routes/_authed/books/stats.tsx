import { api } from '@convex/_generated/api';
import { convexQuery } from '@convex-dev/react-query';
import { useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { groupBy, mean, sortBy, sumBy } from 'es-toolkit';
import { ChartNoAxesColumn } from 'lucide-react';
import { useState } from 'react';
import { z } from 'zod';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Separator } from '@/components/ui/separator';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { UserAvatar } from '@/components/user-avatar';
import { cn } from '@/lib/utils';
import { BookCover } from './-components/book-cover';
import { BookLink } from './-components/book-link';
import { ReaderPicker } from './-components/reader-picker';
import { ReadingActivityCard } from './-components/reading-activity-list';
import {
  countDaysRead,
  formatDaysRead,
  getDaysToFinish,
  getPagesByDay,
  getThisWeek,
  mergeReadingSessions,
} from './-components/reading-days';
import {
  type FinishedBook,
  getStatsBucketKey,
  getStatsBuckets,
  ReadingProgressCharts,
  readerFirstName,
  type StatsBook,
  type StatsReader,
  type StatsReaderRow,
} from './-components/stats-charts';
import { buildYearCalendar, YearActivityGrid, YearActivityLegend } from './-components/year-activity-grid';

export const Route = createFileRoute('/_authed/books/stats')({
  // Books are grouped by the reader's local month and year, which the server can't know
  ssr: false,
  component: BookStatsComponent,
  context: () => ({ title: 'Stats' }),
  validateSearch: z.object({
    year: z
      .union([z.literal('all'), z.number().int()])
      .optional()
      .catch(undefined),
    readers: z.array(z.string()).min(1).optional().catch(undefined),
  }),
});

function BookStatsComponent() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data: shares } = useSuspenseQuery(convexQuery(api.readingShares.get, {}));
  const readerIds = search.readers ?? [
    'me',
    ...shares.shelves.filter((shelf) => shelf.followed).map((shelf) => shelf.userId),
  ];
  const { data: readers } = useSuspenseQuery(convexQuery(api.readingShares.getReaders, { userIds: readerIds }));

  const years = [
    ...new Set(
      readers.flatMap((reader) => [
        ...getFinishedBooks(reader.books, 'all').map((book) => book.completedDate.getFullYear()),
        ...reader.readingEvents.map((event) => new Date(event.at).getFullYear()),
      ]),
    ),
  ].sort((a, b) => b - a);
  const period =
    search.year === 'all' || (search.year && years.includes(search.year)) ? search.year : Math.max(...years);
  const isAll = period === 'all';
  const [single] = readers.length === 1 ? readers : [];
  const names = new Intl.ListFormat('en-US').format(readers.map(readerFirstName));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Reading stats</h1>
          <p className="text-muted-foreground">
            {single
              ? `${single.isMe ? 'Your' : `${readerFirstName(single)}'s`} ${isAll ? 'whole reading history' : `${period} in books`}`
              : `${names}, ${isAll ? 'all time' : `in ${period}`}`}
          </p>
        </div>
        <div className="flex max-w-full flex-wrap items-center gap-2">
          <ReaderPicker
            multiple
            value={readerIds}
            onChange={(ids) =>
              navigate({
                search: (prev) => ({ ...prev, readers: ids }),
                replace: true,
              })
            }
          />
          {years.length > 0 && (
            <Tabs
              value={String(period)}
              className="max-w-full"
              onValueChange={(value) =>
                navigate({
                  search: (prev) => ({ ...prev, year: value === 'all' ? 'all' : Number(value) }),
                  replace: true,
                })
              }
            >
              <TabsList className="max-w-full overflow-x-auto">
                <TabsTrigger value="all">All</TabsTrigger>
                {years.map((year) => (
                  <TabsTrigger key={year} value={String(year)} className="tabular-nums">
                    {year}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          )}
        </div>
      </div>

      {years.length === 0 ? (
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ChartNoAxesColumn />
            </EmptyMedia>
            <EmptyTitle>{readers.length ? 'No stats yet' : "These stats aren't shared with you"}</EmptyTitle>
            {readers.length > 0 && (
              <EmptyDescription>
                {single?.isMe
                  ? 'Log your progress or finish a book to see your reading stats.'
                  : `${names} ${single ? "hasn't" : "haven't"} logged progress or finished a book yet.`}
              </EmptyDescription>
            )}
          </EmptyHeader>
        </Empty>
      ) : (
        <UnifiedStats readers={readers} period={period} years={years} />
      )}
    </div>
  );
}

function getFinishedBooks(books: StatsBook[], period: number | 'all'): FinishedBook[] {
  return books
    .flatMap((book) =>
      book.status === 'done' && book.completedAt !== undefined
        ? [{ ...book, completedAt: book.completedAt, completedDate: new Date(book.completedAt) }]
        : [],
    )
    .filter((book) => period === 'all' || book.completedDate.getFullYear() === period)
    .sort((a, b) => a.completedAt - b.completedAt);
}

/** Unified 2-column bento layout shared by single-reader and multi-reader views. */
function UnifiedStats({ readers, period, years }: { readers: StatsReader[]; period: number | 'all'; years: number[] }) {
  const isSingle = readers.length === 1;
  const calendar = buildYearCalendar(period);
  const inPeriod = (timestamp: number) => period === 'all' || new Date(timestamp).getFullYear() === period;

  const rows: StatsReaderRow[] = sortBy(
    readers.map((reader) => {
      const periodBooks = getFinishedBooks(reader.books, period);
      const daysToFinish = periodBooks.flatMap((book) => {
        const days = getDaysToFinish(book);
        return days === undefined ? [] : [days];
      });
      const ratings = periodBooks.flatMap((book) => (book.rating === undefined ? [] : [book.rating]));
      const pagesByDay = getPagesByDay(reader.readingEvents);
      const periodEvents = reader.readingEvents.filter((event) => inPeriod(event.at));
      const sessionPages = Object.values(groupBy(periodEvents, (event) => event.bookId))
        .flatMap((bookEvents) => mergeReadingSessions(bookEvents))
        .map((session) => session.pagesDelta)
        .filter((pages) => pages > 0);

      return {
        reader,
        periodBooks,
        booksCount: periodBooks.length,
        pagesRead: sumBy(periodBooks, (book) => book.pagesRead || (book.pageCount ?? 0)),
        avgDays: daysToFinish.length ? Math.round(mean(daysToFinish)) : undefined,
        avgRating: ratings.length ? `${mean(ratings).toFixed(1)} ★` : undefined,
        pagesByDay,
        daysThisWeek: countDaysRead(getThisWeek(pagesByDay)),
        daysReadInCalendar: calendar.inRangeDays.filter((day) => (pagesByDay[day.getTime()] ?? 0) > 0).length,
        avgPagesPerSession: sessionPages.length ? Math.round(mean(sessionPages)) : undefined,
        readingNow: reader.books.filter((book) => book.status === 'in_progress'),
      };
    }),
    [(row) => -row.booksCount],
  ).map((row, index) => ({
    ...row,
    key: `reader${index}`,
    color: isSingle ? 'var(--brand)' : `var(--chart-${(index % 6) + 1})`,
  }));

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-6">
        <OverviewCard rows={rows} period={period} years={years} calendar={calendar} />
        <FinishedShelfCard rows={rows} period={period} years={years} />
      </div>
      <div className="flex min-w-0 flex-col gap-6">
        <TopGenresCard rows={rows} />
        <ReadingActivityCard readers={rows.map((row) => row.reader)} period={period} />
      </div>
    </div>
  );
}

function ReadingNowCovers({ reader, books }: { reader: StatsReader; books: StatsBook[] }) {
  if (books.length === 0) return null;
  return (
    <div className="flex items-center gap-1">
      {books.slice(0, 4).map((book) => (
        <BookLink
          key={book._id}
          bookId={book._id}
          userId={reader.isMe ? undefined : reader.userId}
          title={`${book.title}${book.progressPercent === undefined ? '' : ` · ${book.progressPercent}%`}`}
        >
          <BookCover book={book} className="w-7 transition-shadow hover:shadow-md" />
        </BookLink>
      ))}
    </div>
  );
}

/** Merged card holding per-reader summary stats, Reading now covers, full-year circle calendars, and the Books/Pages chart. */
function OverviewCard({
  rows,
  period,
  years,
  calendar,
}: {
  rows: StatsReaderRow[];
  period: number | 'all';
  years: number[];
  calendar: ReturnType<typeof buildYearCalendar>;
}) {
  const { data: settings } = useSuspenseQuery(convexQuery(api.users.getSettings, {}));
  const isSingle = rows.length === 1;
  const [chartModeOverride, setChartModeOverride] = useState<'bar' | 'line'>();
  const chartMode = chartModeOverride ?? (isSingle ? 'bar' : 'line');
  const unit = period === 'all' ? 'year' : 'month';
  const single = isSingle ? rows[0] : undefined;
  const singleGoal = single?.reader.isMe ? settings.weeklyReadingGoal : undefined;
  const singleStats = single
    ? [
        { label: 'Books read', value: single.booksCount },
        { label: 'Pages read', value: single.pagesRead.toLocaleString('en-US') },
        { label: 'Avg. days', value: single.avgDays ?? '–' },
        { label: 'Avg. rating', value: single.avgRating ?? '–' },
        { label: 'This week', value: formatDaysRead(single.daysThisWeek, singleGoal) },
        { label: 'Pages / sess.', value: single.avgPagesPerSession ?? '–' },
      ]
    : [];

  return (
    <Card>
      <CardHeader>
        <CardTitle>{isSingle ? 'Overview' : 'Side by side'}</CardTitle>
        <CardDescription>
          {isSingle
            ? `Summary and daily reading in ${calendar.rangeLabel}`
            : `Summary, daily activity in ${calendar.rangeLabel}, and pace`}
        </CardDescription>
        <CardAction>
          <YearActivityLegend />
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        {single ? (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="grid flex-1 grid-cols-3 gap-x-4 gap-y-3 sm:grid-cols-6">
                {singleStats.map((stat) => (
                  <div key={stat.label}>
                    <p className="text-xs text-muted-foreground">{stat.label}</p>
                    <p className="text-xl font-semibold tabular-nums">{stat.value}</p>
                  </div>
                ))}
              </div>
              <ReadingNowCovers reader={single.reader} books={single.readingNow} />
            </div>

            <YearActivityGrid
              calendar={calendar}
              pagesByDay={single.pagesByDay}
              ariaLabel={`${single.reader.isMe ? 'Your' : `${single.reader.name}'s`} reading activity in ${calendar.rangeLabel}: ${single.daysReadInCalendar} days with reading`}
            />
          </div>
        ) : (
          <div className="flex flex-col divide-y">
            {rows.map((row) => (
              <div key={row.reader.userId} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex min-w-0 flex-col gap-1">
                    <span className="flex items-center gap-2 text-sm font-medium">
                      <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: row.color }} />
                      <UserAvatar user={row.reader} size="sm" className="size-5" />
                      <span>{readerFirstName(row.reader)}</span>
                    </span>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground tabular-nums">
                      <span>
                        <strong className="font-medium text-foreground">{row.booksCount}</strong>{' '}
                        {row.booksCount === 1 ? 'book' : 'books'}
                      </span>
                      <span>
                        <strong className="font-medium text-foreground">{row.pagesRead.toLocaleString('en-US')}</strong>{' '}
                        pages
                      </span>
                      {row.avgDays !== undefined && <span>{row.avgDays}d avg</span>}
                      {row.avgRating !== undefined && <span>{row.avgRating}</span>}
                      <span>
                        {row.daysThisWeek} {row.daysThisWeek === 1 ? 'day' : 'days'} this week
                      </span>
                      {row.avgPagesPerSession !== undefined && <span>{row.avgPagesPerSession}p/session</span>}
                    </div>
                  </div>
                  <ReadingNowCovers reader={row.reader} books={row.readingNow} />
                </div>

                <YearActivityGrid
                  calendar={calendar}
                  pagesByDay={row.pagesByDay}
                  ariaLabel={`${row.reader.isMe ? 'Your' : `${row.reader.name}'s`} reading activity in ${calendar.rangeLabel}: ${row.daysReadInCalendar} days with reading`}
                />
              </div>
            ))}
          </div>
        )}

        <Separator />

        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-medium">{chartMode === 'bar' ? `Books per ${unit}` : 'Pages read'}</h3>
              <p className="text-xs text-muted-foreground">
                {chartMode === 'bar' ? `Finished in each ${unit}` : 'Running total · dots mark finished books'}
              </p>
            </div>
            <Tabs value={chartMode} onValueChange={(next) => setChartModeOverride(next as 'bar' | 'line')}>
              <TabsList className="h-7">
                <TabsTrigger value="bar" className="px-2 text-xs">
                  Books
                </TabsTrigger>
                <TabsTrigger value="line" className="px-2 text-xs">
                  Pages
                </TabsTrigger>
              </TabsList>
            </Tabs>
          </div>
          <ReadingProgressCharts rows={rows} period={period} years={years} mode={chartMode} />
        </div>
      </CardContent>
    </Card>
  );
}

function TopGenresCard({ rows }: { rows: StatsReaderRow[] }) {
  const isSingle = rows.length === 1;
  const genreTotals = new Map<string, { total: number; perReader: Map<string, number> }>();

  for (const row of rows) {
    for (const book of row.periodBooks) {
      for (const genre of book.genres) {
        const entry = genreTotals.get(genre) ?? { total: 0, perReader: new Map<string, number>() };
        entry.total += 1;
        entry.perReader.set(row.key, (entry.perReader.get(row.key) ?? 0) + 1);
        genreTotals.set(genre, entry);
      }
    }
  }

  const topGenres = [...genreTotals.entries()].sort(([, a], [, b]) => b.total - a.total).slice(0, 6);
  const maxTotal = topGenres[0]?.[1].total ?? 0;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Top genres</CardTitle>
        <CardDescription>
          {isSingle ? 'Most-read genres across finished books' : 'Shared genre breakdown across selected readers'}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {topGenres.length === 0 ? (
          <p className="py-12 text-center text-sm text-muted-foreground">No genres on these books yet</p>
        ) : (
          <>
            <div className="flex flex-col gap-3">
              {topGenres.map(([genre, { total, perReader }]) => {
                const breakdown = rows
                  .flatMap((row) => {
                    const count = perReader.get(row.key) ?? 0;
                    return count > 0 ? [`${readerFirstName(row.reader)} ${count}`] : [];
                  })
                  .join(', ');

                return (
                  <div
                    key={genre}
                    className="flex flex-col gap-1"
                    title={isSingle ? undefined : `${genre}: ${breakdown}`}
                  >
                    <div className="flex items-baseline justify-between gap-2 text-sm">
                      <span className="truncate font-medium">{genre}</span>
                      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{total}</span>
                    </div>
                    <div className="flex h-2 w-full overflow-hidden rounded-full bg-muted">
                      {rows.map((row) => {
                        const count = perReader.get(row.key) ?? 0;
                        if (count === 0) return null;
                        return (
                          <div
                            key={row.key}
                            style={{ width: `${(count / maxTotal) * 100}%`, backgroundColor: row.color }}
                            className="h-full transition-all"
                          />
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            {!isSingle && (
              <div className="flex flex-wrap gap-x-4 gap-y-1.5 pt-1 text-xs text-muted-foreground">
                {rows.map((row) => (
                  <span key={row.key} className="flex items-center gap-1.5">
                    <span className="size-2 rounded-full" style={{ backgroundColor: row.color }} />
                    {readerFirstName(row.reader)}
                  </span>
                ))}
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

function FinishedShelfCard({
  rows,
  period,
  years,
}: {
  rows: StatsReaderRow[];
  period: number | 'all';
  years: number[];
}) {
  const isSingle = rows.length === 1;
  const isAll = period === 'all';
  const unit = isAll ? 'year' : 'month';
  const allFinished = rows
    .flatMap((row) => row.periodBooks.map((book) => ({ book, reader: row.reader })))
    .sort((a, b) => a.book.completedAt - b.book.completedAt);
  const itemsByBucket = groupBy(allFinished, ({ book }) => getStatsBucketKey(period, book));
  const buckets = getStatsBuckets(period, years).map((bucket) => {
    const items = itemsByBucket[bucket.key] ?? [];
    return { ...bucket, items, count: items.length };
  });

  const singleReader = isSingle ? rows[0].reader : undefined;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{isAll ? 'Everything finished' : `Finished in ${period}`}</CardTitle>
        <CardDescription>
          {singleReader
            ? `Every book ${singleReader.isMe ? 'you' : readerFirstName(singleReader)} finished, by ${unit}`
            : `Every book finished across selected readers, by ${unit}`}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 2xl:grid-cols-4">
        {buckets.map((bucket) => (
          <div
            key={bucket.key}
            className={cn('flex min-h-28 flex-col gap-2 rounded-lg border p-3', bucket.count === 0 && 'border-dashed')}
          >
            <div className="flex items-baseline justify-between text-sm">
              <span className="font-medium">{bucket.label}</span>
              <span className="tabular-nums text-muted-foreground">{bucket.count}</span>
            </div>
            {bucket.count > 0 ? (
              <div className="flex flex-wrap gap-2.5">
                {bucket.items.map(({ book, reader }) => (
                  <BookLink
                    key={`${reader.userId}:${book._id}`}
                    bookId={book._id}
                    userId={reader.isMe ? undefined : reader.userId}
                    title={isSingle ? book.title : `${book.title} · ${readerFirstName(reader)}`}
                    className="relative"
                  >
                    <BookCover book={book} className="w-10 transition-shadow hover:shadow-lg" />
                    {!isSingle && (
                      <UserAvatar
                        user={reader}
                        size="sm"
                        className="absolute -right-1.5 -bottom-1.5 size-4 text-[8px] ring-1 ring-card"
                      />
                    )}
                  </BookLink>
                ))}
              </div>
            ) : (
              <span className="text-xs text-muted-foreground">Nothing finished</span>
            )}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
