import { Copy } from 'lucide-react';
import { toast } from 'sonner';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group';
import { toastError } from '@/lib/toast';

/** A read-only link with a copy button. */
export function CopyLinkInput({ url, label }: { url: string; label: string }) {
  return (
    <InputGroup>
      <InputGroupInput readOnly value={url} onFocus={(e) => e.target.select()} aria-label={label} />
      <InputGroupAddon align="inline-end">
        <InputGroupButton
          size="icon-xs"
          aria-label="Copy link"
          onClick={() => navigator.clipboard.writeText(url).then(() => toast.success('Link copied'), toastError)}
        >
          <Copy />
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  );
}
