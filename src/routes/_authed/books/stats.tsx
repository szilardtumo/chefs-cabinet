import { api } from '@convex/_generated/api';
import { convexQuery } from '@convex-dev/react-query';
import { useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import type { FunctionReturnType } from 'convex/server';
import { differenceInDays, eachDayOfInterval, endOfYear, format, startOfDay, startOfToday } from 'date-fns';
import { countBy, groupBy, mean, range, sortBy, sumBy } from 'es-toolkit';
import { ChartNoAxesColumn } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, LabelList, Line, LineChart, Pie, PieChart, XAxis, YAxis } from 'recharts';
import { z } from 'zod';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  type ChartConfig,
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from '@/components/ui/chart';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { UserAvatar } from '@/components/user-avatar';
import { cn } from '@/lib/utils';
import { BookCover } from './-components/book-cover';
import { ReaderPicker } from './-components/reader-picker';
import { countDaysRead, formatDaysRead, getPagesByDay, getThisWeek } from './-components/reading-days';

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

const MONTHS = Array.from({ length: 12 }, (_, month) =>
  new Date(2000, month).toLocaleString('en-US', { month: 'short' }),
);

const booksChartConfig = {
  count: { label: 'Books', color: 'var(--brand)' },
} satisfies ChartConfig;

const pagesChartConfig = {
  pages: { label: 'Pages', color: 'var(--brand)' },
} satisfies ChartConfig;

// Someone's shared book, which has all a book of the user has but the notes
type Reader = FunctionReturnType<typeof api.readingShares.getReaders>[number];
type StatsBook = Reader['books'][number];

const firstName = (reader: Reader) => (reader.isMe ? 'You' : reader.name.split(' ')[0]);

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
  const names = new Intl.ListFormat('en-US').format(readers.map(firstName));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Reading stats</h1>
          <p className="text-muted-foreground">
            {single
              ? `${single.isMe ? 'Your' : `${firstName(single)}'s`} ${isAll ? 'whole reading history' : `${period} in books`}`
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
      ) : single ? (
        <Stats reader={single} period={period} years={years} />
      ) : (
        <Comparison readers={readers} period={period} />
      )}
    </div>
  );
}

function getFinishedBooks(books: StatsBook[], period: number | 'all') {
  return books
    .flatMap((book) =>
      book.status === 'done' && book.completedAt !== undefined
        ? [{ ...book, completedAt: book.completedAt, completedDate: new Date(book.completedAt) }]
        : [],
    )
    .filter((book) => period === 'all' || book.completedDate.getFullYear() === period)
    .sort((a, b) => a.completedAt - b.completedAt);
}

function getTiles(periodBooks: ReturnType<typeof getFinishedBooks>) {
  // Books marked finished without a start date get both dates set at once, which says nothing about reading time
  const daysToFinish = periodBooks.flatMap((book) =>
    book.startedAt === undefined || book.startedAt === book.completedAt
      ? []
      : [Math.max(1, differenceInDays(book.completedAt, book.startedAt))],
  );
  const ratings = periodBooks.flatMap((book) => (book.rating === undefined ? [] : [book.rating]));
  return [
    { label: 'Books read', value: periodBooks.length },
    // Books marked finished without logging progress still count their full length
    {
      label: 'Pages read',
      value: sumBy(periodBooks, (book) => book.pagesRead || (book.pageCount ?? 0)).toLocaleString('en-US'),
    },
    { label: 'Avg. days to finish', value: daysToFinish.length ? Math.round(mean(daysToFinish)) : '–' },
    { label: 'Avg. rating', value: ratings.length ? `${mean(ratings).toFixed(1)} ★` : '–' },
  ];
}

/** The months of a year, or the years from the first to the last given, to group finished books by. */
function getBuckets(period: number | 'all', years: number[]) {
  return period === 'all'
    ? range(Math.min(...years), Math.max(...years) + 1).map((key) => ({ key, label: String(key) }))
    : MONTHS.map((label, key) => ({ key, label }));
}

const bucketKey = (period: number | 'all', book: { completedDate: Date }) =>
  period === 'all' ? book.completedDate.getFullYear() : book.completedDate.getMonth();

