import { TaskItem, TaskList } from '@tiptap/extension-list';
import { TableKit } from '@tiptap/extension-table';
import { Placeholder } from '@tiptap/extensions';
import { Markdown as TiptapMarkdown } from '@tiptap/markdown';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import {
  Bold,
  Code,
  ExternalLink,
  FileCode2,
  Italic,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  type LucideIcon,
  Quote,
  Strikethrough,
  Unlink,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { MARKDOWN_PROSE_CLASS } from '@/components/ui/markdown';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Separator } from '@/components/ui/separator';
import { Textarea } from '@/components/ui/textarea';
import { Toggle } from '@/components/ui/toggle';
import { cn } from '@/lib/utils';

type MarkdownEditorProps = {
  id?: string;
  ariaLabelledBy?: string;
  value: string;
  onChange: (markdown: string) => void;
  onBlur?: () => void;
  placeholder?: string;
  className?: string;
  editorClassName?: string;
};

const SAFE_URL_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);

function isSafeUrl(url: string) {
  try {
    return SAFE_URL_PROTOCOLS.has(new URL(url).protocol);
  } catch {
    return false;
  }
}

function normalizeUrl(raw: string) {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  // Reject explicit disallowed schemes (e.g. javascript:, data:), while allowing schemeless host:port
  const isHostPort = /^[a-zA-Z0-9.-]+:\d+(?:\/|$)/.test(trimmed);
  if (!isHostPort && /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    return isSafeUrl(trimmed) ? trimmed : '';
  }
  const withScheme = `https://${trimmed.replace(/^\/+/, '')}`;
  return isSafeUrl(withScheme) ? withScheme : '';
}

function ToolbarToggle({
  icon: Icon,
  label,
  pressed,
  disabled,
  onPressedChange,
  className,
}: {
  icon: LucideIcon;
  label: string;
  pressed: boolean;
  disabled?: boolean;
  onPressedChange: () => void;
  className?: string;
}) {
  return (
    <Toggle
      size="sm"
      className={cn('h-7 min-w-7 px-1.5', className)}
      pressed={pressed}
      disabled={disabled}
      aria-label={label}
      title={label}
      onPressedChange={onPressedChange}
    >
      <Icon className="size-3.5" />
    </Toggle>
  );
}

/**
 * Shadcn-styled WYSIWYG Markdown editor backed by Tiptap (`@tiptap/markdown`), with Markdown shortcuts,
 * link editing, task checklists, GFM tables, and a raw Markdown source toggle.
 */
