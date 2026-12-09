import { api } from '@convex/_generated/api';
import { convexQuery } from '@convex-dev/react-query';
import { useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { BookmarkPlus } from 'lucide-react';
import { Logo } from '@/components/logo';
import { NotFound } from '@/components/not-found';
import {
  RecipeInfoCard,
  RecipeIngredientsCard,
  RecipeInstructionsCard,
  RecipeTitle,
} from '@/components/recipe-details';
import { Button } from '@/components/ui/button';

export const Route = createFileRoute('/shared/recipes/$token')({
  component: SharedRecipeComponent,
});

/** A recipe opened through its share link: read-only, and open to anyone with the link. */
function SharedRecipeComponent() {
  const { token } = Route.useParams();
  const { data: recipe } = useSuspenseQuery(convexQuery(api.recipeLinks.get, { token }));

  return (
    <div className="mx-auto max-w-6xl p-4 sm:p-8 space-y-6">
      <Link to="/" className="flex items-center gap-2 font-semibold">
        <Logo className="size-6" />
        Chef's Cabinet
      </Link>

      {recipe ? (
        <>
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <RecipeTitle recipe={recipe} />
            </div>
            <div className="space-y-4">
              <RecipeInfoCard recipe={recipe} />
              <Button className="w-full" asChild>
                <Link to="/recipes/save/$token" params={{ token }}>
                  <BookmarkPlus />
                  Save a copy
                </Link>
              </Button>
            </div>
          </div>

          <RecipeIngredientsCard groups={recipe.ingredientGroups} />
          <RecipeInstructionsCard instructions={recipe.instructions} />
        </>
      ) : (
        <NotFound>This link doesn't work anymore. The recipe was deleted, or its owner stopped sharing it.</NotFound>
      )}
    </div>
  );
}