/** Several readers side by side: their numbers in one table, and the books they finished over the period. */
function Comparison({ readers, period }: { readers: Reader[]; period: number | 'all' }) {
  const rows = sortBy(
    readers.map((reader, index) => {
      const periodBooks = getFinishedBooks(reader.books, period);
      return {
        reader,
        key: `reader${index}`,
        periodBooks,
        tiles: getTiles(periodBooks),
        daysThisWeek: countDaysRead(getThisWeek(getPagesByDay(reader.readingEvents))),
        readingNow: reader.books.filter((book) => book.status === 'in_progress'),
      };
    }),
    [(row) => -row.periodBooks.length],
  );
  const now = new Date();
  // The current year stops at this month, so the lines don't run flat into the future
  const buckets = getBuckets(
    period,
    rows.flatMap((row) => row.periodBooks.map((book) => book.completedDate.getFullYear())),
  ).filter((bucket) => period !== now.getFullYear() || bucket.key <= now.getMonth());
  const chartData = buckets.map((bucket) => ({
    label: bucket.label,
    ...Object.fromEntries(
      rows.map((row) => [row.key, row.periodBooks.filter((book) => bucketKey(period, book) <= bucket.key).length]),
    ),
  }));
  const chartConfig = Object.fromEntries(
    rows.map((row, index) => [row.key, { label: firstName(row.reader), color: `var(--chart-${(index % 5) + 1})` }]),
  ) satisfies ChartConfig;

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Side by side</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Reader</TableHead>
                {rows[0].tiles.map((tile) => (
                  <TableHead key={tile.label} className="text-right">
                    {tile.label}
                  </TableHead>
                ))}
                <TableHead className="text-right">This week</TableHead>
                <TableHead>Reading now</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map(({ reader, tiles, daysThisWeek, readingNow }) => (
                <TableRow key={reader.userId}>
                  <TableCell>
                    <span className="flex items-center gap-2 font-medium">
                      <UserAvatar user={reader} size="sm" />
                      {firstName(reader)}
                    </span>
                  </TableCell>
                  {tiles.map((tile) => (
                    <TableCell key={tile.label} className="text-right tabular-nums">
                      {tile.value}
                    </TableCell>
                  ))}
                  <TableCell className="text-right tabular-nums">
                    {daysThisWeek} {daysThisWeek === 1 ? 'day' : 'days'}
                  </TableCell>
                  <TableCell>
                    <span className="flex gap-1">
                      {readingNow.slice(0, 4).map((book) => (
                        <span
                          key={book._id}
                          title={`${book.title}${book.progressPercent === undefined ? '' : ` · ${book.progressPercent}%`}`}
                        >
                          <BookCover book={book} className="w-7" />
                        </span>
                      ))}
                    </span>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Books finished</CardTitle>
          <CardDescription>The running total, by {period === 'all' ? 'year' : 'month'}</CardDescription>
        </CardHeader>
        <CardContent>
          <ChartContainer config={chartConfig} className="aspect-auto h-64 w-full">
            <LineChart accessibilityLayer data={chartData} margin={{ top: 8, right: 24 }}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} />
              <YAxis tickLine={false} axisLine={false} width={32} allowDecimals={false} />
              <ChartTooltip content={<ChartTooltipContent />} />
              <ChartLegend content={<ChartLegendContent />} />
              {rows.map((row) => (
                <Line
                  key={row.key}
                  dataKey={row.key}
                  type="monotone"
                  stroke={`var(--color-${row.key})`}
                  strokeWidth={2}
                  dot={false}
                />
              ))}
            </LineChart>
          </ChartContainer>
        </CardContent>
      </Card>
    </>
  );
}

