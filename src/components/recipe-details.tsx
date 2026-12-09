import { ChefHat, Clock, LinkIcon, Users } from 'lucide-react';
import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';

/** The parts of a recipe page shown both to its owner and to anyone opening its share link. */

export function RecipeTitle({
  recipe,
  actions,
}: {
  recipe: { title: string; description: string; imageUrl?: string; tags: string[] };
  actions?: ReactNode;
}) {
  return (
    <div className="space-y-6">
      {recipe.imageUrl && (
        <img src={recipe.imageUrl} alt={recipe.title} className="w-full h-96 object-cover rounded-lg" />
      )}

      <div>
        <div className="flex items-start justify-between gap-4 mb-4">
          <div>
            <h1 className="text-4xl font-bold tracking-tight mb-2">{recipe.title}</h1>
            <p className="text-lg text-muted-foreground">{recipe.description}</p>
          </div>
          {actions && <div className="flex gap-2">{actions}</div>}
        </div>

        {recipe.tags.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {recipe.tags.map((tag) => (
              <Badge key={tag} variant="secondary">
                {tag}
              </Badge>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function formatMinutes(minutes?: number) {
  return minutes !== undefined ? Intl.NumberFormat('en-US', { style: 'unit', unit: 'minute' }).format(minutes) : 'N/A';
}

export function RecipeInfoCard({
  recipe,
}: {
  recipe: { prepTime?: number; cookingTime?: number; servings?: number; source?: string };
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Recipe Info</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center gap-3">
          <ChefHat className="h-5 w-5 text-muted-foreground" />
          <div>
            <p className="text-sm font-medium">Prep Time</p>
            <p className="text-sm text-muted-foreground">{formatMinutes(recipe.prepTime)}</p>
          </div>
        </div>
        <Separator />
        <div className="flex items-center gap-3">
          <Clock className="h-5 w-5 text-muted-foreground" />
          <div>
            <p className="text-sm font-medium">Cook Time</p>
            <p className="text-sm text-muted-foreground">{formatMinutes(recipe.cookingTime)}</p>
          </div>
        </div>
        <Separator />
        <div className="flex items-center gap-3">
          <Users className="h-5 w-5 text-muted-foreground" />
          <div>
            <p className="text-sm font-medium">Servings</p>
            <p className="text-sm text-muted-foreground">{recipe.servings !== undefined ? recipe.servings : 'N/A'}</p>
          </div>
        </div>
        <Separator />
        <div className="flex items-center gap-3">
          <LinkIcon className="h-5 w-5 text-muted-foreground" />
          <div>
            <p className="text-sm font-medium">Source</p>
            <p className="text-sm text-muted-foreground whitespace-pre-line wrap-anywhere">
              {recipe.source?.split(/(https?:\/\/\S+)/).map((part, index) =>
                index % 2 === 1 ? (
                  <a
                    // biome-ignore lint/suspicious/noArrayIndexKey: the parts are fixed for a given source
                    key={index}
                    className="hover:underline"
                    href={part}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {part}
                  </a>
                ) : (
                  part
                ),
              )}
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

type IngredientRow = {
  quantity?: number;
  unit?: string;
  name?: string;
  emoji?: string;
  notes?: string;
  /** Shown before the ingredient, such as the shopping cart button */
  action?: ReactNode;
};

export function RecipeIngredientsCard({ groups }: { groups: Array<{ title: string; ingredients: IngredientRow[] }> }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Ingredients</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid gap-6 grid-cols-[repeat(auto-fit,minmax(min(100%,16rem),1fr))]">
          {groups.length > 0 ? (
            groups.map((group, groupIndex) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: sections have no id and only change with the whole recipe
              <div key={`${group.title ?? 'section'}-${groupIndex}`} className="space-y-2">
                {group.title && <h3 className="text-sm font-semibold text-foreground">{group.title}</h3>}
                <ul className="space-y-2">
                  {group.ingredients.map((row, index) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: rows have no id and only change with the whole recipe
                    <li key={index} className="flex items-center gap-1">
                      {row.action}
                      <div>
                        <span className="italic">
                          {row.quantity} {row.quantity !== undefined ? row.unit : ''}
                        </span>{' '}
                        {row.name} {row.emoji}{' '}
                        {row.notes && <span className="text-muted-foreground text-sm italic">({row.notes})</span>}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ))
          ) : (
            <p className="text-muted-foreground">No ingredients.</p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

export function RecipeInstructionsCard({ instructions }: { instructions: Array<{ title?: string; steps: string[] }> }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Instructions</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid gap-6 grid-cols-[repeat(auto-fit,minmax(min(100%,16rem),1fr))]">
          {instructions.length > 0 ? (
            instructions.map((group, groupIndex) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: sections have no id and only change with the whole recipe
              <div key={`${group.title ?? 'section'}-${groupIndex}`} className="space-y-2">
                {group.title && <h3 className="text-sm font-semibold">{group.title}</h3>}
                <ol className="list-decimal list-inside space-y-2">
                  {group.steps.map((step, stepIndex) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: stable order within section
                    <li key={stepIndex}>{step}</li>
                  ))}
                </ol>
              </div>
            ))
          ) : (
            <p className="text-muted-foreground">No instructions.</p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
