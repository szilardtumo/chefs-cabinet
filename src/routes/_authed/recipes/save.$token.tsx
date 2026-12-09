import { api } from '@convex/_generated/api';
import { convexQuery } from '@convex-dev/react-query';
import { useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { NotFound } from '@/components/not-found';
import { RecipeForm } from './-components/recipe-form';

export const Route = createFileRoute('/_authed/recipes/save/$token')({
  component: SaveRecipeCopyComponent,
  context: () => ({ title: 'Save a copy' }),
});

/**
 * Saves a copy of a shared recipe. Its ingredients are matched to the user's own by name; the rest show as new in
 * the form, where they can be swapped for an existing ingredient, and are created on save.
 */
function SaveRecipeCopyComponent() {
  const { token } = Route.useParams();
  const navigate = useNavigate();
  const { data: recipe } = useSuspenseQuery(convexQuery(api.recipeLinks.get, { token }));
  const { data: ingredients } = useSuspenseQuery(convexQuery(api.ingredients.getAll, {}));

  // Matched once, so a change to the recipe or the ingredients while the form is open doesn't reset it
  const [initialValues] = useState(() => {
    if (!recipe) return undefined;
    const byName = new Map(ingredients.map((ingredient) => [ingredient.name.trim().toLowerCase(), ingredient._id]));
    const link = `${window.location.origin}/shared/recipes/${token}`;
    return {
      ...recipe,
      source: [recipe.source, link].filter(Boolean).join('\n'),
      ingredientGroups: recipe.ingredientGroups.map((group) => ({
        title: group.title,
        ingredients: group.ingredients.map(({ name, quantity, unit, notes }) => {
          const ingredientId = byName.get(name.trim().toLowerCase());
          return { quantity, unit, notes, ...(ingredientId ? { ingredientId } : { newIngredientName: name }) };
        }),
      })),
    };
  });

  if (!initialValues) {
    return (
      <NotFound>This link doesn't work anymore. The recipe was deleted, or its owner stopped sharing it.</NotFound>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Save a copy</h1>
        <p className="text-muted-foreground">
          Check the recipe before saving. Ingredients you don't have yet are marked as new and are added to your
          ingredients.
        </p>
      </div>

      <RecipeForm
        mode="create"
        initialValues={initialValues}
        onSuccess={(recipeId) => navigate({ to: '/recipes/$recipeId', params: { recipeId } })}
        onCancel={() => navigate({ to: '/shared/recipes/$token', params: { token } })}
      />
    </div>
  );
}
