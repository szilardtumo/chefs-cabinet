import { createFileRoute } from '@tanstack/react-router';
import { useEffect } from 'react';
import { useChat } from '@/components/chat/chat-provider';
import { ChatThread } from '@/components/chat/chat-thread';

export const Route = createFileRoute('/_authed/chat/')({
  ssr: false,
  component: NewChatPage,
});

function NewChatPage() {
  const { setActiveThreadId } = useChat();

  useEffect(() => {
    setActiveThreadId(undefined);
  }, [setActiveThreadId]);

  return <ChatThread />;
}
