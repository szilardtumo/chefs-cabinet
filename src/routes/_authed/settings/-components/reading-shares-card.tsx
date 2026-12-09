import { api } from '@convex/_generated/api';
import type { Id } from '@convex/_generated/dataModel';
import { convexQuery, useConvexMutation } from '@convex-dev/react-query';
import { useMutation, useSuspenseQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Star } from 'lucide-react';
import { useState } from 'react';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Item, ItemActions, ItemContent, ItemGroup, ItemMedia, ItemTitle } from '@/components/ui/item';
import { UserAvatar } from '@/components/user-avatar';
import { toastError } from '@/lib/toast';
import { cn } from '@/lib/utils';
import { InviteLink } from './invite-link';

type Person = { shareId: Id<'readingShares'>; userId: string; name: string; imageUrl?: string; followed?: boolean };

function People({
  title,
  people,
  actionLabel,
  confirm,
  onRemove,
  onFollow,
}: {
  title: string;
  people: Person[];
  actionLabel: string;
  /** What the dialog before removing says */
  confirm: (person: Person) => { title: string; description: string; confirmLabel: string };
  onRemove: (id: Id<'readingShares'>) => void;
  /** For the people whose books the user sees, with a link to them */
  onFollow?: (id: Id<'readingShares'>, followed: boolean) => void;
}) {
  const [removing, setRemoving] = useState<Person>();
  if (people.length === 0) return null;
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">{title}</p>
      <ItemGroup className="gap-2">
        {people.map((person) => (
          <Item key={person.shareId} variant="outline" size="sm">
            <ItemMedia>
              <UserAvatar user={person} />
            </ItemMedia>
            <ItemContent>
              <ItemTitle>{person.name}</ItemTitle>
            </ItemContent>
            <ItemActions>
              {onFollow && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={person.followed ? `Unfollow ${person.name}` : `Follow ${person.name}`}
                  title={person.followed ? 'Following: on your dashboard and in your comparisons' : 'Follow'}
                  onClick={() => onFollow(person.shareId, !person.followed)}
                >
                  <Star className={cn(person.followed && 'fill-current text-brand')} />
                </Button>
              )}
              {onFollow && (
                <Button variant="ghost" size="sm" asChild>
                  <Link to="/shelves/$userId" params={{ userId: person.userId }}>
                    Open
                  </Link>
                </Button>
              )}
              <Button variant="ghost" size="sm" onClick={() => setRemoving(person)}>
                {actionLabel}
              </Button>
            </ItemActions>
          </Item>
        ))}
      </ItemGroup>
      {removing && (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setRemoving(undefined)}
          {...confirm(removing)}
          onConfirm={() => onRemove(removing.shareId)}
        />
      )}
    </div>
  );
}

export function ReadingSharesCard() {
  const { data } = useSuspenseQuery(convexQuery(api.readingShares.get, {}));
  const { mutate: createInvite, isPending: isCreating } = useMutation({
    mutationFn: useConvexMutation(api.readingShares.createInvite),
    onError: toastError,
  });
  const { mutate: cancelInvite } = useMutation({
    mutationFn: useConvexMutation(api.readingShares.cancelInvite),
    onError: toastError,
  });
  const { mutate: setFollowed } = useMutation({
    mutationFn: useConvexMutation(api.readingShares.setFollowed),
    onError: toastError,
  });
  const { mutate: remove } = useMutation({
    mutationFn: useConvexMutation(api.readingShares.remove),
    onError: toastError,
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Reading</CardTitle>
        <CardDescription>
          The people you share your reading with see your books, progress and ratings, but not your notes or the books
          you mark private. Your household doesn't see them unless you share with them too.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <People
          title="People who see your books"
          people={data.viewers}
          actionLabel="Stop sharing"
          confirm={({ name }) => ({
            title: `Stop sharing your reading with ${name}?`,
            description: `${name} won't see your books anymore. To share again, you'll need to send a new invite link.`,
            confirmLabel: 'Stop sharing',
          })}
          onRemove={(id) => remove({ id })}
        />
        <People
          title="Books you can see"
          people={data.shelves}
          actionLabel="Remove"
          confirm={({ name }) => ({
            title: `Stop seeing ${name}'s books?`,
            description: `You'll lose access to ${name}'s books and reading, and only a new invite link from ${name} brings it back. To just take them off your dashboard, unfollow them with the star instead.`,
            confirmLabel: 'Remove access',
          })}
          onRemove={(id) => remove({ id })}
          onFollow={(id, followed) => setFollowed({ id, followed })}
        />
        <div className="space-y-2">
          <p className="text-sm font-medium">Share your reading</p>
          <InviteLink
            path="/reading-invite"
            invite={data.invite}
            warning="Whoever opens it sees your books until you stop sharing."
            isCreating={isCreating}
            onCreate={() => createInvite({})}
            onCancel={() => cancelInvite({})}
          />
        </div>
      </CardContent>
    </Card>
  );
}
