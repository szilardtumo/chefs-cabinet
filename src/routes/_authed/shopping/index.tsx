import { api } from '@convex/_generated/api';
import { convexQuery } from '@convex-dev/react-query';
import { useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { Card, CardContent } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { ShoppingList } from './-components/ShoppingList';

export const Route = createFileRoute('/_authed/shopping/')({
  component: ShoppingListComponent,
  context: () => ({ title: 'Shopping List' }),
});

function ShoppingListComponent() {
  const { data: list } = useSuspenseQuery(convexQuery(api.shoppingLists.get, {}));

  const totalItems = list.items.length;
  const checkedItems = list.items.filter((i) => i.checked).length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div className="flex-1">
          <h1 className="text-3xl font-bold tracking-tight">Shopping list</h1>
          <p className="text-muted-foreground">
            {checkedItems}/{totalItems} items checked
          </p>
        </div>
      </div>

      {/* Progress */}

      <Card>
        <CardContent className="pt-6">
          <div className="space-y-2">
            <div className="flex justify-between text-sm">
              <span>Progress</span>
              <span className="font-medium">{Math.round((checkedItems / totalItems) * 100) || 0}%</span>
            </div>
            <Progress value={(checkedItems / totalItems) * 100 || 0} />
          </div>
        </CardContent>
      </Card>

      <ShoppingList list={list} />
    </div>
  );
}
