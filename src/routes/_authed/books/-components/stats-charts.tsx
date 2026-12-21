import type { api } from '@convex/_generated/api';
import type { FunctionReturnType } from 'convex/server';
import { format, startOfDay, startOfToday, subDays } from 'date-fns';
import { range } from 'es-toolkit';
import { Bar, BarChart, CartesianGrid, LabelList, Line, LineChart, XAxis, YAxis } from 'recharts';
import {
  type ChartConfig,
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from '@/components/ui/chart';
import { getPagesByDay } from './reading-days';

export type StatsReader = FunctionReturnType<typeof api.readingShares.getReaders>[number];
export type StatsBook = StatsReader['books'][number];
export type FinishedBook = StatsBook & { completedAt: number; completedDate: Date };

export type StatsReaderRow = {
  reader: StatsReader;
  key: string;
  color: string;
  periodBooks: FinishedBook[];
  booksCount: number;
  pagesRead: number;
  avgDays?: number;
  avgRating?: string;
  pagesByDay: Record<number, number>;
  daysThisWeek: number;
  daysReadInCalendar: number;
  avgPagesPerSession?: number;
  readingNow: StatsBook[];
};

const MONTHS = Array.from({ length: 12 }, (_, month) =>
  new Date(2000, month).toLocaleString('en-US', { month: 'short' }),
);

export const readerFirstName = (reader: Pick<StatsReader, 'isMe' | 'name'>) =>
  reader.isMe ? 'You' : reader.name.split(' ')[0];

/** The months of a year, or the years from the first to the last given, to group finished books by. */
export function getStatsBuckets(period: number | 'all', years: number[]) {
  return period === 'all'
    ? range(Math.min(...years), Math.max(...years) + 1).map((key) => ({ key, label: String(key) }))
    : MONTHS.map((label, key) => ({ key, label }));
}

export const getStatsBucketKey = (period: number | 'all', book: { completedDate: Date }) =>
  period === 'all' ? book.completedDate.getFullYear() : book.completedDate.getMonth();

export function ReadingProgressCharts({
  rows,
  period,
  years,
  mode,
}: {
  rows: StatsReaderRow[];
  period: number | 'all';
  years: number[];
  mode: 'bar' | 'line';
}) {
  const isSingle = rows.length === 1;
  const today = startOfToday();
  const isAll = period === 'all';

  const allBuckets = getStatsBuckets(period, years);
  const barData = allBuckets.map((bucket) => ({
    label: bucket.label,
    ...Object.fromEntries(
      rows.map((row) => [
        row.key,
        row.periodBooks.filter((book) => getStatsBucketKey(period, book) === bucket.key).length,
      ]),
    ),
  }));

  // Build cumulative pages read over time for each reader, with finished books pinned to their completion day
  const yearStart = isAll ? undefined : new Date(period, 0, 1).getTime();
  const yearEnd = isAll ? today.getTime() : Math.min(today.getTime(), new Date(period, 11, 31).getTime());

  const perReaderSeries = rows.map((row) => {
    const pagesByDay = getPagesByDay(
      row.reader.readingEvents.filter((event) => isAll || new Date(event.at).getFullYear() === period),
    );
    const bookIdsWithEvents = new Set(row.reader.readingEvents.map((event) => event.bookId));
    const finishesByDay = new Map<number, FinishedBook[]>();

    for (const book of row.periodBooks) {
      const day = startOfDay(book.completedAt).getTime();
      const list = finishesByDay.get(day) ?? [];
      list.push(book);
      finishesByDay.set(day, list);
      // Credit full length on finish day for books finished without logged reading events
      if (!bookIdsWithEvents.has(book._id)) {
        const fallbackPages = book.pagesRead || book.pageCount || 0;
        if (fallbackPages > 0) pagesByDay[day] = (pagesByDay[day] ?? 0) + fallbackPages;
      }
    }
    return { row, pagesByDay, finishesByDay };
  });

  const activeDays = new Set<number>();
  for (const { pagesByDay, finishesByDay } of perReaderSeries) {
    for (const [day, pages] of Object.entries(pagesByDay)) {
      if (pages > 0) activeDays.add(Number(day));
    }
    for (const day of finishesByDay.keys()) activeDays.add(day);
  }

  const sortedActiveDays = [...activeDays].sort((a, b) => a - b);
  // In "All", start one day before the first logged day so the running total rises cleanly from 0
  const rawStart =
    yearStart ?? (sortedActiveDays[0] !== undefined ? subDays(sortedActiveDays[0], 1).getTime() : today.getTime());
  const domainEnd = Math.max(yearEnd, sortedActiveDays.at(-1) ?? rawStart);
  // Avoid a zero-width time axis when all activity falls on a single day
  const domainStart = rawStart < domainEnd ? rawStart : subDays(domainEnd, 1).getTime();
  const timelineDays = [...new Set([domainStart, ...sortedActiveDays, domainEnd])].sort((a, b) => a - b);

  const runningTotals = new Map(rows.map((row) => [row.key, 0]));
  const pagesLineData = timelineDays.map((day) => {
    const entry: Record<string, number | FinishedBook[] | undefined> = { day };
    for (const { row, pagesByDay, finishesByDay } of perReaderSeries) {
      const nextTotal = (runningTotals.get(row.key) ?? 0) + (pagesByDay[day] ?? 0);
      runningTotals.set(row.key, nextTotal);
      entry[row.key] = nextTotal;
      const finishes = finishesByDay.get(day);
      if (finishes?.length) entry[`${row.key}Finishes`] = finishes;
    }
    return entry;
  });

  const rowByKey = new Map(rows.map((row) => [row.key, row]));
  const barChartConfig = Object.fromEntries(
    rows.map((row) => [row.key, { label: isSingle ? 'Books' : readerFirstName(row.reader), color: row.color }]),
  ) satisfies ChartConfig;
  const lineChartConfig = Object.fromEntries(
    rows.map((row) => [row.key, { label: isSingle ? 'Pages' : readerFirstName(row.reader), color: row.color }]),
  ) satisfies ChartConfig;
  const spanDays = (domainEnd - domainStart) / 86_400_000;

  return (
    <ChartContainer config={mode === 'bar' ? barChartConfig : lineChartConfig} className="aspect-auto h-56 w-full">
      {mode === 'bar' ? (
        <BarChart accessibilityLayer data={barData} margin={{ top: 20 }}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} />
          <ChartTooltip cursor={false} content={<ChartTooltipContent />} />
          {!isSingle && <ChartLegend content={<ChartLegendContent />} />}
          {rows.map((row) => (
            <Bar
              key={row.key}
              dataKey={row.key}
              stackId={isSingle ? undefined : 'books'}
              fill={`var(--color-${row.key})`}
              fillOpacity={0.75}
              activeBar={{ fillOpacity: 1 }}
              radius={isSingle ? 4 : 2}
            >
              {isSingle && (
                <LabelList
                  position="top"
                  offset={8}
                  className="fill-muted-foreground"
                  fontSize={12}
                  formatter={(value) => value || ''}
                />
              )}
            </Bar>
          ))}
        </BarChart>
      ) : (
        <LineChart accessibilityLayer data={pagesLineData} margin={{ top: 10, right: 16 }}>
          <CartesianGrid vertical={false} />
          <XAxis
            dataKey="day"
            type="number"
            scale="time"
            domain={[domainStart, domainEnd]}
            tickFormatter={(day: number) => format(day, isAll ? 'MMM yyyy' : spanDays < 60 ? 'MMM d' : 'MMM')}
            tickLine={false}
            axisLine={false}
            tickMargin={8}
            minTickGap={32}
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            width={40}
            allowDecimals={false}
            tickFormatter={(value: number) =>
              value >= 1000 ? `${(value / 1000).toFixed(value % 1000 === 0 ? 0 : 1)}k` : String(value)
            }
          />
          <ChartTooltip
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const point = payload[0].payload as Record<string, number | FinishedBook[] | undefined>;
              const day = point.day as number;
              const finishedEntries = rows.flatMap((row) => {
                const books = point[`${row.key}Finishes`] as FinishedBook[] | undefined;
                return books?.map((book) => ({ row, book })) ?? [];
              });
              return (
                <div className="flex flex-col gap-1.5 rounded-lg border border-border/50 bg-background px-2.5 py-1.5 text-xs shadow-xl">
                  <div className="font-medium">{format(day, 'MMM d, yyyy')}</div>
                  <div className="flex flex-col gap-1">
                    {payload.map((item) => {
                      const row = rowByKey.get(String(item.dataKey));
                      if (!row) return null;
                      return (
                        <div key={row.key} className="flex items-center justify-between gap-4">
                          <span className="flex items-center gap-1.5 text-muted-foreground">
                            <span className="size-2 rounded-full" style={{ backgroundColor: row.color }} />
                            {isSingle ? 'Pages' : readerFirstName(row.reader)}
                          </span>
                          <span className="font-medium tabular-nums">
                            {Number(item.value ?? 0).toLocaleString('en-US')}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                  {finishedEntries.length > 0 && (
                    <div className="flex flex-col gap-0.5 border-t pt-1.5">
                      {finishedEntries.map(({ row, book }) => (
                        <div key={`${row.key}:${book._id}`} className="flex items-center gap-1.5">
                          <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: row.color }} />
                          <span className="truncate font-medium">
                            {isSingle
                              ? `Finished ${book.title}`
                              : `${readerFirstName(row.reader)} finished ${book.title}`}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            }}
          />
          {!isSingle && <ChartLegend content={<ChartLegendContent />} />}
          {rows.map((row) => (
            <Line
              key={row.key}
              dataKey={row.key}
              type="monotone"
              stroke={`var(--color-${row.key})`}
              strokeWidth={2}
              activeDot={{ r: 5 }}
              dot={({ cx, cy, payload }) => {
                const finishes = payload?.[`${row.key}Finishes`] as FinishedBook[] | undefined;
                if (!finishes?.length || typeof cx !== 'number' || typeof cy !== 'number') {
                  return <g key={`empty-${row.key}-${payload?.day}`} />;
                }
                return (
                  <circle
                    key={`finish-${row.key}-${payload.day}`}
                    cx={cx}
                    cy={cy}
                    r={4}
                    fill={row.color}
                    stroke="var(--card)"
                    strokeWidth={2}
                  />
                );
              }}
            />
          ))}
        </LineChart>
      )}
    </ChartContainer>
  );
}
