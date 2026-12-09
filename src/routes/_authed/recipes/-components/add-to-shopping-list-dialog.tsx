import { api } from '@convex/_generated/api';
import type { Id } from '@convex/_generated/dataModel';
import { useConvexMutation } from '@convex-dev/react-query';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { ScopeToggle, useHousehold } from '@/components/scope';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

type AddToShoppingListDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  recipeId: Id<'recipes'>;
  recipeTitle: string;
};

export function AddToShoppingListDialog({ open, onOpenChange, recipeId, recipeTitle }: AddToShoppingListDialogProps) {
  const { defaultScopes } = useHousehold();
  const [scope, setScope] = useState(defaultScopes.shoppingItem);
  const { mutateAsync: addFromRecipe } = useMutation({
    mutationFn: useConvexMutation(api.shoppingListItems.addFromRecipe),
  });
  const [isAdding, setIsAdding] = useState(false);

  const handleAdd = async () => {
    try {
      setIsAdding(true);

      const itemIds = await addFromRecipe({ recipeId, scope });

      toast.success('Added to shopping list', {
        // Ingredients already on the list are skipped
        description:
          itemIds.length > 0
            ? `${itemIds.length} ingredients have been added to your shopping list.`
            : 'All ingredients were already on your shopping list.',
      });
      onOpenChange(false);
    } catch (error) {
      toast.error('Error', {
        description: error instanceof Error ? error.message : 'An unknown error occurred',
      });
    } finally {
      setIsAdding(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add to Shopping List</DialogTitle>
          <DialogDescription>Add all ingredients from "{recipeTitle}" to your shopping list</DialogDescription>
        </DialogHeader>
        <ScopeToggle value={scope} onChange={setScope} />

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleAdd} disabled={isAdding}>
            {isAdding ? 'Adding...' : 'Add Ingredients'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
