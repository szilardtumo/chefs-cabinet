import { api } from '@convex/_generated/api';
import { convexQuery } from '@convex-dev/react-query';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { formatDistanceToNow } from 'date-fns';
import { ChevronDown, Maximize2, MessageSquare, Plus, Trash2 } from 'lucide-react';
import { useChat } from '@/components/chat/chat-provider';
import { ChatThread } from '@/components/chat/chat-thread';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

export function ChatDrawer() {
  const { aiEnabled, activeThreadId, setActiveThreadId, drawerOpen, setDrawerOpen, startNewChat, deleteThread } =
    useChat();
  const navigate = useNavigate();

  const { data: threads = [] } = useQuery({
    ...convexQuery(api.chat.listThreads, {}),
    enabled: aiEnabled && drawerOpen,
  });

  if (!aiEnabled) return null;

  const activeThread = threads.find((t) => t._id === activeThreadId);

  function handleExpand() {
    setDrawerOpen(false);
    if (activeThreadId) {
      void navigate({ to: '/chat/$threadId', params: { threadId: activeThreadId } });
    } else {
      void navigate({ to: '/chat' });
    }
  }

  return (
    <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
      <Tooltip>
        <TooltipTrigger asChild>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon" className="size-7" aria-label="Open AI chat">
              <MessageSquare className="size-4" />
            </Button>
          </SheetTrigger>
        </TooltipTrigger>
        <TooltipContent>AI Chat</TooltipContent>
      </Tooltip>

      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-lg">
        <SheetHeader className="flex-row items-center justify-between gap-2 border-b px-4 py-3 pr-12">
          <div className="flex min-w-0 items-center gap-1.5">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" className="h-8 max-w-56 gap-1.5 px-2 font-semibold">
                  <SheetTitle className="truncate text-sm font-semibold">
                    {activeThread?.title ?? "Chef's Cabinet AI"}
                  </SheetTitle>
                  <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-64">
                <DropdownMenuLabel>Recent chats</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {threads.length === 0 ? (
                  <div className="px-2 py-3 text-center text-xs text-muted-foreground">No chats yet</div>
                ) : (
                  threads.slice(0, 15).map((thread) => (
                    <div key={thread._id} className="flex items-center gap-1 pr-1">
                      <DropdownMenuItem
                        className="min-w-0 flex-1 flex-col items-start gap-0"
                        onSelect={() => setActiveThreadId(thread._id)}
                      >
                        <p className="w-full truncate text-sm font-medium">{thread.title ?? 'Untitled chat'}</p>
                        <p className="text-xs text-muted-foreground">
                          {formatDistanceToNow(thread._creationTime, { addSuffix: true })}
                        </p>
                      </DropdownMenuItem>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-7 shrink-0 text-muted-foreground hover:text-destructive"
                        aria-label="Delete chat"
                        onClick={() => void deleteThread(thread._id)}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  ))
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon" className="size-7" aria-label="New chat" onClick={startNewChat}>
                  <Plus className="size-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>New chat</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-7"
                  aria-label="Open full-page chat"
                  onClick={handleExpand}
                >
                  <Maximize2 className="size-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Full screen</TooltipContent>
            </Tooltip>
          </div>
        </SheetHeader>

        <ChatThread threadId={activeThreadId} compact onNavigate={() => setDrawerOpen(false)} />
      </SheetContent>
    </Sheet>
  );
}
