import { api } from '@convex/_generated/api';
import { convexQuery } from '@convex-dev/react-query';
import { useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { BookOpen, ChevronDown, Pencil, Plus, Search, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { RecipeCard } from '@/components/recipe-card';
import { ScopeFilter, useScopeFilter } from '@/components/scope';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { RecipeImports } from './-components/recipe-imports';

export const Route = createFileRoute('/_authed/recipes/')({
  component: RecipesComponent,
  context: () => ({ title: 'Recipes' }),
});

function RecipesComponent() {
  const { data: recipes } = useSuspenseQuery(convexQuery(api.recipes.getAll, {}));
  const [searchQuery, setSearchQuery] = useState('');
  const { filter, setFilter, matches } = useScopeFilter('recipe');

  const filteredRecipes = recipes.filter(
    (recipe) => recipe.title.toLowerCase().includes(searchQuery.toLowerCase()) && matches(recipe),
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Recipes</h1>
          <p className="text-muted-foreground">Your collection of delicious recipes</p>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button>
              <Plus />
              Add Recipe
              <ChevronDown />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem asChild>
              <Link to="/recipes/import">
                <Sparkles /> Import from source
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link to="/recipes/new">
                <Pencil /> Create from scratch
              </Link>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <RecipeImports />

      {/* Search */}
      <Card>
        <CardContent className="pt-6 space-y-4">
          <ScopeFilter value={filter} onChange={setFilter} />
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search recipes..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9"
            />
          </div>
        </CardContent>
      </Card>

      {/* Recipes Grid */}
      {!filteredRecipes || filteredRecipes.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16">
            <BookOpen className="h-16 w-16 text-muted-foreground mb-4" />
            <h3 className="text-lg font-semibold mb-2">No recipes yet</h3>
            <p className="text-muted-foreground text-center mb-4">
              {searchQuery ? 'No recipes match your search' : 'Start building your recipe collection!'}
            </p>
            {!searchQuery && (
              <Button asChild>
                <Link to="/recipes/new">Create Your First Recipe</Link>
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {filteredRecipes.map((recipe) => (
            <RecipeCard key={recipe._id} recipe={recipe} />
          ))}
        </div>
      )}
    </div>
  );
}
