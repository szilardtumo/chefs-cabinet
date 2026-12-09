import { format, isFuture, isToday } from 'date-fns';
import { cn } from '@/lib/utils';
import { countDaysRead, type getThisWeek } from './reading-days';

/** A dot per day of this week, filled on the days with reading. */
export function WeekStrip({ week }: { week: ReturnType<typeof getThisWeek> }) {
  return (
    <div className="flex gap-1" role="img" aria-label={`Read on ${countDaysRead(week)} of 7 days`}>
      {week.map(({ day, pages }) => (
        <span
          key={day.getTime()}
          title={`${format(day, 'EEEE')}: ${pages} ${pages === 1 ? 'page' : 'pages'}`}
          className={cn(
            'size-2.5 rounded-full bg-muted-foreground/25',
            pages > 0 && 'bg-brand',
            isToday(day) && 'ring-1 ring-foreground/50 ring-offset-1 ring-offset-card',
            isFuture(day) && 'opacity-40',
          )}
        />
      ))}
    </div>
  );
}
