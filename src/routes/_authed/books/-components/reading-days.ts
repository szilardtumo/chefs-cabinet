import type { api } from '@convex/_generated/api';
import type { FunctionReturnType } from 'convex/server';
import { addDays, differenceInCalendarDays, startOfDay, startOfToday, startOfWeek } from 'date-fns';
import { groupBy, mapValues, range, sumBy } from 'es-toolkit';

type ReadingEvent = FunctionReturnType<typeof api.readingEvents.getAll>[number];

export const SESSION_GAP_MS = 30 * 60 * 1000;

export type ReadingSession = {
  id: string;
  at: number;
  pagesDelta: number;
  pagesBefore: number;
  pagesAfter: number;
  finished: boolean;
};

/** 0-4 intensity level for daily pages read, shared by circle strips and year activity grids. */
export const READING_INTENSITY_LEVELS = [
  { level: 0, label: 'No reading', className: 'bg-muted-foreground/20' },
  { level: 1, label: '1–15 pages', className: 'bg-brand/35' },
  { level: 2, label: '16–35 pages', className: 'bg-brand/60' },
  { level: 3, label: '36–70 pages', className: 'bg-brand' },
  { level: 4, label: '71+ pages', className: 'bg-brand-strong' },
] as const;

export function getReadingIntensity(pages: number) {
  if (pages <= 0) return READING_INTENSITY_LEVELS[0];
  if (pages <= 15) return READING_INTENSITY_LEVELS[1];
  if (pages <= 35) return READING_INTENSITY_LEVELS[2];
  if (pages <= 70) return READING_INTENSITY_LEVELS[3];
  return READING_INTENSITY_LEVELS[4];
}

/** Net pages per local day, keyed by the day's start time. */
export function getPagesByDay(readingEvents: ReadingEvent[]) {
  // A day of only corrections counts as no reading rather than negative reading
  return mapValues(
    groupBy(readingEvents, (event) => startOfDay(event.at).getTime()),
    (dayEvents) =>
      Math.max(
        0,
        sumBy(dayEvents, (event) => event.pagesDelta),
      ),
  );
}

/** How many days of a week had reading. */
export const countDaysRead = (week: { pages: number }[]) => week.filter((day) => day.pages > 0).length;

/** "3 of 5 days" against a weekly goal, or "3 days" without one. */
export const formatDaysRead = (days: number, goal?: number) =>
  `${goal ? `${days} of ${goal}` : days} ${(goal ?? days) === 1 ? 'day' : 'days'}`;

/** The days of the current week, Monday first, with the pages read on each. */
export function getThisWeek(pagesByDay: Record<number, number>) {
  const monday = startOfWeek(startOfToday(), { weekStartsOn: 1 });
  return range(7).map((index) => {
    const day = addDays(monday, index);
    return { day, pages: pagesByDay[day.getTime()] ?? 0 };
  });
}

/** Calendar days from start to finish (inclusive), or undefined if unmarked/stamped together. */
export function getDaysToFinish(book: { startedAt?: number; completedAt?: number }) {
  if (book.startedAt === undefined || book.completedAt === undefined || book.startedAt === book.completedAt) {
    return undefined;
  }
  return Math.max(1, differenceInCalendarDays(book.completedAt, book.startedAt) + 1);
}

/** Groups consecutive events on one book (oldest first) less than 30 minutes apart into sessions, newest first. */
export function mergeReadingSessions(events: ReadingEvent[]): ReadingSession[] {
  const sessions: ReadingSession[] = [];
  let current: ReadingSession | undefined;
  for (const event of events) {
    if (!current || event.at - current.at >= SESSION_GAP_MS) {
      if (current && (current.pagesDelta > 0 || current.finished)) sessions.push(current);
      current = {
        id: event._id,
        at: event.at,
        pagesDelta: event.pagesDelta,
        pagesBefore: Math.max(0, event.pagesRead - event.pagesDelta),
        pagesAfter: event.pagesRead,
        finished: event.source === 'finish',
      };
    } else {
      current.id = event._id;
      current.at = event.at;
      current.pagesDelta += event.pagesDelta;
      current.pagesAfter = event.pagesRead;
      current.pagesBefore = Math.max(0, current.pagesAfter - current.pagesDelta);
      if (event.source === 'finish') current.finished = true;
    }
  }
  if (current && (current.pagesDelta > 0 || current.finished)) sessions.push(current);
  return sessions.reverse();
}
