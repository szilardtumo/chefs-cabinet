import { api } from '@convex/_generated/api';
import { type UIMessage, useSmoothText, useUIMessages } from '@convex-dev/agent/react';
import { useConvexAction } from '@convex-dev/react-query';
import { useMutation } from '@tanstack/react-query';
import { useLocation } from '@tanstack/react-router';
import { isToolUIPart } from 'ai';
import { Check, Copy, Mic, Sparkles, Square } from 'lucide-react';
import { useState } from 'react';
import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  ConversationScrollButton,
} from '@/components/ai-elements/conversation';
import {
  Message,
  MessageAction,
  MessageActions,
  MessageContent,
  MessageResponse,
} from '@/components/ai-elements/message';
import {
  PromptInput,
  PromptInputBody,
  PromptInputButton,
  PromptInputFooter,
  PromptInputProvider,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputTools,
  usePromptInputController,
} from '@/components/ai-elements/prompt-input';
import { Shimmer } from '@/components/ai-elements/shimmer';
import { Suggestion, Suggestions } from '@/components/ai-elements/suggestion';
import { AudioLevelBars } from '@/components/chat/audio-level-bars';
import { useChat } from '@/components/chat/chat-provider';
import { toastMicrophoneBlocked, toastNothingHeard } from '@/components/chat/chat-toasts';
import { ChatToolPart } from '@/components/chat/tool-part';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { useAudioRecorder } from '@/hooks/use-audio-recorder';
import { toastError } from '@/lib/toast';
import { cn } from '@/lib/utils';

function getContextSuggestions(pathname: string): string[] {
  if (pathname.startsWith('/recipes/') && pathname !== '/recipes/new' && pathname !== '/recipes/import') {
    return [
      "Add this recipe's ingredients to my shopping list",
      'Scale this recipe to 6 servings',
      'What ingredients from this recipe are missing from my shopping list?',
      'Suggest a side dish for this recipe',
    ];
  }
  if (pathname.startsWith('/books')) {
    return [
      'How many pages did I read this month?',
      'What am I currently reading?',
      'Log 20 pages on my current book',
      'What are my friends reading?',
    ];
  }
  if (pathname.startsWith('/shopping')) {
    return [
      "What's on my shopping list?",
      'Add milk, eggs, and sourdough bread',
      'Clear checked items from my shopping list',
      'What recipes can I make with what is on my list?',
    ];
  }
  if (pathname.startsWith('/todos')) {
    return ['What to-dos do I have open?', 'Add a high-priority to-do for tomorrow', 'Which to-dos are due this week?'];
  }
  return [
    "What's on my shopping list?",
    'What quick recipes do I have?',
    'How many pages did I read this month?',
    'What to-dos do I have open?',
  ];
}

function StreamingMarkdown({ text, streaming }: { text: string; streaming: boolean }) {
  const [visibleText] = useSmoothText(text, { startStreaming: streaming });
  return <MessageResponse isAnimating={streaming}>{visibleText}</MessageResponse>;
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <MessageAction tooltip={copied ? 'Copied' : 'Copy'} onClick={() => void handleCopy()}>
      {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
    </MessageAction>
  );
}

function ChatMessageItem({
  message,
  threadId,
  onNavigate,
}: {
  message: UIMessage;
  threadId: string;
  onNavigate?: () => void;
}) {
  const isStreaming = message.status === 'streaming';
  const plainText = message.parts
    .filter((part): part is Extract<typeof part, { type: 'text' }> => part.type === 'text')
    .map((part) => part.text)
    .join('\n')
    .trim();

  const visibleParts = message.parts.filter(
    (part) => (part.type === 'text' && part.text.trim().length > 0) || isToolUIPart(part),
  );

  let textPartCount = 0;
  const keyedParts = visibleParts.map((part) => {
    if (isToolUIPart(part)) {
      return { key: `${message.key}-${part.toolCallId}`, part };
    }
    textPartCount += 1;
    return { key: `${message.key}-text-${textPartCount}`, part };
  });

  if (message.role === 'system') return null;

  return (
    <Message from={message.role}>
      <MessageContent className={cn(message.role === 'assistant' && 'w-full')}>
        {keyedParts.length === 0 && isStreaming ? (
          <Shimmer className="text-sm">Thinking…</Shimmer>
        ) : (
          keyedParts.map(({ key, part }) => {
            if (part.type === 'text') {
              return message.role === 'assistant' ? (
                <StreamingMarkdown key={key} text={part.text} streaming={isStreaming} />
              ) : (
                <p key={key} className="whitespace-pre-wrap">
                  {part.text}
                </p>
              );
            }
            if (isToolUIPart(part)) {
              return <ChatToolPart key={key} part={part} threadId={threadId} onNavigate={onNavigate} />;
            }
            return null;
          })
        )}
      </MessageContent>

      {message.role === 'assistant' && !isStreaming && plainText && (
        <MessageActions className="opacity-0 transition-opacity group-hover:opacity-100">
          <CopyButton text={plainText} />
        </MessageActions>
      )}
    </Message>
  );
}

