import { api } from '@convex/_generated/api';
import type { Id } from '@convex/_generated/dataModel';
import { convexQuery, useConvexAction, useConvexMutation } from '@convex-dev/react-query';
import { useForm } from '@tanstack/react-form';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link, useLocation, useNavigate, useRouter } from '@tanstack/react-router';
import type { FunctionArgs, FunctionReturnType } from 'convex/server';
import { getDate, getMonth, getYear, intlFormatDistance, set } from 'date-fns';
import { Check, ExternalLink, Plus, Star, Trash2 } from 'lucide-react';
import { Fragment, useState } from 'react';
import { toast } from 'sonner';
import { z } from 'zod';
import { ConfirmDeleteDialog } from '@/components/confirm-delete-dialog';
import { DatePicker } from '@/components/date-picker';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field';
import { FieldInput, FieldTextarea } from '@/components/ui/form-fields';
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Spinner } from '@/components/ui/spinner';
import { Switch } from '@/components/ui/switch';
import { TagsInput } from '@/components/ui/tags-input';
import { UserAvatar } from '@/components/user-avatar';
import { formatDate } from '@/lib/format';
import { isbnSchema } from '@/lib/isbn';
import { toastWithUndo } from '@/lib/toast';
import { cn } from '@/lib/utils';
import { BookCover } from './book-cover';
import { BookLink, useAddSharedBook } from './book-link';
import { BookProgressPopover } from './book-progress';
import { BookProgressBar } from './book-progress-bar';
import { BookProgressChart } from './book-progress-chart';
import { BookRating } from './book-rating';
import { BookReadingLog } from './book-reading-log';
import { BOOK_STATUS_META, findOwnCopy, READING_FORMAT_LABELS } from './book-status';
import { BookStatusPicker } from './book-status-picker';
import { IsbnScanButton } from './isbn-scan-button';
import { getDaysToFinish } from './reading-days';

type OwnedBook = FunctionReturnType<typeof api.books.getById>;
type BookChanges = Omit<FunctionArgs<typeof api.books.updateDetails>, 'id'>;
type SharedBookResult = FunctionReturnType<typeof api.readingShares.getBook>;
type MyBook = FunctionReturnType<typeof api.books.getAll>[number];
type EditionBook = Pick<
  OwnedBook,
  'isbn' | 'pageCount' | 'readingFormat' | 'seriesName' | 'seriesPosition' | 'publishedYear' | 'publisher' | 'language'
>;

function getEditionDetails(book: EditionBook, includeIsbn = false) {
  return [
    ...(includeIsbn ? [{ label: 'ISBN', value: book.isbn }] : []),
    { label: 'Pages', value: book.pageCount },
    { label: 'Format', value: book.readingFormat && READING_FORMAT_LABELS[book.readingFormat] },
    {
      label: 'Series',
      value: [book.seriesName, book.seriesPosition && `#${book.seriesPosition}`].filter(Boolean).join(' '),
    },
    { label: 'Published', value: book.publishedYear },
    { label: 'Publisher', value: book.publisher },
    { label: 'Language', value: book.language },
  ].filter((detail) => detail.value);
}

function SheetLoadingState({ title, isError, errorText }: { title: string; isError: boolean; errorText: string }) {
  return (
    <SheetHeader className="items-center py-12">
      <SheetTitle className="sr-only">{title}</SheetTitle>
      <SheetDescription className="sr-only">Loading book details</SheetDescription>
      {isError ? <p className="text-sm text-muted-foreground">{errorText}</p> : <Spinner />}
    </SheetHeader>
  );
}

/** Opens either your own editable book sheet or a read-only shared book sheet over the current page. */
export function BookSheet({ bookId, bookOwner }: { bookId?: string; bookOwner?: string }) {
  if (!bookId) return null;
  return <ActiveBookSheet bookId={bookId as Id<'books'>} bookOwner={bookOwner} />;
}

