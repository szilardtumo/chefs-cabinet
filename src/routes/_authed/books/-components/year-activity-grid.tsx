import { eachDayOfInterval, endOfWeek, format, isFuture, isToday, startOfToday, startOfWeek, subWeeks } from 'date-fns';
import { chunk } from 'es-toolkit';
import { cn } from '@/lib/utils';
import { getReadingIntensity, READING_INTENSITY_LEVELS } from './reading-days';

const DAY_ROWS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

export type YearCalendarModel = ReturnType<typeof buildYearCalendar>;

/** Computes the 7×52/53 week columns and month header positions for a year or rolling 12 months. */
export function buildYearCalendar(period: number | 'all') {
  const today = startOfToday();
  const isRolling = period === 'all';
  const rangeStart = isRolling ? startOfWeek(subWeeks(today, 51), { weekStartsOn: 1 }) : new Date(period, 0, 1);
  const rangeEnd = isRolling ? endOfWeek(today, { weekStartsOn: 1 }) : new Date(period, 11, 31);
  const gridStart = startOfWeek(rangeStart, { weekStartsOn: 1 });
  const gridEnd = endOfWeek(rangeEnd, { weekStartsOn: 1 });

  const allDays = eachDayOfInterval({ start: gridStart, end: gridEnd });
  const inRangeDays = allDays.filter((day) => day >= rangeStart && day <= rangeEnd);
  const weeks = chunk(allDays, 7);

  // Month label positioned at the first column where each month begins, skipping crowded edge labels
  const monthLabels: { col: number; label: string }[] = [];
  for (let col = 0; col < weeks.length; col++) {
    const firstInMonth = weeks[col].find((day) => day >= rangeStart && day <= rangeEnd && day.getDate() === 1);
    const labelDay = firstInMonth ?? (col === 0 ? weeks[col].find((day) => day >= rangeStart) : undefined);
    if (!labelDay) continue;
    const prev = monthLabels.at(-1);
    if (prev && col - prev.col < 3) continue;
    monthLabels.push({ col, label: format(labelDay, 'MMM') });
  }

  return {
    isRolling,
    rangeStart,
    rangeEnd,
    rangeLabel: isRolling ? 'the last 12 months' : String(period),
    inRangeDays,
    weeks,
    monthLabels,
  };
}

/** Shared `Less ○○○○○ More` legend for the circular year activity grids. */
export function YearActivityLegend() {
  return (
    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
      <span>Less</span>
      <div className="flex gap-1">
        {READING_INTENSITY_LEVELS.map((item) => (
          <span
            key={item.level}
            title={item.label}
            className={cn('size-2 rounded-full 2xl:size-2.5', item.className)}
          />
        ))}
      </div>
      <span>More</span>
    </div>
  );
}

/** Compact GitHub-style full-year reading heatmap built with circles shaded by pages read. */
export function YearActivityGrid({
  calendar,
  pagesByDay,
  ariaLabel,
}: {
  calendar: YearCalendarModel;
  pagesByDay: Record<number, number>;
  ariaLabel: string;
}) {
  const { rangeStart, rangeEnd, weeks, monthLabels } = calendar;

  return (
    <div className="overflow-x-auto pb-0.5">
      <div className="inline-grid grid-cols-[1.35rem_auto] gap-x-1.5 gap-y-1">
        <div aria-hidden />
        <div className="relative h-3 text-[10px] leading-none text-muted-foreground">
          {monthLabels.map(({ col, label }) => (
            <span key={`${col}-${label}`} className="absolute top-0" style={{ left: `${(col / weeks.length) * 100}%` }}>
              {label}
            </span>
          ))}
        </div>

        <div className="grid grid-rows-7 gap-0.5 text-[9px] leading-none text-muted-foreground 2xl:text-[10px]">
          {DAY_ROWS.map((day) => (
            <span key={day} className="flex items-center">
              {day}
            </span>
          ))}
        </div>

        <div className="flex gap-0.5" role="img" aria-label={ariaLabel}>
          {weeks.map((week) => (
            <div key={week[0].getTime()} className="grid grid-rows-7 gap-0.5">
              {week.map((day) => {
                const inRange = day >= rangeStart && day <= rangeEnd;
                if (!inRange) {
                  return <span key={day.getTime()} className="size-2 2xl:size-2.5" aria-hidden />;
                }
                const pages = pagesByDay[day.getTime()] ?? 0;
                return (
                  <span
                    key={day.getTime()}
                    title={`${format(day, 'EEE, MMM d, yyyy')}: ${pages > 0 ? `${pages} ${pages === 1 ? 'page' : 'pages'}` : 'No reading'}`}
                    className={cn(
                      'size-2 rounded-full 2xl:size-2.5',
                      getReadingIntensity(pages).className,
                      isToday(day) && 'ring-1 ring-foreground/50 ring-offset-1 ring-offset-card',
                      isFuture(day) && 'opacity-40',
                    )}
                  />
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
