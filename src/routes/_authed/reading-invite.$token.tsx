import { api } from '@convex/_generated/api';
import { convexQuery, useConvexMutation } from '@convex-dev/react-query';
import { useMutation, useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { BookOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Spinner } from '@/components/ui/spinner';
import { toastError } from '@/lib/toast';

export const Route = createFileRoute('/_authed/reading-invite/$token')({
  component: ReadingInviteComponent,
  context: () => ({ title: 'Invite' }),
});

function ReadingInviteComponent() {
  const { token } = Route.useParams();
  const navigate = useNavigate();
  const { data: invite } = useSuspenseQuery(convexQuery(api.readingShares.getInvite, { token }));
  const {
    mutate: accept,
    isPending,
    isSuccess,
  } = useMutation({
    mutationFn: useConvexMutation(api.readingShares.acceptInvite),
    onSuccess: (ownerId: string) => navigate({ to: '/shelves/$userId', params: { userId: ownerId } }),
    onError: toastError,
  });

  // Accepting uses up the invite, which would flash the "used" message before the page changes
  if (isPending || isSuccess) return <Spinner className="mx-auto my-12" />;

  const name = invite.status === 'invalid' ? '' : invite.ownerName;

  const message = {
    invalid: { title: 'This invite link is used or expired', description: 'Ask for a new link.' },
    self: {
      title: 'This is your own link',
      description: 'Send it to the person you want to share your reading with.',
    },
    already: {
      title: `You already see ${name}'s books`,
      description: 'There is nothing to do.',
    },
    ok: {
      title: `See ${name}'s books?`,
      description: `${name} wants to share their reading with you: their books, progress and ratings. You only see them; your own books stay yours.`,
    },
  }[invite.status];

  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <BookOpen />
        </EmptyMedia>
        <EmptyTitle>{message.title}</EmptyTitle>
        <EmptyDescription>{message.description}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <div className="flex gap-2">
          {invite.status === 'ok' ? (
            <>
              <Button variant="outline" asChild>
                <Link to="/dashboard">Not now</Link>
              </Button>
              <Button onClick={() => accept({ token })}>See their books</Button>
            </>
          ) : invite.status === 'already' ? (
            <Button asChild>
              <Link to="/shelves/$userId" params={{ userId: invite.ownerId }}>
                Open their books
              </Link>
            </Button>
          ) : (
            <Button asChild>
              <Link to="/dashboard">Go to dashboard</Link>
            </Button>
          )}
        </div>
      </EmptyContent>
    </Empty>
  );
}
