import { createFileRoute } from '@tanstack/react-router';
import { useEffect } from 'react';
import { useChat } from '@/components/chat/chat-provider';
import { ChatThread } from '@/components/chat/chat-thread';

export const Route = createFileRoute('/_authed/chat/$threadId')({
  ssr: false,
  component: ChatThreadPage,
});

function ChatThreadPage() {
  const { threadId } = Route.useParams();
  const { setActiveThreadId } = useChat();

  useEffect(() => {
    setActiveThreadId(threadId);
  }, [threadId, setActiveThreadId]);

  return <ChatThread threadId={threadId} />;
}