/** One reader's stats; covers link to the books when they're the user's own. */
function Stats({ reader, period, years }: { reader: Reader; period: number | 'all'; years: number[] }) {
  const name = reader.isMe ? undefined : firstName(reader);
  const isAll = period === 'all';
  const unit = isAll ? 'year' : 'month';
  const periodBooks = getFinishedBooks(reader.books, period);
  const booksByBucket = groupBy(periodBooks, (book) => bucketKey(period, book));
  // All time includes years without a finished book, like a single year includes empty months
  const buckets = getBuckets(period, years).map((bucket) => {
    const bucketBooks = booksByBucket[bucket.key] ?? [];
    return { ...bucket, books: bucketBooks, count: bucketBooks.length };
  });
  // Books carry several genres each, so a catch-all slice would dwarf the top genres; show only those
  const genreData = Object.entries(
    countBy(
      periodBooks.flatMap((book) => book.genres),
      (genre) => genre,
    ),
  )
    .sort(([, a], [, b]) => b - a)
    .slice(0, 6)
    // Chart config keys become CSS variables, so slices use generated keys instead of genre names
    .map(([genre, count], index) => ({ key: `genre${index}`, genre, count, fill: `var(--chart-${index + 1})` }));
  const genresChartConfig = Object.fromEntries(
    genreData.map((slice) => [slice.key, { label: slice.genre, color: slice.fill }]),
  ) satisfies ChartConfig;

  return (
    <>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {getTiles(periodBooks).map((tile) => (
          <Card key={tile.label}>
            <CardHeader>
              <CardDescription>{tile.label}</CardDescription>
              <CardTitle className="text-3xl tabular-nums">{tile.value}</CardTitle>
            </CardHeader>
          </Card>
        ))}
      </div>

      <PagesPerDayCard reader={reader} period={period} />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Books per {unit}</CardTitle>
          </CardHeader>
          <CardContent>
            <ChartContainer config={booksChartConfig} className="aspect-auto h-56 w-full">
              <BarChart accessibilityLayer data={buckets} margin={{ top: 20 }}>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} />
                <ChartTooltip cursor={false} content={<ChartTooltipContent />} />
                <Bar
                  dataKey="count"
                  fill="var(--color-count)"
                  fillOpacity={0.7}
                  activeBar={{ fillOpacity: 1 }}
                  radius={4}
                >
                  <LabelList
                    position="top"
                    offset={8}
                    className="fill-muted-foreground"
                    fontSize={12}
                    formatter={(value) => value || ''}
                  />
                </Bar>
              </BarChart>
            </ChartContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Top genres</CardTitle>
          </CardHeader>
          <CardContent>
            {genreData.length === 0 ? (
              <p className="py-12 text-center text-sm text-muted-foreground">No genres on these books yet</p>
            ) : (
              <ChartContainer config={genresChartConfig} className="aspect-auto h-64 w-full">
                <PieChart>
                  <ChartTooltip content={<ChartTooltipContent nameKey="key" hideLabel />} />
                  <Pie
                    data={genreData}
                    dataKey="count"
                    nameKey="key"
                    innerRadius="40%"
                    outerRadius="65%"
                    stroke="var(--card)"
                    strokeWidth={2}
                    labelLine={{ stroke: 'var(--muted-foreground)' }}
                    label={({ payload, x, y, textAnchor }) => (
                      <text
                        x={x}
                        y={y}
                        textAnchor={textAnchor}
                        dominantBaseline="central"
                        className="fill-foreground text-xs"
                      >
                        {payload.genre}
                      </text>
                    )}
                  />
                </PieChart>
              </ChartContainer>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{isAll ? 'Everything finished' : `Finished in ${period}`}</CardTitle>
          <CardDescription>
            Every book {name ?? 'you'} finished, by {unit}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {buckets.map((bucket) => (
            <div
              key={bucket.key}
              className={cn(
                'flex min-h-28 flex-col gap-2 rounded-lg border p-3',
                bucket.count === 0 && 'border-dashed',
              )}
            >
              <div className="flex items-baseline justify-between text-sm">
                <span className="font-medium">{bucket.label}</span>
                <span className="tabular-nums text-muted-foreground">{bucket.count}</span>
              </div>
              {bucket.count > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {bucket.books.map((book) =>
                    reader.isMe ? (
                      <Link key={book._id} to="/books/$bookId" params={{ bookId: book._id }} title={book.title}>
                        <BookCover book={book} className="w-10 transition-shadow hover:shadow-lg" />
                      </Link>
                    ) : (
                      <BookCover key={book._id} book={book} className="w-10" />
                    ),
                  )}
                </div>
              ) : (
                <span className="text-xs text-muted-foreground">Nothing finished</span>
              )}
            </div>
          ))}
        </CardContent>
      </Card>
    </>
  );
}

