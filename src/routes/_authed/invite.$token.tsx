import { api } from '@convex/_generated/api';
import { convexQuery, useConvexMutation } from '@convex-dev/react-query';
import { useMutation, useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { Users } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { JoinQuestions } from '@/components/scope';
import { Button } from '@/components/ui/button';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Spinner } from '@/components/ui/spinner';
import { toastError } from '@/lib/toast';

export const Route = createFileRoute('/_authed/invite/$token')({
  component: InviteComponent,
  context: () => ({ title: 'Invite' }),
});

function InviteComponent() {
  const { token } = Route.useParams();
  const navigate = useNavigate();
  const { data: invite } = useSuspenseQuery(convexQuery(api.households.getInvite, { token }));
  const [answers, setAnswers] = useState({ shareRecipes: true, shareShopping: true });
  const {
    mutate: accept,
    isPending,
    isSuccess,
  } = useMutation({ mutationFn: useConvexMutation(api.households.acceptInvite), onError: toastError });

  // Accepting uses up the invite, which would flash the "used" message before the page changes
  if (isPending || isSuccess) return <Spinner className="mx-auto my-12" />;

  const name = invite.status === 'invalid' ? '' : invite.householdName;

  const message = {
    invalid: {
      title: 'This invite link is used or expired',
      description: 'Ask for a new link.',
    },
    member: {
      title: `You're already in ${name}`,
      description: 'There is nothing to do.',
    },
    busy: {
      title: `Join ${name}?`,
      description: 'You share a household with others now. Leave it in the settings first, then open this link again.',
    },
    ok: {
      title: `Join ${name}?`,
      description:
        invite.status === 'ok' &&
        `${invite.ownerName} invited you to cook together. You'll share one list of ingredients and categories: ${
          invite.newIngredients === 1 ? '1 ingredient' : `${invite.newIngredients} ingredients`
        } of yours will be added to theirs, and those with the same name will be merged. Choose what else to share; your to-dos stay private.`,
    },
  }[invite.status];

  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Users />
        </EmptyMedia>
        <EmptyTitle>{message.title}</EmptyTitle>
        <EmptyDescription>{message.description}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        {invite.status === 'ok' && <JoinQuestions value={answers} onChange={setAnswers} recipeCount={invite.recipes} />}
        <div className="flex gap-2">
          {invite.status === 'ok' ? (
            <>
              <Button variant="outline" asChild>
                <Link to="/dashboard">Not now</Link>
              </Button>
              <Button
                onClick={() =>
                  accept(
                    { token, ...answers },
                    {
                      onSuccess: () => {
                        toast.success(`You joined ${name}`);
                        navigate({ to: '/settings' });
                      },
                    },
                  )
                }
              >
                Join household
              </Button>
            </>
          ) : (
            <Button asChild>
              <Link to={invite.status === 'busy' ? '/settings' : '/dashboard'}>
                {invite.status === 'busy' ? 'Open settings' : 'Go to dashboard'}
              </Link>
            </Button>
          )}
        </div>
      </EmptyContent>
    </Empty>
  );
}
