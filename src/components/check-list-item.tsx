import { Info, MoreHorizontal } from 'lucide-react';
import { motion } from 'motion/react';
import { type ReactNode, useId } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Item, ItemContent, ItemDescription, ItemMedia, ItemTitle } from '@/components/ui/item';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

type CheckListItemProps = {
  id: string;
  checked: boolean;
  onCheckedChange: () => void;
  title: ReactNode;
  emoji?: string;
  notes?: string;
  /** Opens details when the row (outside checkbox/actions) is clicked; without it, clicking the row toggles the checkbox */
  onSelect?: () => void;
  /** Highlights the row while its details are open */
  selected?: boolean;
  /** Shown faded, e.g. a skipped shopping item */
  dimmed?: boolean;
  /** Below the title */
  description?: ReactNode;
  /** Below the description, aligned with the title */
  footer?: ReactNode;
  /** Right of the title, before the menu */
  trailing?: ReactNode;
  /** The menu's items */
  menu: ReactNode;
};

/** A row of a checklist, shared by the shopping list and the to-do list. Must be a direct child of `AnimatePresence`. */
export function CheckListItem({
  id,
  checked,
  onCheckedChange,
  title,
  emoji,
  notes,
  onSelect,
  selected,
  dimmed,
  description,
  footer,
  trailing,
  menu,
}: CheckListItemProps) {
  const titleId = useId();
  const titleClassName = cn(checked && 'line-through text-muted-foreground', 'line-clamp-2');

  const handleRowClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!onSelect) return;
    // Ignore clicks from portaled popovers/menus, interactive controls, and regions opted out of row selection
    if (!(e.target instanceof Node) || !e.currentTarget.contains(e.target)) return;
    if (e.target instanceof Element && e.target.closest('button, a, input, [role="checkbox"], [data-no-row-select]')) {
      return;
    }
    onSelect();
  };

  const content = (
    <>
      <ItemMedia className={cn(footer && 'translate-y-0.5 self-start')}>
        <Checkbox
          id={id}
          checked={checked}
          onCheckedChange={onCheckedChange}
          aria-labelledby={onSelect ? titleId : undefined}
        />
      </ItemMedia>
      <ItemContent className="min-w-0 overflow-x-auto no-scrollbar">
        <ItemTitle className="w-full gap-1.5">
          {emoji && <span>{emoji}</span>}
          {onSelect ? (
            <button
              id={titleId}
              type="button"
              onClick={onSelect}
              className={cn(titleClassName, 'text-left outline-none focus-visible:underline')}
            >
              {title}
            </button>
          ) : (
            <span className={titleClassName}>{title}</span>
          )}
          {notes && (
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-4 text-muted-foreground cursor-default hover:text-foreground"
                >
                  <Info />
                </Button>
              </PopoverTrigger>
              <PopoverContent side="top" className="w-fit py-3 text-sm text-muted-foreground">
                {notes}
              </PopoverContent>
            </Popover>
          )}
          <div className="ml-auto flex items-center gap-2">
            {trailing}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="shrink-0 size-5 text-muted-foreground hover:text-foreground">
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">{menu}</DropdownMenuContent>
            </DropdownMenu>
          </div>
        </ItemTitle>
        {description && <ItemDescription className="flex flex-wrap items-center gap-2">{description}</ItemDescription>}
        {footer}
      </ItemContent>
    </>
  );

  return (
    <motion.div
      className="overflow-hidden"
      layout
      initial={{ opacity: 0, y: -30 }}
      animate={{ opacity: dimmed ? 0.5 : 1, y: 0 }}
      exit={{ opacity: 0, height: 0 }}
    >
      {onSelect ? (
        <Item
          variant="outline"
          className={cn('cursor-pointer py-3 flex-nowrap hover:bg-accent', selected && 'border-ring bg-accent/60')}
          onClick={handleRowClick}
        >
          {content}
        </Item>
      ) : (
        <Item variant="outline" className="cursor-pointer hover:bg-accent py-3 flex-nowrap" asChild>
          <Label htmlFor={id}>{content}</Label>
        </Item>
      )}
    </motion.div>
  );
}
