// admin: suspend, reactivate or close a shop. suspending and closing need a reason,
// which the shop owner sees on their settings page
import { useState, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { errorMessage } from '@/api/client';
import { useShopStatus } from '@/api/queries/admin';
import { Field } from './field';

const TEXT = {
  suspend: {
    title: 'Suspend',
    body: "Staff won't be able to record new sales or payments. Nothing is deleted, and you can bring it back later.",
    done: 'is suspended',
  },
  reactivate: {
    title: 'Reactivate',
    body: 'The shop can trade again. A shop that was never verified goes back to waiting for verification.',
    done: 'is back',
  },
  close: {
    title: 'Close',
    body: 'Closing is permanent. The database refuses it while customers still owe the shop money.',
    done: 'is closed',
  },
} as const;

export function ShopStatusDialog({
  shopId,
  shopName,
  action,
  trigger,
}: {
  shopId: number;
  shopName: string;
  action: 'suspend' | 'reactivate' | 'close';
  trigger: ReactNode;
}) {
  const mut = useShopStatus();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const t = TEXT[action];
  const needsNote = action !== 'reactivate';

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {t.title} {shopName}?
          </DialogTitle>
          <DialogDescription>{t.body}</DialogDescription>
        </DialogHeader>
        {needsNote && (
          <Field label="Reason (the owner will see this)" htmlFor="status-note">
            <Textarea
              id="status-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={3}
              maxLength={255}
              placeholder="e.g. Several customers reported sales they never made."
            />
          </Field>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            variant={action === 'reactivate' ? 'default' : 'destructive'}
            disabled={mut.isPending || (needsNote && note.trim().length < 5)}
            onClick={async () => {
              try {
                const r = await mut.mutateAsync({ shopId, action, note: note.trim() || undefined });
                toast.success(
                  `${shopName} ${r.status === 'pending' ? 'is waiting for verification again' : t.done}`,
                );
                setOpen(false);
                setNote('');
              } catch (e) {
                toast.error('Could not change the shop', { description: errorMessage(e) });
              }
            }}
          >
            {mut.isPending && <Loader2 className="animate-spin" />} {t.title}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