function ActiveBookSheet({ bookId, bookOwner }: { bookId: Id<'books'>; bookOwner?: string }) {
  const router = useRouter();
  const navigate = useNavigate();
  const openedFromHere = useLocation({ select: (location) => location.state.bookSheet === true });
  const [open, setOpen] = useState(true);

  const close = () => {
    // Escape closes the sheet without blurring the focused input, which would skip its save-on-blur
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    setOpen(false);
  };

  const clearRoute = () => {
    if (openedFromHere) {
      router.history.back();
    } else {
      navigate({
        to: '.',
        search: (prev) => ({ ...prev, book: undefined, bookOwner: undefined }),
        replace: true,
        resetScroll: false,
      });
    }
  };

  return (
    <Sheet open={open} onOpenChange={(nextOpen) => !nextOpen && close()}>
      <SheetContent
        className="w-full gap-0 overflow-y-auto sm:max-w-md"
        // Fires after the exit animation; skipped when the sheet unmounts via browser back
        onCloseAutoFocus={() => !open && clearRoute()}
      >
        {bookOwner ? (
          <SharedBookSheetBody key={`${bookOwner}:${bookId}`} userId={bookOwner} bookId={bookId} />
        ) : (
          <OwnedBookSheetBody key={bookId} bookId={bookId} onClose={close} />
        )}
      </SheetContent>
    </Sheet>
  );
}

function OwnedBookSheetBody({ bookId, onClose }: { bookId: Id<'books'>; onClose: () => void }) {
  const { data: book, isError } = useQuery(convexQuery(api.books.getById, { id: bookId }));
  if (!book) return <SheetLoadingState title="Book" isError={isError} errorText="This book doesn't exist." />;
  return <OwnedBookDetails book={book} onClose={onClose} />;
}

