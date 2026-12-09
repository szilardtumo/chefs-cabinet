import type { api } from '@convex/_generated/api';
import type { FunctionReturnType } from 'convex/server';
import { addDays, startOfDay, startOfToday, startOfWeek } from 'date-fns';
import { groupBy, mapValues, range, sumBy } from 'es-toolkit';

type ReadingEvent = FunctionReturnType<typeof api.readingEvents.getAll>[number];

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
