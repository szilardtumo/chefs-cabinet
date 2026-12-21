import { api } from '@convex/_generated/api';
import type { Id } from '@convex/_generated/dataModel';
import { useConvexAction } from '@convex-dev/react-query';
import { useMutation } from '@tanstack/react-query';
import { Link, useNavigate, useRouter, useSearch } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { toast } from 'sonner';

type BookLinkProps = {
  bookId: Id<'books'>;
  /** Set for someone else's book to open their shared book sheet; omit for your own book. */
  userId?: string;
  className?: string;
  title?: string;
  tabIndex?: number;
  'aria-hidden'?: boolean;
  children: ReactNode;
};

/** Opens a book sheet over the current page via search params without redirecting to `/books` or `/shelves`. */
export function BookLink({
  bookId,
  userId,
  className,
  title,
  tabIndex,
  'aria-hidden': ariaHidden,
  children,
}: BookLinkProps) {
  const isSheetOpen = useSearch({ from: '/_authed', select: (search) => Boolean(search.book) });

  return (
    <Link
      to="."
      search={(prev) => ({ ...prev, book: bookId, bookOwner: userId })}
      state={isSheetOpen ? (prev) => prev : { bookSheet: true }}
      replace={isSheetOpen}
      resetScroll={false}
      className={className}
      title={title}
      tabIndex={tabIndex}
      aria-hidden={ariaHidden}
    >
      {children}
    </Link>
  );
}

/** Copies someone's shared book into your library and offers to open it in-place from the toast. */
export function useAddSharedBook(title: string) {
  const router = useRouter();
  const navigate = useNavigate();

  return useMutation({
    mutationFn: useConvexAction(api.readingShares.addToLibrary),
    onSuccess: (bookId: Id<'books'>) =>
      toast.success(`Added ${title} to your library`, {
        action: {
          label: 'Open',
          onClick: () => {
            const isSheetOpen = Boolean((router.state.location.search as { book?: string }).book);
            navigate({
              to: '.',
              search: (prev) => ({ ...prev, book: bookId, bookOwner: undefined }),
              state: isSheetOpen ? (prev) => prev : { bookSheet: true },
              replace: isSheetOpen,
              resetScroll: false,
            });
          },
        },
      }),
  });
}

declare module '@tanstack/react-router' {
  interface HistoryState {
    bookSheet?: boolean;
  }
}
