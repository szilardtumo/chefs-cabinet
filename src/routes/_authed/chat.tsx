import { api } from '@convex/_generated/api';
import { convexQuery } from '@convex-dev/react-query';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link, Outlet, useParams } from '@tanstack/react-router';
import { formatDistanceToNow } from 'date-fns';
import { MessageSquare, PanelLeft, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useChat } from '@/components/chat/chat-provider';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/_authed/chat')({
  ssr: false,
  context: () => ({ title: 'Chat' }),
  component: ChatLayout,
});

function ThreadList({ activeId, onSelect }: { activeId?: string; onSelect?: () => void }) {
  const { startNewChat, deleteThread, setActiveThreadId } = useChat();
  const { data: threads = [] } = useQuery(convexQuery(api.chat.listThreads, {}));

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b p-3">
        <span className="text-sm font-semibold">Conversations</span>
        <Button
          size="sm"
          variant="outline"
          className="h-7 gap-1 px-2 text-xs"
          onClick={() => {
            startNewChat();
            onSelect?.();
          }}
        >
          <Plus className="size-3.5" />
          New
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="flex min-w-0 flex-col gap-1 p-2">
          {threads.length === 0 ? (
            <p className="px-2 py-6 text-center text-xs text-muted-foreground">
              Start a conversation to see your chat history here.
            </p>
          ) : (
            threads.map((thread) => {
              const isActive = thread._id === activeId;
              return (
                <div
                  key={thread._id}
                  className={cn(
                    'group flex items-center gap-1 rounded-md transition-colors',
                    isActive ? 'bg-accent text-accent-foreground' : 'hover:bg-muted/60',
                  )}
                >
                  <Link
                    to="/chat/$threadId"
                    params={{ threadId: thread._id }}
                    className="flex min-w-0 flex-1 items-start gap-2 px-2.5 py-2"
                    onClick={() => {
                      setActiveThreadId(thread._id);
                      onSelect?.();
                    }}
                  >
                    <MessageSquare className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{thread.title ?? 'Untitled chat'}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatDistanceToNow(thread._creationTime, { addSuffix: true })}
                      </p>
                    </div>
                  </Link>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="mr-1 size-6 shrink-0 text-muted-foreground/60 transition-colors hover:text-destructive group-hover:text-muted-foreground"
                    aria-label="Delete conversation"
                    onClick={() => void deleteThread(thread._id)}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

function ChatLayout() {
  const { threadId } = useParams({ strict: false });
  const [mobileListOpen, setMobileListOpen] = useState(false);
  const { startNewChat } = useChat();

  return (
    <div className="flex h-[calc(100dvh-4rem)] min-h-0 w-full overflow-hidden">
      <aside className="hidden w-64 shrink-0 border-r bg-muted/20 md:flex md:flex-col">
        <ThreadList activeId={threadId} />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center justify-between border-b px-3 py-2 md:hidden">
          <Sheet open={mobileListOpen} onOpenChange={setMobileListOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="sm" className="gap-1.5">
                <PanelLeft className="size-4" />
                Conversations
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-72 p-0">
              <SheetHeader className="sr-only">
                <SheetTitle>Conversations</SheetTitle>
              </SheetHeader>
              <ThreadList activeId={threadId} onSelect={() => setMobileListOpen(false)} />
            </SheetContent>
          </Sheet>
          <Button variant="ghost" size="sm" className="gap-1" onClick={startNewChat}>
            <Plus className="size-4" />
            New chat
          </Button>
        </div>

        <Outlet />
      </div>
    </div>
  );
}
