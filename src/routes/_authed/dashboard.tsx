import { api } from '@convex/_generated/api';
import type { Id } from '@convex/_generated/dataModel';
import { convexQuery, useConvexMutation } from '@convex-dev/react-query';
import { useMutation, useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { intlFormatDistance, startOfToday, startOfWeek } from 'date-fns';
import { sortBy, sumBy } from 'es-toolkit';
import { BookOpen, Flame, Library, Sparkles } from 'lucide-react';
import { useEffect } from 'react';
import { z } from 'zod';
import { RecipeCard } from '@/components/recipe-card';
import { useHousehold } from '@/components/scope';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { UserAvatar } from '@/components/user-avatar';
import { formatDate } from '@/lib/format';
import { BookCard } from './books/-components/book-card';
import { BookCover } from './books/-components/book-cover';
import { BookLink } from './books/-components/book-link';
import { BookProgressBar } from './books/-components/book-progress-bar';
import { countDaysRead, formatDaysRead, getPagesByDay, getThisWeek } from './books/-components/reading-days';
import { WeekStrip } from './books/-components/week-strip';
import { ShoppingList } from './shopping/-components/ShoppingList';
import { TodoList } from './todos/-components/todo-list';

export const Route = createFileRoute('/_authed/dashboard')({
  // The date, today's pages and the streak follow the reader's local day, which the server can't know
  ssr: false,
  component: DashboardComponent,
  // Set by the "Voice command" app shortcut (`shortcuts` in site.webmanifest); `VoiceCommandProvider` handles it
  validateSearch: z.object({ listen: z.boolean().optional().catch(undefined) }),
});

function DashboardComponent() {
  const { mutateAsync: seedUserData } = useMutation({
    mutationFn: useConvexMutation(api.seed.seedUserData),
  });
  const { mutateAsync: checkSeeded } = useMutation({
    mutationFn: useConvexMutation(api.seed.checkSeeded),
  });

  // Auto-seed on first visit
  useEffect(() => {
    const initializeData = async () => {
      const result = await checkSeeded(undefined);
      if (!result.isSeeded) {
        await seedUserData(undefined);
      }
    };
    initializeData();
  }, [checkSeeded, seedUserData]);

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-3xl font-bold tracking-tight">
        {formatDate(new Date(), { weekday: 'long', year: undefined })}
      </h1>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        {/* Stacks per column, so the short reading card doesn't leave a hole beside a long list */}
        <div className="flex flex-col gap-6">
          <ReadingNowCard />
          <FriendsCard />
          <TodosCard />
        </div>
        <ShoppingCard />
      </div>

      <RecentRecipesCard />
    </div>
  );
}

