import type { ChatToolOutcome } from '@convex/chat/types';
import { useNavigate } from '@tanstack/react-router';
import type { DynamicToolUIPart, ToolUIPart } from 'ai';
import {
  ArrowUpRight,
  CheckIcon,
  ChevronRightIcon,
  ClockIcon,
  Loader2Icon,
  RotateCcw,
  ShieldAlert,
  XCircleIcon,
  XIcon,
} from 'lucide-react';
import { useState } from 'react';
import {
  Confirmation,
  ConfirmationAccepted,
  ConfirmationAction,
  ConfirmationActions,
  ConfirmationRejected,
  ConfirmationRequest,
  ConfirmationTitle,
} from '@/components/ai-elements/confirmation';
import { Tool, ToolContent, ToolInput, ToolOutput } from '@/components/ai-elements/tool';
import { useChat } from '@/components/chat/chat-provider';
import { Button } from '@/components/ui/button';
import { CollapsibleTrigger } from '@/components/ui/collapsible';
import { cn } from '@/lib/utils';

const TOOL_LABELS: Record<string, string> = {
  listRecipes: 'Searched recipes',
  getRecipe: 'Read recipe',
  createRecipe: 'Created recipe',
  updateRecipe: 'Updated recipe',
  importRecipeFromUrl: 'Imported recipe',
  deleteRecipe: 'Delete recipe',
  searchIngredients: 'Searched ingredients',
  listCategories: 'Listed categories',
  getShoppingList: 'Checked shopping list',
  addToShoppingList: 'Added to shopping list',
  addRecipeIngredientsToShoppingList: 'Added recipe ingredients',
  toggleShoppingItem: 'Updated shopping item',
  updateShoppingItem: 'Edited shopping item',
  clearCheckedShoppingItems: 'Clear checked items',
  listTodoLists: 'Listed to-do lists',
  listTodos: 'Checked to-dos',
  addTodos: 'Added to-dos',
  updateTodo: 'Updated to-do',
  toggleTodoCompleted: 'Toggled to-do',
  createTodoList: 'Created to-do list',
  deleteTodo: 'Delete to-do',
  listBooks: 'Checked library',
  getReadingStats: 'Checked reading stats',
  listFriendsReading: 'Checked friends reading',
  searchBookCatalog: 'Searched book catalog',
  getBookEditions: 'Checked book editions',
  addBookFromCatalog: 'Added book to library',
  logReadingProgress: 'Logged reading progress',
  updateBookStatus: 'Updated book status',
  updateBookDetails: 'Updated book details',
  removeBook: 'Delete book',
  getUserAndHousehold: 'Checked settings',
  navigateTo: 'Opened page',
};

const RUNNING_LABELS: Record<string, string> = {
  listRecipes: 'Searching recipes…',
  getRecipe: 'Reading recipe…',
  createRecipe: 'Creating recipe…',
  updateRecipe: 'Updating recipe…',
  importRecipeFromUrl: 'Importing recipe…',
  searchIngredients: 'Searching ingredients…',
  listCategories: 'Checking categories…',
  getShoppingList: 'Checking shopping list…',
  addToShoppingList: 'Adding to shopping list…',
  addRecipeIngredientsToShoppingList: 'Adding recipe ingredients…',
  toggleShoppingItem: 'Updating shopping list…',
  updateShoppingItem: 'Updating shopping item…',
  listTodoLists: 'Checking to-do lists…',
  listTodos: 'Checking to-dos…',
  addTodos: 'Adding to-dos…',
  updateTodo: 'Updating to-do…',
  toggleTodoCompleted: 'Updating to-do…',
  createTodoList: 'Creating to-do list…',
  listBooks: 'Checking library…',
  getReadingStats: 'Calculating reading stats…',
  listFriendsReading: 'Checking friends reading…',
  searchBookCatalog: 'Searching book catalog…',
  getBookEditions: 'Checking editions…',
  addBookFromCatalog: 'Adding book…',
  logReadingProgress: 'Logging reading…',
  updateBookStatus: 'Updating book status…',
  updateBookDetails: 'Updating book details…',
  getUserAndHousehold: 'Checking settings…',
  navigateTo: 'Opening page…',
};

function getToolName(part: ToolUIPart | DynamicToolUIPart) {
  return part.type === 'dynamic-tool' ? part.toolName : part.type.slice('tool-'.length);
}

function isToolOutcome(output: unknown): output is ChatToolOutcome {
  return typeof output === 'object' && output !== null && typeof (output as { summary?: unknown }).summary === 'string';
}

function describeApproval(toolName: string, input: unknown) {
  const data = (typeof input === 'object' && input !== null ? input : {}) as Record<string, unknown>;
  switch (toolName) {
    case 'deleteRecipe':
      return `Permanently delete recipe "${String(data.title ?? 'this recipe')}" and its history?`;
    case 'deleteTodo':
      return `Permanently delete to-do "${String(data.title ?? 'this to-do')}"?`;
    case 'clearCheckedShoppingItems':
      return typeof data.checkedCount === 'number'
        ? `Clear ${data.checkedCount} checked item${data.checkedCount === 1 ? '' : 's'} from your shopping list?`
        : 'Clear all checked items from your shopping list?';
    case 'removeBook':
      return `Permanently delete "${String(data.title ?? 'this book')}" and its reading history?`;
    default:
      return `Allow "${TOOL_LABELS[toolName] ?? toolName}" to run?`;
  }
}