function ComposerMicButton({ disabled }: { disabled: boolean }) {
  const { textInput } = usePromptInputController();
  const transcribeAction = useConvexAction(api.chat.transcribeAudio);

  const transcribeMutation = useMutation({
    mutationFn: async (audio: Blob) =>
      transcribeAction({
        audio: await audio.arrayBuffer(),
        mimeType: audio.type.split(';')[0],
      }),
    onSuccess: ({ transcript }) => {
      if (!transcript.trim()) {
        toastNothingHeard();
        return;
      }
      const next = textInput.value.trim() ? `${textInput.value.trim()} ${transcript}` : transcript;
      textInput.setInput(next);
    },
    onError: (error) => toastError(error),
  });

  const recorder = useAudioRecorder((audio) => {
    if (audio) transcribeMutation.mutate(audio);
    else toastNothingHeard();
  });

  const listening = Boolean(recorder.analyser);
  const transcribing = transcribeMutation.isPending;

  function toggle() {
    if (listening) {
      recorder.stop();
      return;
    }
    recorder.start().catch((error) => {
      if (error instanceof DOMException && error.name === 'NotAllowedError') toastMicrophoneBlocked();
      else toastError(error);
    });
  }

  return (
    <PromptInputButton
      tooltip={listening ? 'Stop recording' : 'Dictate message'}
      disabled={disabled || transcribing}
      variant={listening ? 'destructive' : 'ghost'}
      className={cn(listening && 'gap-1.5 px-2.5')}
      onClick={toggle}
    >
      {transcribing ? (
        <Spinner className="size-4" />
      ) : recorder.analyser ? (
        <>
          <Square className="size-2.5 fill-current" />
          <AudioLevelBars analyser={recorder.analyser} />
        </>
      ) : (
        <Mic className="size-4" />
      )}
    </PromptInputButton>
  );
}

function ChatComposer({
  threadId,
  disabled,
  status,
  placeholder,
}: {
  threadId?: string;
  disabled: boolean;
  status: 'ready' | 'submitted' | 'streaming';
  placeholder: string;
}) {
  const { sendText } = useChat();
  const { textInput } = usePromptInputController();

  return (
    <PromptInput
      onSubmit={async ({ text }) => {
        const trimmed = text.trim();
        if (!trimmed || disabled) return;
        textInput.clear();
        await sendText(trimmed, threadId);
      }}
    >
      <PromptInputBody>
        <PromptInputTextarea placeholder={placeholder} disabled={disabled} />
      </PromptInputBody>
      <PromptInputFooter>
        <PromptInputTools>
          <ComposerMicButton disabled={disabled} />
        </PromptInputTools>
        <PromptInputSubmit status={status} disabled={disabled || !textInput.value.trim()} />
      </PromptInputFooter>
    </PromptInput>
  );
}

export function ChatThread({
  threadId,
  compact = false,
  onNavigate,
}: {
  threadId?: string;
  compact?: boolean;
  onNavigate?: () => void;
}) {
  const { aiEnabled, aiLoading, sendText, isSending } = useChat();
  const { pathname } = useLocation();
  const {
    results: messages,
    status: paginationStatus,
    loadMore,
  } = useUIMessages(api.chat.listMessages, threadId ? { threadId } : 'skip', { initialNumItems: 40, stream: true });

  const hasStreamingMessage = messages.some((m) => m.status === 'streaming');
  const promptStatus = hasStreamingMessage ? 'streaming' : isSending ? 'submitted' : 'ready';
  const suggestions = getContextSuggestions(pathname);

  if (!aiLoading && !aiEnabled) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
        <div className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <Sparkles className="size-5" />
        </div>
        <div className="space-y-1">
          <h3 className="text-sm font-medium">AI assistant is not enabled</h3>
          <p className="max-w-sm text-sm text-muted-foreground">
            Ask your administrator to enable AI features on your account to chat with Chef&apos;s Cabinet.
          </p>
        </div>
      </div>
    );
  }

  const isEmpty = !threadId || (paginationStatus !== 'LoadingFirstPage' && messages.length === 0 && !isSending);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Conversation className="min-h-0 flex-1">
        <ConversationContent className={cn('mx-auto w-full', compact ? 'gap-5 p-4' : 'max-w-3xl gap-6 p-4 sm:p-6')}>
          {paginationStatus === 'CanLoadMore' && (
            <div className="flex justify-center">
              <Button variant="ghost" size="sm" onClick={() => loadMore(30)}>
                Load earlier messages
              </Button>
            </div>
          )}

          {isEmpty ? (
            <ConversationEmptyState
              icon={
                <div className="flex size-10 items-center justify-center rounded-full bg-brand/10 text-brand-strong">
                  <Sparkles className="size-5" />
                </div>
              }
              title="Ask Chef's Cabinet"
              description="Ask about your recipes, shopping list, to-dos, or reading—or tell me to update them."
              className="py-10"
            />
          ) : (
            <>
              {messages.map((message) => (
                <ChatMessageItem
                  key={message.key}
                  message={message}
                  threadId={threadId ?? ''}
                  onNavigate={onNavigate}
                />
              ))}
              {isSending && !hasStreamingMessage && (
                <Message from="assistant">
                  <MessageContent>
                    <Shimmer className="text-sm">Thinking…</Shimmer>
                  </MessageContent>
                </Message>
              )}
            </>
          )}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>

      <div
        className={cn(
          'mx-auto w-full shrink-0 border-t bg-background',
          compact ? 'p-3' : 'max-w-3xl border-t-0 px-4 pb-4 sm:px-6',
        )}
      >
        {isEmpty && (
          <Suggestions className="mb-3">
            {suggestions.map((suggestion) => (
              <Suggestion
                key={suggestion}
                suggestion={suggestion}
                disabled={isSending}
                onClick={(text) => void sendText(text, threadId)}
              />
            ))}
          </Suggestions>
        )}

        <PromptInputProvider>
          <ChatComposer
            threadId={threadId}
            disabled={isSending || hasStreamingMessage}
            status={promptStatus}
            placeholder="Ask anything or dictate a command…"
          />
        </PromptInputProvider>
      </div>
    </div>
  );
}
