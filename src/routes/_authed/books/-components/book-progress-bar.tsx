import { cn } from '@/lib/utils';

type BookProgressBarProps = {
  /** Total progress percentage (0-100). */
  value: number;
  /** Optional recent gain percentage (0-value) highlighted at the end of the bar. */
  delta?: number;
  className?: string;
};

/** Progress bar with an optional highlighted segment for today's or a session's reading gain. */
export function BookProgressBar({ value, delta = 0, className }: BookProgressBarProps) {
  const clampedValue = Math.max(0, Math.min(100, value));
  const clampedDelta = Math.max(0, Math.min(clampedValue, delta));
  const base = clampedValue - clampedDelta;

  return (
    <div
      role="progressbar"
      aria-label="Reading progress"
      aria-valuenow={clampedValue}
      aria-valuemin={0}
      aria-valuemax={100}
      className={cn('flex h-1.5 w-full overflow-hidden rounded-full bg-brand/20', className)}
    >
      {base > 0 && (
        <div
          className={cn('h-full transition-all', clampedDelta > 0 ? 'bg-brand/55' : 'bg-brand')}
          style={{ width: `${base}%` }}
        />
      )}
      {clampedDelta > 0 && (
        <div
          className={cn('h-full bg-brand-strong transition-all', base > 0 && 'border-l border-card')}
          style={{ width: `${clampedDelta}%` }}
        />
      )}
    </div>
  );
}
