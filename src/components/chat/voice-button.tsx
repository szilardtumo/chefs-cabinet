import { Check, Mic, Square, X } from 'lucide-react';
import { AudioLevelBars } from '@/components/chat/audio-level-bars';
import { useChat } from '@/components/chat/chat-provider';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

/**
 * Quick-voice mic button in the header: records hands-free and sends straight to the active AI chat thread.
 */
export function VoiceButton() {
  const { aiEnabled, voiceStatus, toggleQuickVoice } = useChat();

  if (!aiEnabled) return null;

  const listening = voiceStatus.type === 'listening';

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          size="icon"
          className={cn(
            'h-7 w-7 rounded-md transition-[width,border-radius,background-color,color] duration-300 disabled:opacity-100',
            listening && 'w-13 rounded-[0.875rem]',
            (listening || voiceStatus.type === 'failed') && 'bg-red-700 text-white hover:bg-red-700/90',
          )}
          aria-label={listening ? 'Stop listening' : 'Quick voice command'}
          disabled={voiceStatus.type === 'working'}
          onClick={toggleQuickVoice}
        >
          <span key={voiceStatus.type} className="flex items-center gap-1.5 animate-in fade-in zoom-in-50 duration-300">
            {voiceStatus.type === 'listening' ? (
              <>
                <Square className="size-2.5 fill-current" />
                <AudioLevelBars analyser={voiceStatus.analyser} />
              </>
            ) : voiceStatus.type === 'working' ? (
              <Spinner />
            ) : voiceStatus.type === 'done' ? (
              <Check />
            ) : voiceStatus.type === 'failed' ? (
              <X />
            ) : (
              <Mic />
            )}
          </span>
        </Button>
      </TooltipTrigger>
      <TooltipContent>{listening ? 'Stop listening' : 'Quick voice command'}</TooltipContent>
    </Tooltip>
  );
}
