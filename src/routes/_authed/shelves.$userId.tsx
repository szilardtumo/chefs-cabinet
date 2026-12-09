import { api } from '@convex/_generated/api';
import type { Id } from '@convex/_generated/dataModel';
import { convexQuery, useConvexAction, useConvexMutation } from '@convex-dev/react-query';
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
import { toastError } from '@/lib/toast';
import { cn } from '@/lib/utils';
import { BookCover } from './books/-components/book-cover';
import { BOOK_STATUS_META } from './books/-components/book-status';
import { ReaderPicker } from './books/-components/reader-picker';

type Book = FunctionReturnType<typeof api.readingShares.getReaders>[number]['books'][number];
type Share = FunctionReturnType<typeof api.readingShares.get>['shelves'][number];
type MyBook = FunctionReturnType<typeof api.books.getAll>[number];

const titleAndAuthor = (book: Book | MyBook) => `${book.title}|${book.author}`.toLowerCase().replace(/\s+/g, ' ');

/** The user's own copy of a shared book: the same ISBN, or the same title and author when either has none. */
const findOwnCopy = (book: Book, myBooks: MyBook[]) =>
  myBooks.find((mine) => (book.isbn && mine.isbn === book.isbn) || titleAndAuthor(mine) === titleAndAuthor(book));

export const Route = createFileRoute('/_authed/shelves/$userId')({
  component: ShelfComponent,
  context: () => ({ title: 'Books' }),
});

function SharedBookCard({ book, ownCopy }: { book: Book; ownCopy?: MyBook }) {
  const navigate = useNavigate();
  const { mutate: addToLibrary, isPending } = useMutation({
    mutationFn: useConvexAction(api.readingShares.addToLibrary),
    onSuccess: (bookId: Id<'books'>) =>
      toast.success(`Added ${book.title} to your library`, {
        action: { label: 'Open', onClick: () => navigate({ to: '/books/$bookId', params: { bookId } }) },
      }),
    onError: toastError,
  });
  const { icon: StatusIcon, label, variant } = BOOK_STATUS_META[book.status];

  return (
    <Card size="sm" className="h-full pt-0">
      <BookCover book={book} className="rounded-none border-0 shadow-none" />
      <div className="flex flex-col gap-0.5 px-(--card-spacing)">
        <h3 className="line-clamp-2 text-sm font-medium leading-snug">{book.title}</h3>
        <p className="line-clamp-1 text-xs text-muted-foreground">{book.author}</p>
      </div>
      <div className="mt-auto flex flex-col items-start gap-2 px-(--card-spacing)">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <Badge variant={variant}>
            <StatusIcon />
            {label}
          </Badge>
          {book.status === 'in_progress' && book.progressPercent !== undefined && <span>{book.progressPercent}%</span>}
          {book.rating !== undefined && (
            <span className="flex items-center gap-0.5">
              <Star className="size-3 fill-current" />
              {book.rating}
            </span>
          )}
        </div>
        {ownCopy ? (
          <Button variant="ghost" size="sm" className="w-full" asChild>
            <Link to="/books/$bookId" params={{ bookId: ownCopy._id }}>
              <Check /> In your library
            </Link>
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
  const { mutate: setFollowed } = useMutation({
    mutationFn: useConvexMutation(api.readingShares.setFollowed),
    onError: toastError,
  });
  const { mutate: shareBack, isPending } = useMutation({
    mutationFn: useConvexMutation(api.readingShares.shareBack),
    onSuccess: () => toast.success(`${name} can see your books now`),
    onError: toastError,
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
                <SharedBookCard key={book._id} book={book} ownCopy={ownCopies.get(book._id)} />
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  );
}