function OwnedBookDetails({ book, onClose }: { book: OwnedBook; onClose: () => void }) {
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const { data: readingEvents } = useQuery(convexQuery(api.readingEvents.getForBook, { bookId: book._id }));
  const { mutateAsync: updateDetails } = useMutation({
    // Genre edits build on the current list, so show each one before the server confirms it
    mutationFn: useConvexMutation(api.books.updateDetails).withOptimisticUpdate((store, { id, genres }) => {
      const current = store.getQuery(api.books.getById, { id });
      if (current && genres) store.setQuery(api.books.getById, { id }, { ...current, genres });
    }),
  });
  const { mutate: removeBook } = useMutation({
    mutationFn: useConvexMutation(api.books.remove),
    onSuccess: () => toast.success('Book deleted'),
  });
  const { mutate: setIsbn, isPending: isUpdatingFromIsbn } = useMutation({
    mutationFn: useConvexAction(api.bookLookup.setIsbn),
    onSuccess: (isbn: string) => {
      // Shows the stored ISBN-13, so blurring the field again doesn't look like another change
      form.setFieldValue('isbn', isbn);
      toast.success('Book details updated');
    },
    onError: () => form.setFieldValue('isbn', book.isbn ?? ''),
  });

  const save = async (changes: BookChanges, undoChanges?: BookChanges) => {
    try {
      await updateDetails({ id: book._id, ...changes });
      if (undoChanges) {
        toastWithUndo('Saved', () => updateDetails({ id: book._id, ...undoChanges }));
      }
    } catch {
      // The mutation cache shows the error
    }
  };

  const form = useForm({
    defaultValues: { isbn: book.isbn ?? '', notes: book.notes ?? '' },
  });

  const handleDelete = () => {
    onClose();
    removeBook({ id: book._id });
  };

  const dates = [
    { key: 'startedAt', label: 'Started', value: book.startedAt, shown: book.status !== 'not_started' },
    { key: 'completedAt', label: 'Finished', value: book.completedAt, shown: book.status === 'done' },
    { key: 'cancelledAt', label: 'Stopped', value: book.cancelledAt, shown: book.status === 'cancelled' },
  ] as const;
  const shownDates = dates.filter((date) => date.shown);

  // Set from the catalog edition the ISBN points to
  const editionDetails = getEditionDetails(book);

  return (
    <>
      <SheetHeader className="flex-row gap-4 border-b pr-12">
        <BookCover book={book} className="w-24 shrink-0 self-start" />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <SheetTitle className="text-lg">{book.title}</SheetTitle>
          <p className="text-muted-foreground">{book.author}</p>
          <SheetDescription className="sr-only">Book details. Changes are saved automatically.</SheetDescription>
          <BookRating book={book} className="justify-start" />
          <div className="mt-1 flex flex-col gap-1">
            <div>
              <BookStatusPicker book={book} />
            </div>
            {book.status === 'in_progress' && <BookProgressPopover book={book} />}
          </div>
        </div>
      </SheetHeader>

      <FieldGroup className="gap-6 p-4">
        <div className="grid grid-cols-[6rem_minmax(0,1fr)] items-start gap-x-3 gap-y-1">
          <form.Field
            name="isbn"
            validators={{
              // Empty is allowed while typing; blurring an empty field shows the current ISBN again
              onChange: z
                .string()
                .transform((value) => value.trim() || undefined)
                .pipe(isbnSchema.optional()),
            }}
            listeners={{
              // A new ISBN replaces the title, cover, pages and the rest with that edition's
              onBlur: ({ value, fieldApi }) => {
                // An ISBN can be replaced but not removed, so an emptied field shows the current one again
                if (!value.trim()) fieldApi.setValue(book.isbn ?? '');
                else if (fieldApi.state.meta.isValid && value !== book.isbn) setIsbn({ id: book._id, isbn: value });
              },
            }}
          >
            {(field) => (
              <>
                <FieldLabel htmlFor={field.name} className="pt-2 font-normal text-muted-foreground">
                  ISBN
                </FieldLabel>
                <div className="flex items-center gap-1">
                  <FieldInput
                    field={field}
                    placeholder="Add the ISBN to fill in the details"
                    disabled={isUpdatingFromIsbn}
                    className="border-transparent bg-transparent shadow-none hover:border-input focus-visible:border-input dark:bg-transparent"
                  />
                  {isUpdatingFromIsbn ? (
                    <Spinner />
                  ) : (
                    <IsbnScanButton
                      variant="ghost"
                      onScan={(isbn) => {
                        field.handleChange(isbn);
                        if (isbn !== book.isbn) setIsbn({ id: book._id, isbn });
                      }}
                    />
                  )}
                </div>
              </>
            )}
          </form.Field>

          <FieldLabel htmlFor="genres" className="pt-2 font-normal text-muted-foreground">
            Genres
          </FieldLabel>
          <TagsInput
            id="genres"
            value={book.genres}
            onValueChange={(genres) => save({ genres }, { genres: book.genres })}
            placeholder="Add a genre..."
            className="border-transparent bg-transparent shadow-none hover:border-input focus-within:border-input dark:bg-transparent"
          />

          {shownDates.map((date) => (
            <Fragment key={date.key}>
              <FieldLabel htmlFor={date.key} className="pt-2 font-normal text-muted-foreground">
                {date.label}
              </FieldLabel>
              <DatePicker
                id={date.key}
                value={date.value === undefined ? undefined : new Date(date.value)}
                onValueChange={(day) => {
                  // Move to the picked day but keep the recorded time of day
                  const next = set(date.value ?? Date.now(), {
                    year: getYear(day),
                    month: getMonth(day),
                    date: getDate(day),
                  });
                  save({ [date.key]: next.getTime() });
                }}
                placeholder="Not set"
                className="border-transparent bg-transparent shadow-none hover:border-input focus-visible:border-input dark:bg-transparent"
              />
            </Fragment>
          ))}

          {editionDetails.map((detail) => (
            <Fragment key={detail.label}>
              <span className="pt-2 text-sm font-normal text-muted-foreground">{detail.label}</span>
              <span className="pt-2 text-sm">{detail.value}</span>
            </Fragment>
          ))}

          {book.goodreadsUrl && (
            <>
              <span className="pt-2 text-sm font-normal text-muted-foreground">Goodreads</span>
              <a
                href={book.goodreadsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1 pt-2 text-sm underline underline-offset-2"
              >
                Open <ExternalLink className="size-3.5" />
              </a>
            </>
          )}
        </div>

        <BookProgressChart book={book} events={readingEvents} />

        <BookReadingLog events={readingEvents} />

        {book.description && (
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">Description</span>
            <p className="whitespace-pre-line text-sm text-muted-foreground">{book.description}</p>
          </div>
        )}

        <form.Field
          name="notes"
          listeners={{
            onBlur: ({ value }) => value.trim() !== (book.notes ?? '') && save({ notes: value.trim() || null }),
          }}
        >
          {(field) => (
            <FieldTextarea
              field={field}
              label="Notes"
              placeholder="Anything you want to remember about this book..."
              rows={5}
            />
          )}
        </form.Field>

        <Field orientation="horizontal">
          <FieldContent>
            <FieldLabel htmlFor="private">Private</FieldLabel>
            <FieldDescription>Hidden from the people you share your reading with</FieldDescription>
          </FieldContent>
          <Switch
            id="private"
            checked={book.private ?? false}
            onCheckedChange={(checked) => save({ private: checked })}
          />
        </Field>
      </FieldGroup>

      <SheetFooter className="border-t">
        <Button variant="ghost" className="text-destructive" onClick={() => setDeleteDialogOpen(true)}>
          <Trash2 />
          Delete book
        </Button>
      </SheetFooter>

      <ConfirmDeleteDialog
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}
        onConfirm={handleDelete}
        itemType="book"
        itemName={book.title}
      />
    </>
  );
}

