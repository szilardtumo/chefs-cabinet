import ReactMarkdown from 'react-markdown';
import remarkBreaks from 'remark-breaks';
import remarkGfm from 'remark-gfm';
import { cn } from '@/lib/utils';

/** Shared prose typography classes for both read-only Markdown and the Tiptap Markdown editor. */
export const MARKDOWN_PROSE_CLASS = cn(
  'text-sm leading-relaxed break-words [&>*:first-child]:mt-0 [&>*:last-child]:mb-0',
  '[&_p]:my-1.5',
  '[&_h1]:mt-3 [&_h1]:mb-1.5 [&_h1]:text-base [&_h1]:font-semibold',
  '[&_h2]:mt-2.5 [&_h2]:mb-1 [&_h2]:text-sm [&_h2]:font-semibold',
  '[&_h3]:mt-2 [&_h3]:mb-1 [&_h3]:text-sm [&_h3]:font-medium',
  '[&_ul]:my-1.5 [&_ul]:list-disc [&_ul]:pl-5 [&_ul_ul]:list-[circle] [&_ol]:my-1.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_li]:my-0.5 [&_li_ul]:my-0.5 [&_li_ol]:my-0.5',
  '[&_blockquote]:my-1.5 [&_blockquote]:border-l-2 [&_blockquote]:border-border [&_blockquote]:pl-3 [&_blockquote]:text-muted-foreground',
  '[&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-xs',
  '[&_pre]:my-1.5 [&_pre]:overflow-x-auto [&_pre]:rounded-md [&_pre]:bg-muted [&_pre]:p-2.5 [&_pre_code]:bg-transparent [&_pre_code]:p-0',
  '[&_hr]:my-2 [&_hr]:border-border',
  '[&_table]:my-2 [&_table]:w-full [&_table]:border-collapse [&_table]:text-xs',
  '[&_th]:border [&_th]:border-border [&_th]:bg-muted/50 [&_th]:px-2 [&_th]:py-1 [&_th]:text-left [&_th]:font-medium',
  '[&_td]:border [&_td]:border-border [&_td]:px-2 [&_td]:py-1',
);

type MarkdownProps = {
  children: string;
  className?: string;
};

/** Compact read-only Markdown renderer (GFM lists, checklists, tables, links, inline code) styled with shadcn tokens. */
export function Markdown({ children, className }: MarkdownProps) {
  return (
    <div
      data-slot="markdown"
      className={cn(
        MARKDOWN_PROSE_CLASS,
        '[&_ul.contains-task-list]:list-none [&_ul.contains-task-list]:pl-0',
        '[&_li.task-list-item]:relative [&_li.task-list-item]:pl-5',
        '[&_li.task-list-item>:is(input,p:first-child>input)]:absolute [&_li.task-list-item>:is(input,p:first-child>input)]:top-1 [&_li.task-list-item>:is(input,p:first-child>input)]:left-0 [&_li.task-list-item>:is(input,p:first-child>input)]:accent-primary',
        className,
      )}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkBreaks]}
        components={{
          a: ({ node: _node, href, children: linkChildren, ...props }) =>
            href ? (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="text-brand-strong underline underline-offset-2 hover:opacity-80"
                {...props}
              >
                {linkChildren}
              </a>
            ) : (
              <span>{linkChildren}</span>
            ),
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
