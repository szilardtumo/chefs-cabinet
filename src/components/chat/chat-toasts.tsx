import type { SendMessageResult } from '@convex/chat';
import type { ChatUndo } from '@convex/chat/undo';
import { toast } from 'sonner';
import { toastWithUndo } from '@/lib/toast';

/**
 * Surfaces the result of a quick voice command as toasts when the chat drawer/page is closed.
 * Reversible tool changes get an Undo button; replies and approval requests offer an "Open chat" jump.
 */
export function toastChatVoiceResult(
  result: SendMessageResult,
  {
    onUndo,
    onOpenChat,
  }: {
    onUndo: (change: ChatUndo) => Promise<void>;
    onOpenChat: () => void;
  },
) {
  if (result.awaitingApproval) {
    toast('Confirmation needed', {
      description: result.transcript || 'Open chat to approve or cancel this action.',
      action: { label: 'Open chat', onClick: onOpenChat },
      duration: 12_000,
    });
    return;
  }

  if (result.outcomes.length > 0) {
    result.outcomes.forEach((outcome, index) => {
      const description = index === 0 ? result.transcript : undefined;
      if (outcome.undo) {
        const change = outcome.undo;
        toastWithUndo(outcome.summary, () => onUndo(change), description);
      } else {
        toast(outcome.summary, {
          description,
          action: index === 0 ? { label: 'Open chat', onClick: onOpenChat } : undefined,
        });
      }
    });
    return;
  }

  if (result.text) {
    const preview = result.text.length > 140 ? `${result.text.slice(0, 137)}…` : result.text;
    toast(preview, {
      description: result.transcript,
      action: { label: 'Open chat', onClick: onOpenChat },
      duration: 8_000,
    });
  }
}

export function toastNothingHeard() {
  toast.error("Didn't catch that", { description: 'Try again, a bit closer to the microphone.' });
}

export function toastMicrophoneBlocked() {
  toast.error('Microphone blocked', {
    description: 'Allow microphone access for this site, or type your message in the chat.',
  });
}
