import { SignIn, UserButton } from '@clerk/tanstack-react-start';
import { api } from '@convex/_generated/api';
import { useConvexMutation } from '@convex-dev/react-query';
import { ClientOnly, createFileRoute, Outlet, useLocation } from '@tanstack/react-router';
import { useConvexAuth } from 'convex/react';
import { useEffect } from 'react';
import { z } from 'zod';
import { AppBreadcrumb } from '@/components/app-breadcrumb';
import { AppSidebar } from '@/components/app-sidebar';
import { ChatDrawer } from '@/components/chat/chat-drawer';
import { ChatProvider } from '@/components/chat/chat-provider';
import { VoiceButton } from '@/components/chat/voice-button';
import { Separator } from '@/components/ui/separator';
import { SidebarInset, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar';
import { Skeleton } from '@/components/ui/skeleton';
import { TooltipProvider } from '@/components/ui/tooltip';
import { BookSheet } from './_authed/books/-components/book-sheet';

export const Route = createFileRoute('/_authed')({
  // looseObject preserves search params managed outside TanStack Router (e.g. nuqs on `/ingredients`)
  validateSearch: z.looseObject({
    book: z.string().optional().catch(undefined),
    bookOwner: z.string().optional().catch(undefined),
  }),
  beforeLoad: ({ context }) => {
    if (!context.userId) {
      throw new Error('Not authenticated');
    }
  },
  errorComponent: ({ error }) => {
    if (error instanceof Error && error.message === 'Not authenticated') {
      return (
        <div className="flex items-center justify-center p-12">
          <SignIn
            routing="hash"
            forceRedirectUrl={typeof window !== 'undefined' ? window.location.href : undefined}
            signUpForceRedirectUrl={typeof window !== 'undefined' ? window.location.href : undefined}
          />
        </div>
      );
    }

    throw error;
  },
  component: AuthedLayout,
});

function AuthedLayout() {
  const { book, bookOwner } = Route.useSearch();
  const { pathname } = useLocation();
  const isFullBleed = pathname === '/chat' || pathname.startsWith('/chat/');
  const syncUser = useConvexMutation(api.users.sync);
  // Clerk hands Convex the token a moment after the page loads
  const { isAuthenticated } = useConvexAuth();
  useEffect(() => {
    if (isAuthenticated) syncUser({});
  }, [isAuthenticated, syncUser]);

  return (
    <TooltipProvider>
      <ChatProvider>
        <SidebarProvider>
          <AppSidebar />
          <SidebarInset>
            <header className="flex h-16 shrink-0 items-center gap-2 border-b px-4">
              <SidebarTrigger className="-ml-1" />
              <Separator orientation="vertical" className="mr-2 data-[orientation=vertical]:h-4" />
              <AppBreadcrumb className="flex-1" />
              <VoiceButton />
              <ChatDrawer />
              {/* Clerk renders the button only in the browser, which breaks hydration when server-rendered */}
              <ClientOnly fallback={<Skeleton className="size-7 rounded-full" />}>
                <UserButton />
              </ClientOnly>
            </header>
            <main className={isFullBleed ? 'min-h-0 flex-1' : 'p-4 sm:p-8'}>
              <Outlet />
            </main>
            <BookSheet bookId={book} bookOwner={bookOwner} />
          </SidebarInset>
        </SidebarProvider>
      </ChatProvider>
    </TooltipProvider>
  );
}
