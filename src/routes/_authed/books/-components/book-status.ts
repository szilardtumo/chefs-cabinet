import type { api } from '@convex/_generated/api';
import type { Doc } from '@convex/_generated/dataModel';
import type { FunctionReturnType } from 'convex/server';
import { Bookmark, BookOpen, CircleCheck, CircleX, type LucideIcon } from 'lucide-react';
import type { ComponentProps } from 'react';
import type { Badge } from '@/components/ui/badge';

// Kept out of the component files so editing them stays a Fast Refresh instead of a full page reload

export type BookStatus = FunctionReturnType<typeof api.books.getAll>[number]['status'];
export type ReadingFormat = NonNullable<Doc<'books'>['readingFormat']>;

export const READING_FORMAT_LABELS: Record<ReadingFormat, string> = {
  book: 'Book',
  ebook: 'eBook',
  audiobook: 'Audiobook',
  pdf: 'PDF',
  article: 'Article',
};

const titleAndAuthor = (book: { title: string; author: string }) =>
  `${book.title}|${book.author}`.toLowerCase().replace(/\s+/g, ' ');

/** Finds the matching copy of a book in a list: same ISBN, or same normalized title and author. */
export function findOwnCopy<T extends { title: string; author: string; isbn?: string }>(
  book: { title: string; author: string; isbn?: string },
  myBooks: T[],
) {
  return myBooks.find(
    (mine) => (book.isbn && mine.isbn === book.isbn) || titleAndAuthor(mine) === titleAndAuthor(book),
  );
}

export const BOOK_STATUSES = [
  'not_started',
  'in_progress',
  'done',
  'cancelled',
] as const satisfies readonly BookStatus[];

export const BOOK_STATUS_META: Record<
  BookStatus,
  { label: string; variant: ComponentProps<typeof Badge>['variant']; icon: LucideIcon }
> = {
  not_started: { label: 'Want to read', variant: 'outline', icon: Bookmark },
  in_progress: { label: 'Reading', variant: 'brand-soft', icon: BookOpen },
  done: { label: 'Finished', variant: 'success-soft', icon: CircleCheck },
  cancelled: { label: 'Did not finish', variant: 'destructive-soft', icon: CircleX },
};