function StatusIcon({ state }: { state: ToolUIPart['state'] }) {
  switch (state) {
    case 'input-streaming':
    case 'input-available':
      return <Loader2Icon className="size-3.5 shrink-0 animate-spin text-muted-foreground" />;
    case 'approval-requested':
      return <ClockIcon className="size-3.5 shrink-0 text-amber-600 dark:text-amber-400" />;
    case 'output-error':
    case 'output-denied':
      return <XCircleIcon className="size-3.5 shrink-0 text-destructive" />;
    default:
      return <CheckIcon className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />;
  }
}

export function ChatToolPart({
  part,
  threadId,
  onNavigate,
}: {
  part: ToolUIPart | DynamicToolUIPart;
  threadId: string;
  onNavigate?: () => void;
}) {
  const { undoChange, respondToApproval, isRespondingToApproval } = useChat();
  const navigate = useNavigate();
  const [undone, setUndone] = useState(false);
  const [undoing, setUndoing] = useState(false);

  const toolName = getToolName(part);
  const isRunning = part.state === 'input-streaming' || part.state === 'input-available';
  const label = isRunning
    ? (RUNNING_LABELS[toolName] ?? `${TOOL_LABELS[toolName] ?? toolName}…`)
    : (TOOL_LABELS[toolName] ?? toolName);
  const outcome = part.state === 'output-available' && isToolOutcome(part.output) ? part.output : null;
  const approval = 'approval' in part ? part.approval : undefined;
  const displayText = outcome?.summary ?? label;

  async function handleUndo() {
    if (!outcome?.undo || undone || undoing) return;
    setUndoing(true);
    try {
      await undoChange(outcome.undo);
      setUndone(true);
    } finally {
      setUndoing(false);
    }
  }

  return (
    <div className="flex w-full flex-col gap-1.5">
      {approval && (
        <Confirmation approval={approval} state={part.state} className="border-amber-500/40 bg-amber-500/5 p-3 text-xs">
          <ConfirmationTitle className="text-xs">
            <ConfirmationRequest>
              <span className="flex items-start gap-2 font-medium text-foreground">
                <ShieldAlert className="mt-0.5 size-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>{describeApproval(toolName, part.input)}</span>
              </span>
            </ConfirmationRequest>
            <ConfirmationAccepted>
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <CheckIcon className="size-3.5 text-emerald-600" />
                Approved: {TOOL_LABELS[toolName] ?? toolName}
              </span>
            </ConfirmationAccepted>
            <ConfirmationRejected>
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <XIcon className="size-3.5 text-destructive" />
                Cancelled: {TOOL_LABELS[toolName] ?? toolName}
              </span>
            </ConfirmationRejected>
          </ConfirmationTitle>
          <ConfirmationActions>
            <ConfirmationAction
              variant="outline"
              className="h-7 px-2.5 text-xs"
              disabled={isRespondingToApproval}
              onClick={() =>
                void respondToApproval({
                  threadId,
                  approvalId: approval.id,
                  approved: false,
                  reason: 'User cancelled',
                })
              }
            >
              Cancel
            </ConfirmationAction>
            <ConfirmationAction
              variant="destructive"
              className="h-7 px-2.5 text-xs"
              disabled={isRespondingToApproval}
              onClick={() =>
                void respondToApproval({
                  threadId,
                  approvalId: approval.id,
                  approved: true,
                })
              }
            >
              Confirm
            </ConfirmationAction>
          </ConfirmationActions>
        </Confirmation>
      )}

      <Tool className="mb-0 rounded-lg border-border/60 bg-muted/30">
        <div className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs">
          <CollapsibleTrigger className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-muted-foreground transition-colors hover:text-foreground">
            <StatusIcon state={part.state} />
            <span
              className={cn(
                'truncate',
                outcome && !undone && 'font-medium text-foreground',
                undone && 'line-through',
                part.state === 'output-error' && 'text-destructive',
              )}
            >
              {displayText}
            </span>
            <ChevronRightIcon className="ml-auto size-3.5 shrink-0 opacity-60 transition-transform group-data-[state=open]:rotate-90" />
          </CollapsibleTrigger>

          {outcome?.undo && !undone && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-5 gap-1 px-1.5 text-[11px]"
              disabled={undoing}
              onClick={() => void handleUndo()}
            >
              <RotateCcw className="size-2.5" />
              Undo
            </Button>
          )}
          {undone && <span className="shrink-0 text-[11px] text-muted-foreground">Undone</span>}
          {outcome?.link && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-5 gap-0.5 px-1.5 text-[11px]"
              onClick={() => {
                onNavigate?.();
                void navigate({ href: outcome.link!.path });
              }}
            >
              {outcome.link.label}
              <ArrowUpRight className="size-3" />
            </Button>
          )}
        </div>

        <ToolContent className="max-h-60 space-y-2 overflow-auto border-t p-2.5 text-xs">
          {part.input !== undefined && <ToolInput input={part.input} />}
          <ToolOutput output={part.output} errorText={part.errorText} />
        </ToolContent>
      </Tool>
    </div>
  );
}
