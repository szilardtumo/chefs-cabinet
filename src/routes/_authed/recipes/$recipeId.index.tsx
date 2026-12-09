import { api } from '@convex/_generated/api';
import type { Id } from '@convex/_generated/dataModel';
import { convexQuery, useConvexMutation } from '@convex-dev/react-query';
import { useMutation, useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { ArrowLeft, History, Link2, Pencil, Share2, ShoppingCart, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDeleteDialog } from '@/components/confirm-delete-dialog';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { IngredientCartButton } from '@/components/ingredient-cart-button';
import {
  RecipeInfoCard,
  RecipeIngredientsCard,
  RecipeInstructionsCard,
  RecipeTitle,
} from '@/components/recipe-details';
import { ScopeToggle, scopeOf, useHousehold } from '@/components/scope';
import { Button } from '@/components/ui/button';
import { toastError } from '@/lib/toast';
import { cn } from '@/lib/utils';
import { AddToShoppingListDialog } from './-components/add-to-shopping-list-dialog';
import { KeepScreenOnToggle } from './-components/keep-screen-on-toggle';
import { RecipeHistorySheet } from './-components/recipe-history-sheet';
import { ShareRecipeDialog } from './-components/share-recipe-dialog';

export const Route = createFileRoute('/_authed/recipes/$recipeId/')({
  component: RecipeDetailComponent,
});

function RecipeDetailComponent() {
  const { recipeId } = Route.useParams();
  const { data: recipe } = useSuspenseQuery(
    convexQuery(api.recipes.getById, {
      id: recipeId as Id<'recipes'>,
    }),
  );

  const { mutateAsync: deleteRecipe } = useMutation({
    mutationFn: useConvexMutation(api.recipes.remove),
  });
  const navigate = useNavigate();
  const [shoppingListDialogOpen, setShoppingListDialogOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [makePrivateOpen, setMakePrivateOpen] = useState(false);
  const { myUserId } = useHousehold();
  const { mutate: setScope } = useMutation({
    mutationFn: useConvexMutation(api.recipes.setRecipeScope),
    onError: toastError,
  });

  const handleDelete = async () => {
    try {
      await deleteRecipe({ id: recipeId as Id<'recipes'> });
      toast.success('Recipe deleted', {
        description: 'The recipe has been deleted successfully.',
      });
      navigate({ to: '/recipes' });
    } catch (error) {
      toast.error('Error', {
        description: error instanceof Error ? error.message : 'An unknown error occurred',
      });
    }
  };

  return (
    <>
      <div className="space-y-6">
        {/* Back button */}
        <Button variant="ghost" asChild>
          <Link to="/recipes">
            <ArrowLeft className="mr-2 h-4 w-4" />
            Back to Recipes
          </Link>
        </Button>

        {/* Hero section */}
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <RecipeTitle
              recipe={recipe}
              actions={
                <>
                  <KeepScreenOnToggle />
                  <ScopeToggle
                    iconOnly
                    value={scopeOf(recipe)}
                    onChange={(scope) =>
                      scope === 'private' ? setMakePrivateOpen(true) : setScope({ id: recipe._id, scope })
                    }
                    disabledReason={
                      recipe.householdId && recipe.userId !== myUserId
                        ? 'Only who added it can make it private'
                        : undefined
                    }
                  />
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={() => setShareOpen(true)}
                    aria-label={recipe.shareToken ? 'Shared by link' : 'Share'}
                    title={recipe.shareToken ? 'Shared by link' : 'Share'}
                    className={cn(recipe.shareToken && 'bg-accent text-brand-strong')}
                  >
                    {recipe.shareToken ? <Link2 /> : <Share2 />}
                  </Button>
                  <Button variant="outline" size="icon" asChild>
                    <Link to="/recipes/$recipeId/edit" params={{ recipeId }}>
                      <Pencil className="h-4 w-4" />
                    </Link>
                  </Button>
                  <Button variant="outline" size="icon" onClick={() => setDeleteDialogOpen(true)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </>
              }
            />
          </div>

          {/* Info sidebar */}
          <div className="space-y-4">
            <RecipeInfoCard recipe={recipe} />

            <Button className="w-full" onClick={() => setShoppingListDialogOpen(true)}>
              <ShoppingCart className="mr-2 h-4 w-4" />
              Add to Shopping List
            </Button>

            <Button variant="outline" className="w-full" onClick={() => setHistoryOpen(true)}>
              <History className="mr-2 h-4 w-4" />
              View History
            </Button>
          </div>
        </div>

        <RecipeIngredientsCard
          groups={recipe.ingredientGroups.map((group) => ({
            title: group.title,
            ingredients: group.ingredients.map((ri) => ({
              quantity: ri.quantity,
              unit: ri.unit,
              name: ri.ingredient?.name,
              emoji: ri.ingredient?.emoji,
              notes: ri.notes,
              action: <IngredientCartButton ingredientId={ri.ingredientId} />,
            })),
          }))}
        />

        <RecipeInstructionsCard instructions={recipe.instructions} />
      </div>
      <RecipeHistorySheet recipeId={recipe._id} open={historyOpen} onOpenChange={setHistoryOpen} />
      <AddToShoppingListDialog
        open={shoppingListDialogOpen}
        onOpenChange={setShoppingListDialogOpen}
        recipeId={recipeId as Id<'recipes'>}
        recipeTitle={recipe.title}
      />
      <ShareRecipeDialog
        open={shareOpen}
        onOpenChange={setShareOpen}
        recipeId={recipe._id}
        shareToken={recipe.shareToken}
      />
      <ConfirmDialog
        open={makePrivateOpen}
        onOpenChange={setMakePrivateOpen}
        title="Make this recipe private?"
        description="The other members of your household won't see it anymore."
        confirmLabel="Make private"
        onConfirm={() => setScope({ id: recipe._id, scope: 'private' })}
      />
      <ConfirmDeleteDialog
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}
        onConfirm={handleDelete}
        itemType="recipe"
        itemName={recipe.title}
      />
    </>
  );
}
