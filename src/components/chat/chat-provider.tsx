import { api } from '@convex/_generated/api';
import type { SendMessageResult } from '@convex/chat';
import type { ChatUndo } from '@convex/chat/undo';
import { convexQuery, useConvexAction, useConvexMutation } from '@convex-dev/react-query';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useLocation, useNavigate, useSearch } from '@tanstack/react-router';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import { toastChatVoiceResult, toastMicrophoneBlocked, toastNothingHeard } from '@/components/chat/chat-toasts';
import { useAudioRecorder } from '@/hooks/use-audio-recorder';
import { useCallbackRef } from '@/hooks/use-callback-ref';
import { toastError } from '@/lib/toast';

const ACTIVE_THREAD_STORAGE_KEY = 'chefs-cabinet:active-chat-thread';

export type VoiceStatus =
  | { type: 'idle' | 'working' | 'done' | 'failed' }
  | { type: 'listening'; analyser: AnalyserNode };

type ChatContextValue = {
  aiEnabled: boolean;
  aiLoading: boolean;
  activeThreadId: string | undefined;
  setActiveThreadId: (threadId: string | undefined) => void;
  drawerOpen: boolean;
  setDrawerOpen: (open: boolean) => void;
  openChat: (threadId?: string) => void;
  startNewChat: () => void;
  sendText: (text: string, threadId?: string) => Promise<SendMessageResult | undefined>;
  isSending: boolean;
  voiceStatus: VoiceStatus;
  toggleQuickVoice: () => void;
  undoChange: (change: ChatUndo) => Promise<void>;
  respondToApproval: (args: {
    threadId: string;
    approvalId: string;
    approved: boolean;
    reason?: string;
  }) => Promise<void>;
  isRespondingToApproval: boolean;
  deleteThread: (threadId: string) => Promise<void>;
  renameThread: (threadId: string, title: string) => Promise<void>;
};

const ChatContext = createContext<ChatContextValue | null>(null);

function readStoredThreadId() {
  if (typeof window === 'undefined') return undefined;
  try {
    return window.localStorage.getItem(ACTIVE_THREAD_STORAGE_KEY) || undefined;
  } catch {
    return undefined;
  }
}

