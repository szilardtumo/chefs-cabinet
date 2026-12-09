import { api } from '@convex/_generated/api';
import { convexQuery } from '@convex-dev/react-query';
import { useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { DefaultScopesCard } from './-components/default-scopes-card';
import { HouseholdCard } from './-components/household-card';
import { ReadingGoalCard } from './-components/reading-goal-card';
import { ReadingSharesCard } from './-components/reading-shares-card';

export const Route = createFileRoute('/_authed/settings/')({
  component: SettingsComponent,
  context: () => ({ title: 'Settings' }),
});

function SettingsComponent() {
  const { data: household } = useSuspenseQuery(convexQuery(api.households.get, {}));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Settings</h1>
        <p className="text-muted-foreground">Who you share your kitchen and reading with</p>
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          {household && <HouseholdCard household={household} />}
          <DefaultScopesCard />
        </div>
        <div className="space-y-6">
          <ReadingGoalCard />
          <ReadingSharesCard />
        </div>
      </div>
    </div>
  );
}