export function MarkdownEditor({
  id,
  ariaLabelledBy,
  value,
  onChange,
  onBlur,
  placeholder = 'Write notes... (supports Markdown)',
  className,
  editorClassName,
}: MarkdownEditorProps) {
  const [rawMode, setRawMode] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const lastEmittedRef = useRef(value);

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link: {
          openOnClick: false,
          autolink: true,
          defaultProtocol: 'https',
          HTMLAttributes: {
            rel: 'noopener noreferrer',
            target: '_blank',
          },
        },
        underline: false,
      }),
      TaskList,
      TaskItem.configure({ nested: true }),
      TableKit,
      Placeholder.configure({ placeholder }),
      TiptapMarkdown,
    ],
    content: value,
    contentType: 'markdown',
    editorProps: {
      attributes: {
        role: 'textbox',
        'aria-multiline': 'true',
        ...(id ? { id } : {}),
        ...(ariaLabelledBy ? { 'aria-labelledby': ariaLabelledBy } : { 'aria-label': 'Notes' }),
        class: cn(
          'min-h-28 px-3 py-2 outline-none',
          MARKDOWN_PROSE_CLASS,
          '[&_p]:my-1',
          "[&_ul[data-type='taskList']]:list-none [&_ul[data-type='taskList']]:pl-0",
          "[&_ul[data-type='taskList']>li]:flex [&_ul[data-type='taskList']>li]:items-start [&_ul[data-type='taskList']>li]:gap-2",
          "[&_ul[data-type='taskList']>li>label]:mt-1 [&_ul[data-type='taskList']>li>label]:flex [&_ul[data-type='taskList']>li>label]:items-center",
          "[&_ul[data-type='taskList']>li>label>input]:accent-primary",
          "[&_ul[data-type='taskList']>li>div]:min-w-0 [&_ul[data-type='taskList']>li>div]:flex-1",
          "[&_ul[data-type='taskList']>li[data-checked='true']>div]:text-muted-foreground [&_ul[data-type='taskList']>li[data-checked='true']>div]:line-through",
          '[&_.tableWrapper]:overflow-x-auto',
          '[&_a]:cursor-pointer [&_a]:text-brand-strong [&_a]:underline [&_a]:underline-offset-2',
          '[&_p.is-editor-empty:first-child::before]:pointer-events-none [&_p.is-editor-empty:first-child::before]:float-left [&_p.is-editor-empty:first-child::before]:h-0 [&_p.is-editor-empty:first-child::before]:text-muted-foreground [&_p.is-editor-empty:first-child::before]:content-[attr(data-placeholder)]',
          editorClassName,
        ),
      },
    },
    onUpdate: ({ editor }) => {
      const raw = editor.getMarkdown();
      const md = raw.replace(/&nbsp;|\u00a0/g, '').trim() ? raw : '';
      lastEmittedRef.current = md;
      onChange(md);
    },
    onBlur: () => onBlur?.(),
  });

  // Sync external changes and raw-mode edits back into Tiptap whenever WYSIWYG mode is active
  useEffect(() => {
    if (!editor || rawMode || value === lastEmittedRef.current) return;
    lastEmittedRef.current = value;
    editor.commands.setContent(value, { contentType: 'markdown', emitUpdate: false });
  }, [editor, value, rawMode]);

  const active = useEditorState({
    editor,
    selector: ({ editor }) => ({
      bold: editor?.isActive('bold') ?? false,
      italic: editor?.isActive('italic') ?? false,
      strike: editor?.isActive('strike') ?? false,
      code: editor?.isActive('code') ?? false,
      bulletList: editor?.isActive('bulletList') ?? false,
      orderedList: editor?.isActive('orderedList') ?? false,
      taskList: editor?.isActive('taskList') ?? false,
      blockquote: editor?.isActive('blockquote') ?? false,
      link: editor?.isActive('link') ?? false,
      linkHref: (editor?.getAttributes('link').href as string | undefined) ?? '',
    }),
  });

  const handleLinkOpenChange = (open: boolean) => {
    setLinkOpen(open);
    if (open) setLinkUrl(active?.linkHref ?? '');
  };

  const applyLink = () => {
    if (!editor) return;
    const href = normalizeUrl(linkUrl);
    if (!href) {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
    } else if (editor.state.selection.empty && !editor.isActive('link')) {
      editor
        .chain()
        .focus()
        .insertContent({ type: 'text', text: href, marks: [{ type: 'link', attrs: { href } }] })
        .run();
    } else {
      editor.chain().focus().extendMarkRange('link').setLink({ href }).run();
    }
    setLinkOpen(false);
  };

  const disabled = !editor || rawMode;
  const linkHref = active?.linkHref ?? '';
  const hasSafeLinkHref = isSafeUrl(linkHref);

  const inlineTools = [
    {
      icon: Bold,
      label: 'Bold',
      pressed: active?.bold ?? false,
      run: () => editor?.chain().focus().toggleBold().run(),
    },
    {
      icon: Italic,
      label: 'Italic',
      pressed: active?.italic ?? false,
      run: () => editor?.chain().focus().toggleItalic().run(),
    },
    {
      icon: Strikethrough,
      label: 'Strikethrough',
      pressed: active?.strike ?? false,
      run: () => editor?.chain().focus().toggleStrike().run(),
    },
    {
      icon: Code,
      label: 'Inline code',
      pressed: active?.code ?? false,
      run: () => editor?.chain().focus().toggleCode().run(),
    },
  ];

  const blockTools = [
    {
      icon: List,
      label: 'Bullet list',
      pressed: active?.bulletList ?? false,
      run: () => editor?.chain().focus().toggleBulletList().run(),
    },
    {
      icon: ListOrdered,
      label: 'Numbered list',
      pressed: active?.orderedList ?? false,
      run: () => editor?.chain().focus().toggleOrderedList().run(),
    },
    {
      icon: ListChecks,
      label: 'Checklist',
      pressed: active?.taskList ?? false,
      run: () => editor?.chain().focus().toggleTaskList().run(),
    },
    {
      icon: Quote,
      label: 'Quote',
      pressed: active?.blockquote ?? false,
      run: () => editor?.chain().focus().toggleBlockquote().run(),
    },
  ];

  return (
    <div
      data-slot="markdown-editor"
      className={cn(
        'flex shrink-0 flex-col overflow-hidden rounded-md border border-input bg-transparent shadow-xs transition-[color,box-shadow] focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50 dark:bg-input/30',
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-0.5 border-b border-input bg-muted/40 px-1.5 py-1">
        {inlineTools.map((tool) => (
          <ToolbarToggle
            key={tool.label}
            icon={tool.icon}
            label={tool.label}
            pressed={tool.pressed}
            disabled={disabled}
            onPressedChange={tool.run}
          />
        ))}

        <Separator orientation="vertical" className="mx-1 h-4" />

        {blockTools.map((tool) => (
          <ToolbarToggle
            key={tool.label}
            icon={tool.icon}
            label={tool.label}
            pressed={tool.pressed}
            disabled={disabled}
            onPressedChange={tool.run}
          />
        ))}

        <Separator orientation="vertical" className="mx-1 h-4" />

        <Popover modal open={linkOpen} onOpenChange={handleLinkOpenChange}>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className={cn('h-7 min-w-7 px-1.5', active?.link && 'bg-accent text-accent-foreground')}
              disabled={disabled}
              aria-label="Link"
              title="Link"
            >
              <Link2 className="size-3.5" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-72 p-2.5" align="start">
            <div className="flex items-center gap-1.5">
              <Input
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                placeholder="https://example.com"
                className="h-8 text-xs"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    e.stopPropagation();
                    applyLink();
                  }
                }}
              />
              <Button type="button" size="sm" className="h-8 px-2.5 text-xs" onClick={applyLink}>
                Set
              </Button>
              {active?.link && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="size-8 shrink-0"
                  aria-label="Remove link"
                  onClick={() => {
                    editor?.chain().focus().extendMarkRange('link').unsetLink().run();
                    setLinkOpen(false);
                  }}
                >
                  <Unlink className="size-3.5" />
                </Button>
              )}
            </div>
          </PopoverContent>
        </Popover>

        <ToolbarToggle
          icon={FileCode2}
          label="Markdown source"
          pressed={rawMode}
          onPressedChange={() => setRawMode((prev) => !prev)}
          className="ml-auto"
        />
      </div>

      {rawMode ? (
        <Textarea
          id={id}
          aria-labelledby={ariaLabelledBy}
          aria-label={ariaLabelledBy ? undefined : 'Notes'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
          placeholder={placeholder}
          className={cn(
            'min-h-28 resize-none rounded-none border-0 bg-transparent font-mono text-xs shadow-none focus-visible:ring-0 dark:bg-transparent',
            editorClassName,
          )}
        />
      ) : (
        <EditorContent editor={editor} />
      )}

      {!rawMode && active?.link && linkHref && (
        <div className="flex items-center gap-2 border-t border-input bg-muted/40 px-3 py-1.5 text-xs">
          {hasSafeLinkHref ? (
            <a
              href={linkHref}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-w-0 flex-1 items-center gap-1.5 truncate text-brand-strong underline underline-offset-2 hover:opacity-80"
            >
              <ExternalLink className="size-3 shrink-0" />
              <span className="truncate">{linkHref}</span>
            </a>
          ) : (
            <span className="min-w-0 flex-1 truncate text-muted-foreground">{linkHref}</span>
          )}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-6 px-2 text-xs"
            onClick={() => handleLinkOpenChange(true)}
          >
            Edit
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label="Remove link"
            onClick={() => editor?.chain().focus().extendMarkRange('link').unsetLink().run()}
          >
            <Unlink className="size-3" />
          </Button>
        </div>
      )}
    </div>
  );
}