export function ChatProvider({ children }: { children: ReactNode }) {
  const [activeThreadId, setActiveThreadIdState] = useState<string | undefined>(readStoredThreadId);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [voiceOutcome, setVoiceOutcome] = useState<'done' | 'failed'>();

  const navigate = useNavigate();
  const { pathname, searchStr } = useLocation();
  const { listen } = useSearch({ strict: false });

  const { data: settings, isLoading: aiLoading } = useQuery(convexQuery(api.users.getSettings, {}));
  const aiEnabled = settings?.aiEnabled === true;

  const setActiveThreadId = useCallback((threadId: string | undefined) => {
    setActiveThreadIdState(threadId);
    if (typeof window === 'undefined') return;
    try {
      if (threadId) window.localStorage.setItem(ACTIVE_THREAD_STORAGE_KEY, threadId);
      else window.localStorage.removeItem(ACTIVE_THREAD_STORAGE_KEY);
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }, []);

  const currentPath = `${pathname}${searchStr ?? ''}`;
  const isOnChatPage = pathname === '/chat' || pathname.startsWith('/chat/');

  const createPromptMutation = useConvexMutation(api.chat.createPrompt);
  const transcribeAction = useConvexAction(api.chat.transcribeAudio);
  const sendMessageAction = useConvexAction(api.chat.sendMessage);
  const undoAction = useConvexAction(api.chat.undo);
  const approvalAction = useConvexAction(api.chat.respondToToolApproval);
  const deleteThreadMutation = useConvexMutation(api.chat.deleteThread);
  const renameThreadMutation = useConvexMutation(api.chat.renameThread);

  const activateThread = useCallback(
    (threadId: string) => {
      setActiveThreadId(threadId);
      if (pathname === '/chat' || pathname === '/chat/') {
        void navigate({ to: '/chat/$threadId', params: { threadId }, replace: true });
      }
    },
    [navigate, pathname, setActiveThreadId],
  );

  const sendMutation = useMutation({
    mutationFn: async (input: { threadId?: string; text?: string; audio?: Blob }): Promise<SendMessageResult> => {
      let text = input.text?.trim() ?? '';
      if (input.audio) {
        const { transcript } = await transcribeAction({
          audio: await input.audio.arrayBuffer(),
          mimeType: input.audio.type.split(';')[0],
        });
        text = transcript.trim();
        if (!text) {
          return {
            threadId: input.threadId ?? null,
            transcript: '',
            text: '',
            outcomes: [],
            awaitingApproval: false,
            empty: true,
          };
        }
      }

      // Create the thread and persist the user's message immediately so live streaming subscribes right away
      const { threadId, promptMessageId } = await createPromptMutation({
        threadId: input.threadId,
        text,
      });
      if (threadId !== input.threadId) {
        activateThread(threadId);
      }

      return await sendMessageAction({
        threadId,
        promptMessageId,
        text,
        path: currentPath,
        timezoneOffset: new Date().getTimezoneOffset(),
      });
    },
  });

  const approvalMutation = useMutation({
    mutationFn: async (args: { threadId: string; approvalId: string; approved: boolean; reason?: string }) =>
      approvalAction({
        ...args,
        path: currentPath,
        timezoneOffset: new Date().getTimezoneOffset(),
      }),
  });

  const undoChange = useCallback(
    async (change: ChatUndo) => {
      try {
        await undoAction({ change });
      } catch (error) {
        toastError(error);
        throw error;
      }
    },
    [undoAction],
  );

  const openChat = useCallback(
    (threadId?: string) => {
      if (threadId) setActiveThreadId(threadId);
      if (isOnChatPage) {
        if (threadId) void navigate({ to: '/chat/$threadId', params: { threadId } });
      } else {
        setDrawerOpen(true);
      }
    },
    [isOnChatPage, navigate, setActiveThreadId],
  );

  const startNewChat = useCallback(() => {
    setActiveThreadId(undefined);
    if (isOnChatPage) {
      void navigate({ to: '/chat' });
    }
  }, [isOnChatPage, navigate, setActiveThreadId]);

  const sendText = useCallback(
    async (text: string, threadId?: string) => {
      const targetThreadId = threadId ?? activeThreadId;
      try {
        const result = await sendMutation.mutateAsync({ threadId: targetThreadId, text });
        if (result.threadId && result.threadId !== targetThreadId) {
          activateThread(result.threadId);
        }
        if (result.navigateTo) {
          setDrawerOpen(false);
          await navigate({ href: result.navigateTo });
        }
        return result;
      } catch (error) {
        toastError(error);
        return undefined;
      }
    },
    [activateThread, activeThreadId, navigate, sendMutation],
  );

  const runQuickVoice = useCallbackRef(async (audio: Blob) => {
    try {
      const result = await sendMutation.mutateAsync({ threadId: activeThreadId, audio });
      if (result.empty) {
        setVoiceOutcome('failed');
        toastNothingHeard();
        return;
      }
      if (result.threadId) {
        activateThread(result.threadId);
      }
      setVoiceOutcome('done');
      const chatVisible = drawerOpen || isOnChatPage;
      if (!chatVisible) {
        if (result.awaitingApproval) {
          setDrawerOpen(true);
        }
        toastChatVoiceResult(result, {
          onUndo: undoChange,
          onOpenChat: () => openChat(result.threadId ?? undefined),
        });
      }
      if (result.navigateTo) {
        setDrawerOpen(false);
        await navigate({ href: result.navigateTo });
      }
    } catch (error) {
      setVoiceOutcome('failed');
      toastError(error);
    }
  });

  const recorder = useAudioRecorder((audio) => {
    if (audio) void runQuickVoice(audio);
    else {
      setVoiceOutcome('failed');
      toastNothingHeard();
    }
  });

  const startListening = useCallback(() => {
    setVoiceOutcome(undefined);
    recorder.start().catch((error) => {
      if (error instanceof DOMException && error.name === 'NotAllowedError') toastMicrophoneBlocked();
      else toastError(error);
    });
  }, [recorder]);

  // Preserve the PWA "Voice command" shortcut (`/dashboard?listen=true`)
  const listenFromShortcut = useCallbackRef(() => {
    void navigate({ to: '/dashboard', search: {}, replace: true });
    if (aiEnabled) startListening();
  });
  useEffect(() => {
    if (listen && !aiLoading) listenFromShortcut();
  }, [listen, aiLoading, listenFromShortcut]);

  useEffect(() => {
    if (!voiceOutcome) return;
    const timeout = setTimeout(() => setVoiceOutcome(undefined), 1500);
    return () => clearTimeout(timeout);
  }, [voiceOutcome]);

  const deleteThread = useCallback(
    async (threadId: string) => {
      if (activeThreadId === threadId) {
        setActiveThreadId(undefined);
      }
      if (pathname === `/chat/${threadId}`) {
        void navigate({ to: '/chat', replace: true });
      }
      try {
        await deleteThreadMutation({ threadId });
      } catch (error) {
        toastError(error);
      }
    },
    [activeThreadId, deleteThreadMutation, navigate, pathname, setActiveThreadId],
  );

  const renameThread = useCallback(
    async (threadId: string, title: string) => {
      await renameThreadMutation({ threadId, title });
    },
    [renameThreadMutation],
  );

  const respondToApproval = useCallback(
    async (args: { threadId: string; approvalId: string; approved: boolean; reason?: string }) => {
      try {
        await approvalMutation.mutateAsync(args);
      } catch (error) {
        toastError(error);
      }
    },
    [approvalMutation],
  );

  const voiceStatus: VoiceStatus = recorder.analyser
    ? { type: 'listening', analyser: recorder.analyser }
    : { type: sendMutation.isPending ? 'working' : (voiceOutcome ?? 'idle') };

  return (
    <ChatContext
      value={{
        aiEnabled,
        aiLoading,
        activeThreadId,
        setActiveThreadId,
        drawerOpen,
        setDrawerOpen,
        openChat,
        startNewChat,
        sendText,
        isSending: sendMutation.isPending,
        voiceStatus,
        toggleQuickVoice: () => (recorder.analyser ? recorder.stop() : startListening()),
        undoChange,
        respondToApproval,
        isRespondingToApproval: approvalMutation.isPending,
        deleteThread,
        renameThread,
      }}
    >
      {children}
    </ChatContext>
  );
}

export function useChat() {
  const context = useContext(ChatContext);
  if (!context) throw new Error('useChat must be used within a ChatProvider.');
  return context;
}
