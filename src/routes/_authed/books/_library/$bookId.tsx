import { createFileRoute, redirect } from '@tanstack/react-router';

// Legacy URL; book sheets now open over any page through the `book` search param
export const Route = createFileRoute('/_authed/books/_library/$bookId')({
  beforeLoad: ({ params, search }) => {
    throw redirect({
      to: '/books',
      search: { ...search, book: params.bookId, bookOwner: undefined },
      replace: true,
    });
  },
});
