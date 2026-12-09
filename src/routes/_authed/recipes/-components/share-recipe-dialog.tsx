import { api } from '@convex/_generated/api';
import type { Id } from '@convex/_generated/dataModel';
import { useConvexMutation } from '@convex-dev/react-query';
import { useMutation } from '@tanstack/react-query';
import { CopyLinkInput } from '@/components/copy-link-input';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { toastError } from '@/lib/toast';

type ShareRecipeDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  recipeId: Id<'recipes'>;
  shareToken?: string;
};

export function ShareRecipeDialog({ open, onOpenChange, recipeId, shareToken }: ShareRecipeDialogProps) {
  const { mutate: share, isPending: isSharing } = useMutation({
    mutationFn: useConvexMutation(api.recipeLinks.share),
    onError: toastError,
  });
  const { mutate: stopSharing, isPending: isStopping } = useMutation({
    mutationFn: useConvexMutation(api.recipeLinks.stopSharing),
    onError: toastError,
  });

  const url = shareToken && `${window.location.origin}/shared/recipes/${shareToken}`;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Share recipe</DialogTitle>
          <DialogDescription>
            Anyone with the link can see this recipe and save a copy to their own recipes. Later changes show on the
            link, but not in copies.
          </DialogDescription>
        </DialogHeader>

        {url && <CopyLinkInput url={url} label="Share link" />}

        <DialogFooter>
          {url ? (
            <Button variant="outline" disabled={isStopping} onClick={() => stopSharing({ id: recipeId })}>
              Stop sharing
            </Button>
          ) : (
            <Button disabled={isSharing} onClick={() => share({ id: recipeId })}>
              Create link
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
