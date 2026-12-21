import { api } from '@convex/_generated/api';
import { convexQuery, useConvexMutation } from '@convex-dev/react-query';
import { useMutation, useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import type { FunctionReturnType } from 'convex/server';
import { groupBy, sortBy } from 'es-toolkit';
import { ChartNoAxesColumn, Check, Library, Plus, Star } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { UserAvatar } from '@/components/user-avatar';
import { cn } from '@/lib/utils';
import { BookCover } from './books/-components/book-cover';
import { BookLink, useAddSharedBook } from './books/-components/book-link';
import { BookProgressBar } from './books/-components/book-progress-bar';
import { BOOK_STATUS_META, findOwnCopy } from './books/-components/book-status';
import { ReaderPicker } from './books/-components/reader-picker';

type Book = FunctionReturnType<typeof api.readingShares.getReaders>[number]['books'][number];
type Share = FunctionReturnType<typeof api.readingShares.get>['shelves'][number];
type MyBook = FunctionReturnType<typeof api.books.getAll>[number];

export const Route = createFileRoute('/_authed/shelves/$userId')({
  component: ShelfComponent,
  context: () => ({ title: 'Books' }),
});

function SharedBookCard({ userId, book, ownCopy }: { userId: string; book: Book; ownCopy?: MyBook }) {
  const { mutate: addToLibrary, isPending } = useAddSharedBook(book.title);
  const { icon: StatusIcon, label, variant } = BOOK_STATUS_META[book.status];

  return (
    <Card size="sm" className="h-full pt-0 transition-shadow hover:shadow-lg">
      {/* Duplicate of the title link, so it's skipped by keyboard and screen readers */}
      <BookLink bookId={book._id} userId={userId} tabIndex={-1} aria-hidden>
        <BookCover book={book} className="rounded-none border-0 shadow-none" />
      </BookLink>
      <BookLink bookId={book._id} userId={userId} className="flex flex-col gap-0.5 px-(--card-spacing)">
        <h3 className="line-clamp-2 text-sm font-medium leading-snug hover:underline">{book.title}</h3>
        <p className="line-clamp-1 text-xs text-muted-foreground">{book.author}</p>
      </BookLink>
      <div className="mt-auto flex flex-col items-start gap-2 px-(--card-spacing)">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <Badge variant={variant}>
            <StatusIcon />
            {label}
          </Badge>
          {book.rating !== undefined && (
            <span className="flex items-center gap-0.5">
              <Star className="size-3 fill-current" />
              {book.rating}
            </span>
          )}
        </div>
        {book.status === 'in_progress' && (
          <div className="flex w-full items-center gap-2">
            {book.progressPercent !== undefined ? (
              <>
                <BookProgressBar value={book.progressPercent} className="flex-1" />
                <span className="text-xs tabular-nums text-muted-foreground">{book.progressPercent}%</span>
              </>
            ) : (
              <span className="text-xs tabular-nums text-muted-foreground">Page {book.pagesRead}</span>
            )}
          </div>
        )}
        {ownCopy ? (
          <Button variant="ghost" size="sm" className="w-full" asChild>
            <BookLink bookId={ownCopy._id}>
              <Check /> In your library
            </BookLink>
          </Button>
        ) : (
          <Button
            variant="outline"
            size="sm"
            className="w-full"
            disabled={isPending}
            onClick={() => addToLibrary({ id: book._id })}
          >
            <Plus /> Add to library
          </Button>
        )}
      </div>
    </Card>
  );
}

function ShelfComponent() {
  const { userId } = Route.useParams();
  const { data: shares } = useSuspenseQuery(convexQuery(api.readingShares.get, {}));
  const share = shares.shelves.find((s) => s.userId === userId);
  return share ? <Shelf share={share} sharesBack={shares.viewers.some((v) => v.userId === userId)} /> : <NotShared />;
}

function NotShared() {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Library />
        </EmptyMedia>
        <EmptyTitle>These books aren't shared with you</EmptyTitle>
        <EmptyDescription>Ask for a new invite link to see them.</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}

function Shelf({ share, sharesBack }: { share: Share; sharesBack: boolean }) {
  const { userId, name } = share;
  const navigate = useNavigate();
  const { data: readers } = useSuspenseQuery(convexQuery(api.readingShares.getReaders, { userIds: [userId] }));
  const books = readers[0]?.books ?? [];
  const { data: myBooks } = useSuspenseQuery(convexQuery(api.books.getAll, {}));
  const ownCopies = new Map(books.map((book) => [book._id, findOwnCopy(book, myBooks)]));
  const inCommon = [...ownCopies.values()].filter(Boolean).length;
  const { mutate: setFollowed } = useMutation({ mutationFn: useConvexMutation(api.readingShares.setFollowed) });
  const { mutate: shareBack, isPending } = useMutation({
    mutationFn: useConvexMutation(api.readingShares.shareBack),
    onSuccess: () => toast.success(`${name} can see your books now`),
  });
  const booksByStatus = groupBy(
    sortBy(books, [(book) => -(book.completedAt ?? book.cancelledAt ?? book.startedAt ?? book._creationTime)]),
    (book) => book.status,
  );
  const statuses = (['in_progress', 'not_started', 'done', 'cancelled'] as const).filter((s) => booksByStatus[s]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <UserAvatar user={share} size="lg" />
          <div>
            <h1 className="text-3xl font-bold tracking-tight">{name}'s books</h1>
            <p className="text-muted-foreground">
              Shared with you, read-only{inCommon > 0 && ` · ${inCommon} also in your library`}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <ReaderPicker
            value={userId}
            onChange={(id) =>
              navigate(id === 'me' ? { to: '/books', search: {} } : { to: '/shelves/$userId', params: { userId: id } })
            }
          />
          <Button
            variant="outline"
            title={share.followed ? 'On your dashboard and in your comparisons' : undefined}
            onClick={() => setFollowed({ id: share.shareId, followed: !share.followed })}
          >
            <Star className={cn(share.followed && 'fill-current text-brand')} />
            {share.followed ? 'Following' : 'Follow'}
          </Button>
          {!sharesBack && (
            <Button variant="outline" disabled={isPending} onClick={() => shareBack({ viewerId: userId })}>
              Share yours back
            </Button>
          )}
          <Button variant="outline" asChild>
            <Link to="/books/stats" search={{ readers: ['me', userId] }}>
              <ChartNoAxesColumn /> Stats
            </Link>
          </Button>
        </div>
      </div>

      {statuses.length === 0 ? (
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Library />
            </EmptyMedia>
            <EmptyTitle>No books yet</EmptyTitle>
            <EmptyDescription>{name} hasn't added any books they share.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        statuses.map((s) => (
          <section key={s} className="flex flex-col gap-3">
            <h2 className="text-lg font-semibold">
              {BOOK_STATUS_META[s].label}{' '}
              <span className="font-normal text-muted-foreground">{booksByStatus[s].length}</span>
            </h2>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
              {booksByStatus[s].map((book) => (
                <SharedBookCard key={book._id} userId={userId} book={book} ownCopy={ownCopies.get(book._id)} />
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  );
}