function ReadingNowCard() {
  const { data: books } = useSuspenseQuery(convexQuery(api.books.getAll, {}));
  const { data: readingEvents } = useSuspenseQuery(convexQuery(api.readingEvents.getAll, {}));
  const { data: settings } = useSuspenseQuery(convexQuery(api.users.getSettings, {}));

  const pagesByDay = getPagesByDay(readingEvents);
  const pagesToday = pagesByDay[startOfToday().getTime()] ?? 0;
  const daysRead = countDaysRead(getThisWeek(pagesByDay));
  const goal = settings.weeklyReadingGoal;
  const readingBooks = sortBy(
    books.filter((book) => book.status === 'in_progress'),
    [(book) => -(book.lastReadAt ?? book.startedAt ?? 0)],
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>Reading now</CardTitle>
        <CardDescription className="flex items-center gap-1.5">
          {pagesToday ? `${pagesToday} pages today` : 'No reading logged today'}
          {(daysRead > 0 || goal) && (
            <>
              <span aria-hidden>·</span>
              <Flame className="size-3.5 text-brand" />
              {formatDaysRead(daysRead, goal)} this week
            </>
          )}
        </CardDescription>
        <CardAction>
          <Button variant="ghost" size="sm" asChild>
            <Link to="/books">Library</Link>
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        {readingBooks.length === 0 ? (
          <Empty className="border border-dashed">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Library />
              </EmptyMedia>
              <EmptyTitle>No book in progress</EmptyTitle>
              <EmptyDescription>Start one from your want-to-read shelf.</EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button variant="outline" size="sm" asChild>
                <Link to="/books" search={{ status: 'not_started' }}>
                  Want to read
                </Link>
              </Button>
            </EmptyContent>
          </Empty>
        ) : (
          <div className="flex flex-col gap-4">
            {readingBooks.map((book) => (
              <BookCard key={book._id} book={book} orientation="horizontal" />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/** The week of the user and the followed people who share their reading, whoever read last first. */
function FriendsCard() {
  const { data: shares } = useSuspenseQuery(convexQuery(api.readingShares.get, {}));
  const todayStart = startOfToday().getTime();
  const since = startOfWeek(todayStart, { weekStartsOn: 1 }).getTime();
  const { data: friends } = useSuspenseQuery(convexQuery(api.readingShares.friends, { since }));
  const { data: books } = useSuspenseQuery(convexQuery(api.books.getAll, {}));
  const { data: readingEvents } = useSuspenseQuery(convexQuery(api.readingEvents.getAll, {}));
  const { members } = useHousehold();
  if (shares.shelves.length === 0) return null;

  const me = members.find((member) => member.isMe);
  const rows = sortBy(
    [
      {
        userId: undefined,
        name: me?.name ?? 'You',
        imageUrl: me?.imageUrl,
        books: books.filter((book) => book.status === 'in_progress'),
        readingEvents,
        lastReadAt: readingEvents.at(-1)?.at,
      },
      ...friends,
    ],
    [(row) => -(row.lastReadAt ?? 0)],
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>Friends</CardTitle>
        <CardDescription>This week, whoever read last first</CardDescription>
        <CardAction>
          <Button variant="ghost" size="sm" asChild>
            <Link to="/books/stats">Compare</Link>
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <FriendsReadingList rows={rows} todayStart={todayStart} />

        {friends.length === 0 && (
          <p className="text-sm text-muted-foreground">
            Follow people on their shelf or in{' '}
            <Link to="/settings" className="underline">
              Settings
            </Link>{' '}
            to see their week here.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

type FriendRow = {
  userId?: string;
  name: string;
  imageUrl?: string;
  books: {
    _id: Id<'books'>;
    title: string;
    coverUrl: string | null;
    pagesRead: number;
    pageCount?: number;
    progressPercent?: number;
    startedAt?: number;
    lastReadAt?: number;
  }[];
  readingEvents: Parameters<typeof getPagesByDay>[0];
  lastReadAt?: number;
};

function FriendsReadingList({ rows, todayStart }: { rows: FriendRow[]; todayStart: number }) {
  const now = new Date();

  return (
    <div className="flex flex-col gap-2.5">
      {rows.map((row) => {
        const week = getThisWeek(getPagesByDay(row.readingEvents));
        const pagesThisWeek = sumBy(week, (day) => day.pages);
        const activeBooks = sortBy(row.books, [(book) => -(book.lastReadAt ?? book.startedAt ?? 0)]);
        const shelfLink = row.userId
          ? { to: '/shelves/$userId' as const, params: { userId: row.userId } }
          : { to: '/books' as const };

        return (
          <div key={row.userId ?? 'me'} className="flex flex-col gap-2 rounded-lg border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Link {...shelfLink} className="flex min-w-0 items-center gap-2 text-sm font-medium hover:underline">
                <UserAvatar user={row} size="sm" />
                <span className="truncate">{row.userId ? row.name : 'You'}</span>
                <span className="shrink-0 font-normal text-muted-foreground">
                  ·{' '}
                  {row.lastReadAt === undefined
                    ? 'no reading yet'
                    : `read ${intlFormatDistance(row.lastReadAt, now, { unit: 'day', locale: 'en-US' })}`}
                </span>
              </Link>
              <div className="flex items-center gap-2 text-xs text-muted-foreground tabular-nums">
                <WeekStrip week={week} />
                <span>{pagesThisWeek}p</span>
              </div>
            </div>

            {activeBooks.length === 0 ? (
              <p className="text-xs text-muted-foreground">No book in progress</p>
            ) : (
              <div className="flex flex-col gap-1.5">
                {activeBooks.map((book) => {
                  const pagesToday = Math.max(
                    0,
                    sumBy(
                      row.readingEvents.filter((event) => event.bookId === book._id && event.at >= todayStart),
                      (event) => event.pagesDelta,
                    ),
                  );
                  const todayDeltaPercent =
                    book.pageCount && pagesToday > 0 && book.progressPercent !== undefined
                      ? Math.min(book.progressPercent, Math.round((pagesToday / book.pageCount) * 100))
                      : 0;

                  return (
                    <BookLink
                      key={book._id}
                      bookId={book._id}
                      userId={row.userId}
                      className="group -mx-1.5 flex items-center gap-2.5 rounded-md p-1.5 transition-colors hover:bg-muted/50"
                    >
                      <BookCover book={book} className="w-8 shrink-0" />
                      <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="truncate text-sm font-medium group-hover:underline">{book.title}</span>
                          {pagesToday > 0 && (
                            <span className="shrink-0 text-xs font-medium text-brand-strong tabular-nums">
                              +{pagesToday}p today
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          {book.progressPercent !== undefined ? (
                            <>
                              <BookProgressBar
                                value={book.progressPercent}
                                delta={todayDeltaPercent}
                                className="flex-1"
                              />
                              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                                {book.progressPercent}% · p. {book.pagesRead}/{book.pageCount}
                              </span>
                            </>
                          ) : (
                            <span className="text-xs text-muted-foreground tabular-nums">Page {book.pagesRead}</span>
                          )}
                        </div>
                      </div>
                    </BookLink>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function ShoppingCard() {
  const { data: list } = useSuspenseQuery(convexQuery(api.shoppingLists.get, {}));
  const toBuy = list?.items.filter((item) => !item.checked && !item.skipped).length ?? 0;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Shopping list</CardTitle>
        <CardDescription>{toBuy ? `${toBuy} to buy` : 'Nothing to buy'}</CardDescription>
        <CardAction>
          <Button variant="ghost" size="sm" asChild>
            <Link to="/shopping">Open</Link>
          </Button>
        </CardAction>
      </CardHeader>
      {list && (
        <CardContent>
          <ShoppingList list={list} />
        </CardContent>
      )}
    </Card>
  );
}

function TodosCard() {
  const { data: todos } = useSuspenseQuery(convexQuery(api.todos.getAll, { completedSince: startOfToday().getTime() }));
  const open = todos.filter((todo) => !todo.completedAt).length;

  return (
    <Card>
      <CardHeader>
        <CardTitle>To-dos</CardTitle>
        <CardDescription>
          {open ? `${open} to do` : 'All done'} · {todos.length - open} done today
        </CardDescription>
        <CardAction>
          <Button variant="ghost" size="sm" asChild>
            <Link to="/todos">Open</Link>
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        <TodoList todos={todos} />
      </CardContent>
    </Card>
  );
}

function RecentRecipesCard() {
  const { data: recipes } = useSuspenseQuery(convexQuery(api.recipes.getAll, {}));

  const recentRecipes = sortBy(recipes, [(recipe) => -recipe.updatedAt]).slice(0, 6);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Recently updated recipes</CardTitle>
        <CardAction className="flex gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link to="/recipes/import">
              <Sparkles />
              Import recipe
            </Link>
          </Button>
          <Button variant="ghost" size="sm" asChild>
            <Link to="/recipes">All recipes</Link>
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        {recentRecipes.length === 0 ? (
          <Empty className="border border-dashed">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <BookOpen />
              </EmptyMedia>
              <EmptyTitle>No recipes yet</EmptyTitle>
              <EmptyDescription>Import one from a link or write your own.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {recentRecipes.map((recipe) => (
              <RecipeCard key={recipe._id} recipe={recipe} />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
