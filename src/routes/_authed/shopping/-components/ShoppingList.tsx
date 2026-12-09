import { api } from '@convex/_generated/api';
import type { Id } from '@convex/_generated/dataModel';
import type { ShoppingListItemWithIngredient } from '@convex/shoppingListItems';
import { useConvexAction, useConvexMutation } from '@convex-dev/react-query';
import { useMutation } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import type { FunctionReturnType } from 'convex/server';
import { sortBy } from 'es-toolkit';
import { ArrowDown, ArrowRight, ArrowUp, Edit, NotebookPen, ShoppingCart, Trash } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import { useState } from 'react';
import { toast } from 'sonner';
import { CheckListItem } from '@/components/check-list-item';
import { IngredientCombobox } from '@/components/ingredient-combobox';
import { ScopeFilter, ScopeMark, ScopeMenuItems, ScopeToggle, useScopeFilter } from '@/components/scope';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { toastError } from '@/lib/toast';
import { IngredientDialog } from '../../ingredients/-components/ingredient-dialog';
import { ShoppingItemNotesDialog } from './ShoppingItemNotesDialog';

type ShoppingListData = FunctionReturnType<typeof api.shoppingLists.get>;

/** The list's add field, actions and items, shared by the shopping page and the dashboard. */
export function ShoppingList({ list }: { list: ShoppingListData }) {
  const { scope, setScope, filter, setFilter, matches } = useScopeFilter('shoppingItem');
  const { mutate: setItemScope } = useMutation({
    mutationFn: useConvexMutation(api.shoppingListItems.setScope),
    onError: toastError,
  });
  const { mutateAsync: addItem } = useMutation({
    mutationFn: useConvexMutation(api.shoppingListItems.add),
  });
  const { mutateAsync: quickCreateIngredient } = useMutation({
    mutationFn: useConvexAction(api.ingredients.quickCreate),
  });
  const { mutateAsync: toggleChecked } = useMutation({
    mutationFn: useConvexMutation(api.shoppingListItems.toggleChecked).withOptimisticUpdate((localStore, { id }) => {
      const currentList = localStore.getQuery(api.shoppingLists.get, {});
      if (!currentList) return;
      localStore.setQuery(
        api.shoppingLists.get,
        {},
        {
          ...currentList,
          items: currentList.items.map((item) =>
            item._id === id ? { ...item, checked: !item.checked, skipped: false } : item,
          ),
        },
      );
    }),
  });
  const { mutateAsync: toggleSkipped } = useMutation({
    mutationFn: useConvexMutation(api.shoppingListItems.toggleSkipped).withOptimisticUpdate((localStore, { id }) => {
      const currentList = localStore.getQuery(api.shoppingLists.get, {});
      if (!currentList) return;
      localStore.setQuery(
        api.shoppingLists.get,
        {},
        {
          ...currentList,
          items: currentList.items.map((item) => (item._id === id ? { ...item, skipped: !item.skipped } : item)),
        },
      );
    }),
  });
  const { mutateAsync: removeItem } = useMutation({
    mutationFn: useConvexMutation(api.shoppingListItems.remove),
  });
  const { mutateAsync: clearChecked } = useMutation({
    mutationFn: useConvexMutation(api.shoppingListItems.removeChecked),
  });

  const [currentItem, setCurrentItem] = useState<ShoppingListItemWithIngredient | null>(null);
  const [editIngredientDialogOpen, setEditIngredientDialogOpen] = useState(false);
  const [editNotesDialogOpen, setEditNotesDialogOpen] = useState(false);

  const handleAddIngredient = async (ingredientId: Id<'ingredients'>) => {
    try {
      const itemId = await addItem({ ingredientId, scope });
      if (itemId) {
        toast.success('Ingredient added', {
          description: 'The ingredient has been added to your list.',
        });
      } else toast.info('Already on your list');
    } catch (error) {
      toast.error('Error', {
        description: error instanceof Error ? error.message : 'An unknown error occurred',
      });
    }
  };

  const handleCreateIngredient = async (ingredientName: string) => {
    try {
      const [ingredientId] = await quickCreateIngredient({ names: [ingredientName] });
      await handleAddIngredient(ingredientId);
    } catch (error) {
      toast.error('Error', {
        description: error instanceof Error ? error.message : 'An unknown error occurred',
      });
    }
  };

  const handleToggle = async (itemId: Id<'shoppingListItems'>) => {
    await toggleChecked({ id: itemId });
  };

  const handleToggleSkipped = async (itemId: Id<'shoppingListItems'>) => {
    await toggleSkipped({ id: itemId });
  };

  const handleRemoveItem = async (itemId: Id<'shoppingListItems'>) => {
    try {
      await removeItem({ id: itemId });
      toast.success('Ingredient removed', {
        description: 'The ingredient has been removed from your list.',
      });
    } catch (error) {
      toast.error('Error', {
        description: error instanceof Error ? error.message : 'An unknown error occurred',
      });
    }
  };

  const handleClearChecked = async () => {
    try {
      const count = await clearChecked({});
      toast.success('Items cleared', {
        description: `Removed ${count} checked items from your list.`,
      });
    } catch (error) {
      toast.error('Error', {
        description: error instanceof Error ? error.message : 'An unknown error occurred',
      });
    }
  };

  // Sort items: unchecked first, then skipped, then checked — each group sorted by category name
  const sortedItems = sortBy(list.items.filter(matches), [
    (item) => (item.checked ? 2 : item.skipped ? 1 : 0),
    (item) => item.category?.name || 'Other',
  ]);

  return (
    <div className="space-y-6">
      <ScopeFilter value={filter} onChange={setFilter} />
      <div className="flex flex-wrap gap-2">
        <div className="min-w-0 flex-1">
          <IngredientCombobox
            selectedItems={list.items.map((item) => item.ingredientId)}
            onSelect={handleAddIngredient}
            onCreate={handleCreateIngredient}
          />
        </div>
        <ScopeToggle value={scope} onChange={setScope} iconOnly />
      </div>
      {/* Actions */}
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button variant="outline" size="sm" disabled={!list.items.some((item) => item.checked)}>
            Clear Checked Items
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Clear Checked Items</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to remove all checked items from your shopping list? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleClearChecked}>Clear Items</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {sortedItems.length === 0 ? (
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ShoppingCart />
            </EmptyMedia>
            <EmptyTitle>List is empty</EmptyTitle>
            <EmptyDescription>Add ingredients to your shopping list</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="space-y-2">
          <AnimatePresence>
            {sortedItems.map((item) => (
              <CheckListItem
                key={item._id}
                id={item._id}
                checked={item.checked}
                onCheckedChange={() => handleToggle(item._id)}
                dimmed={item.skipped}
                emoji={item.ingredient?.emoji}
                title={item.ingredient?.name}
                notes={[item.notes, item.ingredient?.notes].filter(Boolean).join(', ')}
                trailing={
                  <>
                    {item.category && (
                      <Badge variant="secondary" className="line-clamp-1">
                        {item.category.emoji && <span className="mr-1">{item.category.emoji}</span>}
                        {item.category.name}
                      </Badge>
                    )}
                    <ScopeMark row={item} />
                  </>
                }
                menu={
                  <>
                    {!item.checked && (
                      <DropdownMenuItem onSelect={() => handleToggleSkipped(item._id)}>
                        {item.skipped ? <ArrowUp /> : <ArrowDown />}
                        {item.skipped ? 'Unskip' : 'Skip'}
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem
                      onSelect={() => {
                        setCurrentItem(item);
                        setEditIngredientDialogOpen(true);
                      }}
                    >
                      <Edit /> Edit ingredient
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <Link to="/ingredients" search={{ name: item.ingredient?.name }}>
                        <ArrowRight /> Go to ingredient
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onSelect={() => {
                        setCurrentItem(item);
                        setEditNotesDialogOpen(true);
                      }}
                    >
                      <NotebookPen /> {item.notes ? 'Edit' : 'Add'} notes
                    </DropdownMenuItem>
                    <ScopeMenuItems row={item} onChange={(scope) => setItemScope({ id: item._id, scope })} />
                    <DropdownMenuItem onSelect={() => handleRemoveItem(item._id)}>
                      <Trash /> Remove
                    </DropdownMenuItem>
                  </>
                }
              />
            ))}
          </AnimatePresence>
        </div>
      )}
      <ShoppingItemNotesDialog
        open={editNotesDialogOpen}
        item={currentItem}
        onClose={() => {
          setCurrentItem(null);
          setEditNotesDialogOpen(false);
        }}
      />
      <IngredientDialog
        open={editIngredientDialogOpen}
        ingredient={currentItem?.ingredient || undefined}
        onClose={() => {
          setCurrentItem(null);
          setEditIngredientDialogOpen(false);
        }}
      />
    </div>
  );
}
