import { CopyLinkInput } from '@/components/copy-link-input';
import { Button } from '@/components/ui/button';
import { formatDate } from '@/lib/format';

/**
 * The open invite link at `path` with copy, "New link" and "Cancel link", or a button that creates one. `warning` says
 * what opening it does.
 */
export function InviteLink({
  path,
  invite,
  warning,
  isCreating,
  onCreate,
  onCancel,
}: {
  path: string;
  invite: { token: string; expiresAt: number } | null;
  warning: string;
  isCreating: boolean;
  onCreate: () => void;
  onCancel: () => void;
}) {
  if (!invite) {
    return (
      <Button variant="outline" disabled={isCreating} onClick={onCreate}>
        Create invite link
      </Button>
    );
  }
  return (
    <>
      <CopyLinkInput url={`${window.location.origin}${path}/${invite.token}`} label="Invite link" />
      <p className="text-sm text-muted-foreground">
        Works once, until {formatDate(invite.expiresAt, { month: 'short' })}. {warning}
      </p>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" disabled={isCreating} onClick={onCreate}>
          New link
        </Button>
        <Button variant="ghost" size="sm" onClick={onCancel}>
          Cancel link
        </Button>
      </div>
    </>
  );
}
