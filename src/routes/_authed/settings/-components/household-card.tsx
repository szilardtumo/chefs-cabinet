import { api } from '@convex/_generated/api';
import { useConvexMutation } from '@convex-dev/react-query';
import { useMutation } from '@tanstack/react-query';
import type { FunctionReturnType } from 'convex/server';
import { EllipsisVertical, Pencil } from 'lucide-react';
import { useState } from 'react';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { NameDialog } from '@/components/name-dialog';
import { JoinQuestions } from '@/components/scope';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Item, ItemActions, ItemContent, ItemGroup, ItemMedia, ItemTitle } from '@/components/ui/item';
import { UserAvatar } from '@/components/user-avatar';
import { toastError } from '@/lib/toast';
import { InviteLink } from './invite-link';

type Household = NonNullable<FunctionReturnType<typeof api.households.get>>;
type Member = Household['members'][number];

export function HouseholdCard({ household }: { household: Household }) {
  const [renameOpen, setRenameOpen] = useState(false);
  const [confirm, setConfirm] = useState<{ action: 'leave' | 'remove' | 'transfer'; member?: Member }>();
  // Kept while the dialog closes, so its text doesn't change mid-animation
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [answers, setAnswers] = useState({ shareRecipes: true, shareShopping: true });
  const isAlone = household.members.length === 1;
  const ask = (action: 'leave' | 'remove' | 'transfer', member?: Member) => {
    setConfirm({ action, member });
    setConfirmOpen(true);
  };

  const { mutateAsync: rename } = useMutation({ mutationFn: useConvexMutation(api.households.rename) });
  const { mutate: createInvite, isPending: isCreating } = useMutation({
    mutationFn: useConvexMutation(api.households.createInvite),
    onError: toastError,
  });
  const { mutate: cancelInvite } = useMutation({
    mutationFn: useConvexMutation(api.households.cancelInvite),
    onError: toastError,
  });
  const { mutate: transferOwnership } = useMutation({
    mutationFn: useConvexMutation(api.households.transferOwnership),
    onError: toastError,
  });
  const { mutate: removeMember } = useMutation({
    mutationFn: useConvexMutation(api.households.removeMember),
    onError: toastError,
  });
  const { mutate: leave } = useMutation({ mutationFn: useConvexMutation(api.households.leave), onError: toastError });

  return (
    <Card>
      <CardHeader>
        <CardTitle>{household.name}</CardTitle>
        <CardDescription>
          Everyone in the household shares the ingredients and their categories, and sees the recipes, shopping items,
          to-dos and to-do lists marked as household.
        </CardDescription>
        {household.isOwner && (
          <CardAction>
            <Button variant="ghost" size="icon" aria-label="Rename household" onClick={() => setRenameOpen(true)}>
              <Pencil />
            </Button>
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="space-y-6">
        <ItemGroup className="gap-2">
          {household.members.map((member) => (
            <Item key={member.userId} variant="outline" size="sm">
              <ItemMedia>
                <UserAvatar user={member} />
              </ItemMedia>
              <ItemContent>
                <ItemTitle>
                  {member.name}
                  {member.isMe && <span className="text-muted-foreground font-normal">(you)</span>}
                  {member.isOwner && <Badge variant="secondary">Owner</Badge>}
                </ItemTitle>
              </ItemContent>
              {household.isOwner && !member.isMe && (
                <ItemActions>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" aria-label={`Actions for ${member.name}`}>
                        <EllipsisVertical />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => ask('transfer', member)}>Make owner</DropdownMenuItem>
                      <DropdownMenuItem variant="destructive" onSelect={() => ask('remove', member)}>
                        Remove from household
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </ItemActions>
              )}
            </Item>
          ))}
        </ItemGroup>

        {household.isOwner && (
          <div className="space-y-2">
            <p className="text-sm font-medium">Invite someone</p>
            {isAlone && !household.invite && (
              <>
                <p className="text-sm text-muted-foreground">What the new member can see from the start:</p>
                <JoinQuestions value={answers} onChange={setAnswers} />
              </>
            )}
            <InviteLink
              path="/invite"
              invite={household.invite}
              warning="Whoever opens it joins your household, so send it only to someone you cook with."
              isCreating={isCreating}
              onCreate={() => createInvite(answers)}
              onCancel={() => cancelInvite({})}
            />
          </div>
        )}

        {!household.isOwner && (
          <Button variant="outline" onClick={() => ask('leave')}>
            Leave household
          </Button>
        )}
      </CardContent>

      <NameDialog
        open={renameOpen}
        onOpenChange={setRenameOpen}
        title="Rename household"
        name={household.name}
        onSubmit={(name) => rename({ name })}
      />
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        {...{
          leave: {
            title: 'Leave household?',
            description:
              'You get a household of your own, with a copy of the ingredients and the household recipes. Your private recipes and shopping items come with you.',
            confirmLabel: 'Leave',
            onConfirm: () => leave({}),
          },
          remove: {
            title: `Remove ${confirm?.member?.name}?`,
            description:
              'They get a household of their own, with a copy of the ingredients and the household recipes. Their private recipes and shopping items go with them.',
            confirmLabel: 'Remove',
            onConfirm: () => confirm?.member && removeMember({ userId: confirm.member.userId }),
          },
          transfer: {
            title: `Make ${confirm?.member?.name} the owner?`,
            description: 'The owner invites and removes members. You stay in the household as a member.',
            confirmLabel: 'Make owner',
            onConfirm: () => confirm?.member && transferOwnership({ userId: confirm.member.userId }),
          },
        }[confirm?.action ?? 'leave']}
      />
    </Card>
  );
}
