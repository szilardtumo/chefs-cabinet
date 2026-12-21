import { api } from '@convex/_generated/api';
import { convexQuery } from '@convex-dev/react-query';
import { useQuery } from '@tanstack/react-query';
import { Link, useLocation, useRouter } from '@tanstack/react-router';
import { useConvexAuth } from 'convex/react';
import { BookOpen, Carrot, Home, Library, ListTodo, Pin, Settings, ShoppingCart, Sparkles } from 'lucide-react';
import { useEffect } from 'react';
import { useChat } from '@/components/chat/chat-provider';
import { Logo } from '@/components/logo';
import { ModeToggle } from '@/components/mode-toggle';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@/components/ui/sidebar';

const navItems = [
  {
    label: 'Dashboard',
    icon: Home,
    to: '/dashboard',
  },

  {
    label: 'Ingredients',
    icon: Carrot,
    to: '/ingredients',
  },
  {
    label: 'Recipes',
    icon: BookOpen,
    to: '/recipes',
  },
  {
    label: 'Books',
    icon: Library,
    to: '/books',
  },
  {
    label: 'Shopping List',
    icon: ShoppingCart,
    to: '/shopping',
  },
] as const;

export function AppSidebar() {
  const { isMobile, openMobile, setOpenMobile } = useSidebar();
  const { aiEnabled } = useChat();
  const router = useRouter();
  const location = useLocation();
  const open = location.state.sidebar === true;
  const { isAuthenticated } = useConvexAuth();
  const { data: pinnedLists = [] } = useQuery(convexQuery(api.todoLists.getPinned, isAuthenticated ? {} : 'skip'));

  const onTodos = location.pathname === '/todos' || location.pathname === '/todos/';
  const activeListId = onTodos ? (location.search as { list?: string }).list : undefined;
  const isPinnedListActive = activeListId !== undefined && pinnedLists.some((list) => list._id === activeListId);
  const visibleNavItems = aiEnabled
    ? [...navItems, { label: 'AI Chat', icon: Sparkles, to: '/chat' as const }]
    : navItems;

  // The mobile drawer is open while its history entry is current, so Android's back gesture closes it, and the page
  // screenshot Chrome shows when swiping back is taken before the drawer opened. On mobile, Sidebar passes open and
  // onOpenChange to its Sheet, so the trigger's openMobile only requests a new entry.
  useEffect(() => {
    if (!openMobile) return;
    setOpenMobile(false);
    router.navigate({ href: router.state.location.href, state: { sidebar: true }, resetScroll: false });
  }, [openMobile, setOpenMobile, router]);

  return (
    <Sidebar
      collapsible="icon"
      {...(isMobile && { open, onOpenChange: (open: boolean) => !open && router.history.back() })}
    >
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              asChild
              size="lg"
              className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
            >
              <Link to="/dashboard" replace={open}>
                <div className="bg-sidebar-primary text-sidebar-primary-foreground flex aspect-square size-8 items-center justify-center rounded-lg">
                  <Logo className="size-5" />
                </div>
                <span className="font-bold">Chef's Cabinet</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {visibleNavItems.map((navItem) => (
                <SidebarMenuItem key={navItem.label}>
                  <SidebarMenuButton asChild tooltip={navItem.label} className="data-[active=true]:[&>svg]:text-brand">
                    <Link to={navItem.to} activeProps={{ 'data-active': 'true' }} replace={open}>
                      <navItem.icon /> {navItem.label}
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
              <SidebarMenuItem>
                <SidebarMenuButton
                  asChild
                  isActive={onTodos && !isPinnedListActive}
                  tooltip="To-dos"
                  className="data-[active=true]:[&>svg]:text-brand"
                >
                  <Link to="/todos" search={{}} replace={open}>
                    <ListTodo /> To-dos
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
              {pinnedLists.map((list) => (
                <SidebarMenuItem key={list._id}>
                  <SidebarMenuButton
                    asChild
                    isActive={activeListId === list._id}
                    tooltip={list.name}
                    className="pr-7 data-[active=true]:[&>svg]:text-brand"
                  >
                    <Link to="/todos" search={{ list: list._id }} replace={open}>
                      {list.emoji ? (
                        <span
                          className="flex size-4 shrink-0 items-center justify-center text-sm leading-none"
                          aria-hidden
                        >
                          {list.emoji}
                        </span>
                      ) : (
                        <ListTodo />
                      )}
                      <span>{list.name}</span>
                    </Link>
                  </SidebarMenuButton>
                  <SidebarMenuBadge className="text-muted-foreground/60 peer-hover/menu-button:text-muted-foreground peer-data-[active=true]/menu-button:text-muted-foreground">
                    <Pin className="size-3" aria-hidden />
                  </SidebarMenuBadge>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild tooltip="Settings" className="data-[active=true]:[&>svg]:text-brand">
              <Link to="/settings" activeProps={{ 'data-active': 'true' }} replace={open}>
                <Settings /> Settings
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <ModeToggle />
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}

declare module '@tanstack/react-router' {
  interface HistoryState {
    sidebar?: boolean;
  }
}
