import { ConvexError } from 'convex/values';
import { noop } from 'es-toolkit';
import { toast } from 'sonner';

/** The message to show users for an error. */
export function errorMessage(error: unknown) {
  // A `ConvexError`'s message also has the function name and request id; its data is the message meant for users
  if (error instanceof ConvexError && typeof error.data === 'string') return error.data;
  return error instanceof Error ? error.message : 'An unknown error occurred';
}

export function toastError(error: unknown) {
  toast.error('Error', { description: errorMessage(error) });
}

/** Success toast with an Undo action that runs `undo`. */
export function toastWithUndo(message: string, undo: () => Promise<unknown>, description?: string) {
  toast.success(message, {
    description,
    // Twice sonner's default, so there's time to notice a mistake and undo it
    duration: 8000,
    // The mutation cache shows a failure
    action: { label: 'Undo', onClick: () => undo().catch(noop) },
  });
}