function PagesPerDayCard({ reader, period }: { reader: Reader; period: number | 'all' }) {
  const { readingEvents } = reader;
  const name = reader.isMe ? undefined : firstName(reader);
  const { data: settings } = useSuspenseQuery(convexQuery(api.users.getSettings, {}));
  const goal = reader.isMe ? settings.weeklyReadingGoal : undefined;
  const pagesByDay = getPagesByDay(readingEvents);
  const today = startOfToday();
  const daysThisWeek = countDaysRead(getThisWeek(pagesByDay));

  // Starts at the first logged reading, so days before tracking existed don't show as days without reading
  const firstDay = readingEvents.length ? startOfDay(readingEvents[0].at) : undefined;
  const periodStart = period === 'all' ? firstDay : firstDay && new Date(Math.max(+firstDay, +new Date(period, 0)));
  const periodEnd = period === 'all' ? today : new Date(Math.min(+today, +startOfDay(endOfYear(new Date(period, 0)))));
  const days =
    periodStart && periodStart <= periodEnd
      ? eachDayOfInterval({ start: periodStart, end: periodEnd }).map((day) => ({
          day: day.getTime(),
          pages: pagesByDay[day.getTime()] ?? 0,
        }))
      : [];

  // A session is a run of updates on one book less than 30 minutes apart
  const periodEvents = readingEvents.filter(
    (event) => days.length && event.at >= days[0].day && startOfDay(event.at) <= periodEnd,
  );
  const sessionPages: number[] = [];
  for (const bookEvents of Object.values(groupBy(periodEvents, (event) => event.bookId))) {
    let previousAt = Number.NEGATIVE_INFINITY;
    for (const event of bookEvents) {
      if (event.at - previousAt >= 30 * 60 * 1000) sessionPages.push(0);
      sessionPages[sessionPages.length - 1] += event.pagesDelta;
      previousAt = event.at;
    }
  }
  const readingSessions = sessionPages.filter((pages) => pages > 0);

  const stats = [
    {
      label: 'This week',
      value: formatDaysRead(daysThisWeek, goal),
    },
    { label: 'Days with reading', value: days.filter((day) => day.pages > 0).length },
    { label: 'Pages per session', value: readingSessions.length ? Math.round(mean(readingSessions)) : '–' },
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle>Pages per day</CardTitle>
        <CardDescription>The pages {name ?? 'you'} logged on each day</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {readingEvents.length === 0 ? (
          <p className="py-12 text-center text-sm text-muted-foreground">
            {name ? `${name} hasn't logged any reading yet` : 'Log your progress on a book to see the days you read'}
          </p>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-4">
              {stats.map((stat) => (
                <div key={stat.label}>
                  <p className="text-sm text-muted-foreground">{stat.label}</p>
                  <p className="text-2xl font-semibold tabular-nums">{stat.value}</p>
                </div>
              ))}
            </div>
            {days.length === 0 ? (
              <p className="py-12 text-center text-sm text-muted-foreground">No reading logged in {period}</p>
            ) : (
              <ChartContainer config={pagesChartConfig} className="aspect-auto h-56 w-full">
                <LineChart accessibilityLayer data={days} margin={{ top: 8, right: 24 }}>
                  <CartesianGrid vertical={false} />
                  <XAxis
                    dataKey="day"
                    type="number"
                    scale="time"
                    domain={['dataMin', 'dataMax']}
                    tickFormatter={(day: number) => format(day, period === 'all' ? 'MMM yyyy' : 'MMM d')}
                    tickLine={false}
                    axisLine={false}
                    tickMargin={8}
                    minTickGap={32}
                  />
                  <YAxis tickLine={false} axisLine={false} width={40} allowDecimals={false} />
                  <ChartTooltip
                    content={
                      <ChartTooltipContent
                        labelFormatter={(_, payload) => format(payload[0].payload.day, 'EEE, MMM d, yyyy')}
                        formatter={(value) => <span className="tabular-nums">{value} pages</span>}
                      />
                    }
                  />
                  <Line dataKey="pages" type="monotone" stroke="var(--color-pages)" strokeWidth={2} dot={false} />
                </LineChart>
              </ChartContainer>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
