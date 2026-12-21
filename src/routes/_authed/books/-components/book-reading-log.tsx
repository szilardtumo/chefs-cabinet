import type { api } from '@convex/_generated/api';
import type { FunctionReturnType } from 'convex/server';
import { format, isToday } from 'date-fns';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { mergeReadingSessions } from './reading-days';

type ReadingEvent = FunctionReturnType<typeof api.readingEvents.getForBook>[number];

/** Collapsible list of merged reading sessions for one book, newest first. */
export function BookReadingLog({ events }: { events?: ReadingEvent[] }) {
  const [showAll, setShowAll] = useState(false);
  const sessions = events ? mergeReadingSessions(events) : [];
  if (sessions.length === 0) return null;

  const visibleSessions = showAll ? sessions : sessions.slice(0, 5);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium">Reading log</span>
        <span className="text-xs text-muted-foreground tabular-nums">
          {sessions.length} {sessions.length === 1 ? 'session' : 'sessions'}
        </span>
      </div>
      <div className="flex flex-col gap-1.5">
        {visibleSessions.map((session) => (
          <div
            key={session.id}
            className="flex items-center justify-between gap-3 rounded-md bg-muted/40 px-2.5 py-1.5 text-xs tabular-nums"
          >
            <span className="text-muted-foreground">
              {isToday(session.at) ? `Today · ${format(session.at, 'HH:mm')}` : format(session.at, 'MMM d, yyyy')}
            </span>
            <span className="flex items-center gap-2">
              {session.pagesDelta > 0 && (
                <span className="font-medium text-brand-strong">+{session.pagesDelta} pages</span>
              )}
              {session.finished ? (
                <span className="text-muted-foreground">Finished</span>
              ) : (
                <span className="text-muted-foreground">→ p. {session.pagesAfter}</span>
              )}
            </span>
          </div>
        ))}
      </div>
      {sessions.length > 5 && (
        <Button
          variant="ghost"
          size="sm"
          className="self-start px-2 text-xs text-muted-foreground"
          onClick={() => setShowAll((prev) => !prev)}
        >
          {showAll ? 'Show fewer' : `Show all ${sessions.length} sessions`}
        </Button>
      )}
    </div>
  );
}
