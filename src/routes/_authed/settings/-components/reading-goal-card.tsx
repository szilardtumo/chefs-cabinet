import { api } from '@convex/_generated/api';
import { convexQuery, useConvexMutation } from '@convex-dev/react-query';
import { useMutation, useSuspenseQuery } from '@tanstack/react-query';
import { range } from 'es-toolkit';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toastError } from '@/lib/toast';

export function ReadingGoalCard() {
  const { data: settings } = useSuspenseQuery(convexQuery(api.users.getSettings, {}));
  const { mutate: setGoal } = useMutation({
    mutationFn: useConvexMutation(api.users.setWeeklyReadingGoal),
    onError: toastError,
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Weekly reading goal</CardTitle>
        <CardDescription>
          How many days a week you mean to read. Your dashboard and stats count this week's reading days against it.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Select
          value={String(settings.weeklyReadingGoal ?? 'none')}
          onValueChange={(value) => setGoal({ days: value === 'none' ? undefined : Number(value) })}
        >
          <SelectTrigger className="w-48" aria-label="Weekly reading goal">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">No goal</SelectItem>
            {range(1, 8).map((days) => (
              <SelectItem key={days} value={String(days)}>
                {days === 7 ? 'Every day' : `${days} ${days === 1 ? 'day' : 'days'} a week`}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </CardContent>
    </Card>
  );
}
