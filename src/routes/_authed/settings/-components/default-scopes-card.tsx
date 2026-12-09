import { api } from '@convex/_generated/api';
import type { Scope } from '@convex/scopes';
import { useConvexMutation } from '@convex-dev/react-query';
import { useMutation } from '@tanstack/react-query';
import { useHousehold } from '@/components/scope';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Item, ItemActions, ItemContent, ItemGroup, ItemTitle } from '@/components/ui/item';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toastError } from '@/lib/toast';

const KINDS = [
  { kind: 'recipe', label: 'New recipes' },
  { kind: 'shoppingItem', label: 'New shopping items' },
  { kind: 'todo', label: 'New to-dos on the main list' },
  { kind: 'todoList', label: 'New to-do lists' },
] as const;

export function DefaultScopesCard() {
  const { defaultScopes } = useHousehold();
  const { mutate: setDefaultScope } = useMutation({
    mutationFn: useConvexMutation(api.users.setDefaultScope),
    onError: toastError,
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Sharing defaults</CardTitle>
        <CardDescription>Who sees what you add, unless you pick otherwise while adding it.</CardDescription>
      </CardHeader>
      <CardContent>
        <ItemGroup className="gap-2">
          {KINDS.map(({ kind, label }) => (
            <Item key={kind} variant="outline" size="sm">
              <ItemContent>
                <ItemTitle>{label}</ItemTitle>
              </ItemContent>
              <ItemActions>
                <Select
                  value={defaultScopes[kind]}
                  onValueChange={(scope) => setDefaultScope({ kind, scope: scope as Scope })}
                >
                  <SelectTrigger className="w-36" aria-label={label}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="household">Household</SelectItem>
                    <SelectItem value="private">Only me</SelectItem>
                  </SelectContent>
                </Select>
              </ItemActions>
            </Item>
          ))}
        </ItemGroup>
      </CardContent>
    </Card>
  );
}