function ReadOnlyRating({ rating }: { rating: number }) {
  return (
    <div className="flex items-center gap-0.5" role="img" aria-label={`Rated ${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((star) => (
        <Star
          key={star}
          aria-hidden
          className={cn('size-3.5 text-muted-foreground/35', star <= rating && 'fill-brand text-brand')}
        />
      ))}
    </div>
  );
}

function SharedBookSheetBody({ userId, bookId }: { userId: string; bookId: Id<'books'> }) {
  const { data, isError } = useQuery(convexQuery(api.readingShares.getBook, { userId, id: bookId }));
  const { data: myBooks } = useQuery(convexQuery(api.books.getAll, {}));
  const ownCopy = data && myBooks ? findOwnCopy(data.book, myBooks) : undefined;
  if (!data) return <SheetLoadingState title="Shared book" isError={isError} errorText="This book isn't available." />;
  return <SharedBookDetails data={data} ownCopy={ownCopy} />;
}

function SharedBookDetails({ data, ownCopy }: { data: SharedBookResult; ownCopy?: MyBook }) {
  const { book, owner, readingEvents } = data;
  const { mutate: addToLibrary, isPending } = useAddSharedBook(book.title);

  const { icon: StatusIcon, label: statusLabel, variant: statusVariant } = BOOK_STATUS_META[book.status];
  const daysToFinish = getDaysToFinish(book);

  const dates = [
    {
      label: 'Started',
      value: book.startedAt !== undefined ? formatDate(book.startedAt) : undefined,
      shown: book.status !== 'not_started' && book.startedAt !== undefined,
    },
    {
      label: 'Finished',
      value:
        book.completedAt !== undefined
          ? `${formatDate(book.completedAt)}${daysToFinish ? ` (${daysToFinish} ${daysToFinish === 1 ? 'day' : 'days'})` : ''}`
          : undefined,
      shown: book.status === 'done' && book.completedAt !== undefined,
    },
    {
      label: 'Stopped',
      value: book.cancelledAt !== undefined ? formatDate(book.cancelledAt) : undefined,
      shown: book.status === 'cancelled' && book.cancelledAt !== undefined,
    },
  ].filter((date) => date.shown && date.value);

  const editionDetails = getEditionDetails(book, true);

  const ownCopySummary = ownCopy
    ? ownCopy.status === 'in_progress' && ownCopy.progressPercent !== undefined
      ? `In your library · ${ownCopy.progressPercent}%`
      : `In your library · ${BOOK_STATUS_META[ownCopy.status].label}`
    : undefined;

  return (
    <>
      <div className="flex items-center justify-between gap-2 border-b bg-muted/40 px-4 py-2.5 pr-12 text-xs text-muted-foreground">
        <Link
          to="/shelves/$userId"
          params={{ userId: owner.userId }}
          className="flex min-w-0 items-center gap-2 font-medium text-foreground hover:underline"
        >
          <UserAvatar user={owner} size="sm" className="size-5" />
          <span className="truncate">{owner.name}'s book</span>
        </Link>
        <span className="shrink-0">Shared · Read-only</span>
      </div>

      <SheetHeader className="flex-row gap-4 border-b">
        <BookCover book={book} className="w-24 shrink-0 self-start" />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <SheetTitle className="text-lg leading-snug">{book.title}</SheetTitle>
          <p className="text-sm text-muted-foreground">{book.author}</p>
          <SheetDescription className="sr-only">
            Shared book details for {book.title} from {owner.name}'s shelf.
          </SheetDescription>
          {book.rating !== undefined && <ReadOnlyRating rating={book.rating} />}
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <Badge variant={statusVariant}>
              <StatusIcon />
              {statusLabel}
            </Badge>
            {book.lastReadAt !== undefined && (
              <span className="text-xs text-muted-foreground">
                read {intlFormatDistance(book.lastReadAt, new Date(), { unit: 'day', locale: 'en-US' })}
              </span>
            )}
          </div>
          {book.status === 'in_progress' && (
            <div className="mt-1 flex flex-col gap-1">
              {book.progressPercent !== undefined && <BookProgressBar value={book.progressPercent} />}
              <span className="text-xs text-muted-foreground tabular-nums">
                {book.progressPercent !== undefined
                  ? `${book.progressPercent}% · ${book.pagesRead} / ${book.pageCount} pages`
                  : `Page ${book.pagesRead}`}
              </span>
            </div>
          )}
        </div>
      </SheetHeader>

      <div className="flex flex-col gap-6 p-4">
        {(book.genres.length > 0 || dates.length > 0 || editionDetails.length > 0 || book.goodreadsUrl) && (
          <div className="grid grid-cols-[6rem_minmax(0,1fr)] items-start gap-x-3 gap-y-2 text-sm">
            {book.genres.length > 0 && (
              <>
                <span className="text-muted-foreground">Genres</span>
                <div className="flex flex-wrap gap-1">
                  {book.genres.map((genre) => (
                    <Badge key={genre} variant="secondary" className="font-normal">
                      {genre}
                    </Badge>
                  ))}
                </div>
              </>
            )}

            {dates.map((date) => (
              <Fragment key={date.label}>
                <span className="text-muted-foreground">{date.label}</span>
                <span className="tabular-nums">{date.value}</span>
              </Fragment>
            ))}

            {editionDetails.map((detail) => (
              <Fragment key={detail.label}>
                <span className="text-muted-foreground">{detail.label}</span>
                <span className="break-words tabular-nums">{detail.value}</span>
              </Fragment>
            ))}

            {book.goodreadsUrl && (
              <>
                <span className="text-muted-foreground">Goodreads</span>
                <a
                  href={book.goodreadsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1 underline underline-offset-2"
                >
                  Open <ExternalLink className="size-3.5" />
                </a>
              </>
            )}
          </div>
        )}

        <BookProgressChart book={book} events={readingEvents} />

        <BookReadingLog events={readingEvents} />

        {book.description && (
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">Description</span>
            <p className="whitespace-pre-line text-sm text-muted-foreground">{book.description}</p>
          </div>
        )}
      </div>

      <SheetFooter className="flex-row items-center justify-between gap-2 border-t">
        {ownCopy ? (
          <>
            <span className="truncate text-xs text-muted-foreground">{ownCopySummary}</span>
            <Button variant="outline" size="sm" asChild>
              <BookLink bookId={ownCopy._id}>
                <Check /> Open my copy
              </BookLink>
            </Button>
          </>
        ) : (
          <Button size="sm" className="w-full" disabled={isPending} onClick={() => addToLibrary({ id: book._id })}>
            <Plus /> Add to my library
          </Button>
        )}
      </SheetFooter>
    </>
  );
}
