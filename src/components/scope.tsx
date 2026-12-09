import { api } from '@convex/_generated/api';
import type { Scope } from '@convex/scopes';
import { convexQuery } from '@convex-dev/react-query';
import { useSuspenseQuery } from '@tanstack/react-query';
import { Lock, Users } from 'lucide-react';
import { useState } from 'react';
import { Checkbox } from '@/components/ui/checkbox';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { UserAvatar } from '@/components/user-avatar';

type ScopeFilterValue = Scope | 'all';
type ScopedRow = { userId: string; householdId?: string };

/** The household's members, and whether there is anyone to share with. Solo households show no scope controls. */
export function useHousehold() {
  const { data: household } = useSuspenseQuery(convexQuery(api.households.get, {}));
  const { data: settings } = useSuspenseQuery(convexQuery(api.users.getSettings, {}));
  const members = household?.members ?? [];
  return {
    isShared: members.length > 1,
    members,
    myUserId: members.find((member) => member.isMe)?.userId,
    defaultScopes: settings.defaultScopes,
  };
}

/** A lock on a private thing, a household icon on a household one with the avatar of who added it. */
export function ScopeMark({ row: { userId, householdId } }: { row: ScopedRow }) {
  const { isShared, members, myUserId } = useHousehold();
  if (!isShared) return null;
  const addedBy = householdId ? (members.find((m) => m.userId === userId) ?? { name: 'a former member' }) : undefined;
  const Icon = householdId ? Users : Lock;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {/* The avatar stays inside the box, as rows clip what sticks out */}
        <span className="relative size-5 shrink-0 text-muted-foreground">
          <Icon className="size-4" />
          {addedBy && (
            <UserAvatar
              user={addedBy}
              className="absolute right-0 bottom-0 size-3.5 ring-1 ring-background *:data-[slot=avatar-fallback]:text-[0.4rem]"
            />
          )}
        </span>
      </TooltipTrigger>
      <TooltipContent>
        {addedBy ? `Household, added by ${userId === myUserId ? 'you' : addedBy.name}` : 'Private'}
      </TooltipContent>
    </Tooltip>
  );
}

const SCOPE_OPTIONS = [
  { value: 'household', label: 'Household', hint: 'Everyone in your household sees it', icon: Users },
  { value: 'private', label: 'Private', hint: 'Only you see it', icon: Lock },
] as const;

/** Household or private; `iconOnly` where space is short, with the labels in tooltips. */
export function ScopeToggle({
  value,
  onChange,
  iconOnly,
  disabledReason,
}: {
  value: Scope;
  onChange: (scope: Scope) => void;
  iconOnly?: boolean;
  disabledReason?: string;
}) {
  const { isShared } = useHousehold();
  if (!isShared) return null;
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      value={value}
      onValueChange={(scope) => scope && onChange(scope as Scope)}
      disabled={!!disabledReason}
      title={disabledReason}
      aria-label="Who can see it"
    >
      {SCOPE_OPTIONS.map(({ value, label, hint, icon: Icon }) =>
        iconOnly ? (
          <Tooltip key={value}>
            <TooltipTrigger asChild>
              {/* The trigger takes over data-state, so the pressed look follows aria-checked */}
              <ToggleGroupItem
                value={value}
                aria-label={label}
                className="aria-checked:bg-accent aria-checked:text-accent-foreground"
              >
                <Icon />
              </ToggleGroupItem>
            </TooltipTrigger>
            <TooltipContent>
              {label}: {hint.toLowerCase()}
            </TooltipContent>
          </Tooltip>
        ) : (
          <ToggleGroupItem key={value} value={value} title={hint}>
            <Icon /> {label}
          </ToggleGroupItem>
        ),
      )}
    </ToggleGroup>
  );
}

export function ScopeFilter({
  value,
  onChange,
}: {
  value: ScopeFilterValue;
  onChange: (filter: ScopeFilterValue) => void;
}) {
  const { isShared } = useHousehold();
  if (!isShared) return null;
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      size="sm"
      value={value}
      onValueChange={(filter) => filter && onChange(filter as ScopeFilterValue)}
      aria-label="Show"
    >
      <ToggleGroupItem value="all">All</ToggleGroupItem>
      <ToggleGroupItem value="household">
        <Users /> Household
      </ToggleGroupItem>
      <ToggleGroupItem value="private">
        <Lock /> Private
      </ToggleGroupItem>
    </ToggleGroup>
  );
}

export const scopeOf = (row: { householdId?: string }): Scope => (row.householdId ? 'household' : 'private');

/** The scope picked for new things and the filter, with the user's default first; filtering by a scope picks it too. */
export function useScopeFilter(kind: keyof ReturnType<typeof useHousehold>['defaultScopes']) {
  const { defaultScopes } = useHousehold();
  const [scope, setScope] = useState(defaultScopes[kind]);
  const [filter, setFilter] = useState<ScopeFilterValue>('all');
  return {
    scope,
    setScope,
    filter,
    setFilter: (value: ScopeFilterValue) => {
      setFilter(value);
      if (value !== 'all') setScope(value);
    },
    matches: (row: { householdId?: string }) => filter === 'all' || filter === scopeOf(row),
  };
}

/** "Share with household" on a private thing, and "Make private" on a household one the user added. */
export function ScopeMenuItems({ row, onChange }: { row: ScopedRow; onChange: (scope: Scope) => void }) {
  const { isShared, myUserId } = useHousehold();
  if (!isShared) return null;
  if (!row.householdId) {
    return (
      <DropdownMenuItem onSelect={() => onChange('household')}>
        <Users /> Share with household
      </DropdownMenuItem>
    );
  }
  return (
    row.userId === myUserId && (
      <DropdownMenuItem onSelect={() => onChange('private')}>
        <Lock /> Make private
      </DropdownMenuItem>
    )
  );
}

type JoinAnswers = { shareRecipes: boolean; shareShopping: boolean };

/** The two questions asked when a household gets a new member, of the owner and of the joiner. */
export function JoinQuestions({
  value,
  onChange,
  recipeCount,
}: {
  value: JoinAnswers;
  onChange: (value: JoinAnswers) => void;
  recipeCount?: number;
}) {
  const questions = [
    {
      key: 'shareRecipes',
      label:
        recipeCount === undefined
          ? 'Share my recipes'
          : `Share my ${recipeCount === 1 ? 'recipe' : `${recipeCount} recipes`}`,
    },
    { key: 'shareShopping', label: 'Share my current shopping items' },
  ] as const;
  return (
    <FieldGroup className="gap-3">
      {questions.map(({ key, label }) => (
        <Field key={key} orientation="horizontal">
          <Checkbox
            id={key}
            checked={value[key]}
            onCheckedChange={(checked) => onChange({ ...value, [key]: checked === true })}
          />
          <FieldLabel htmlFor={key} className="font-normal">
            {label}
          </FieldLabel>
        </Field>
      ))}
    </FieldGroup>
  );
}
