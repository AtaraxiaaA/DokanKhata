// settings > data & danger zone: download the shop's records as CSV, or close the shop
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Download, FileSpreadsheet, Loader2, PowerOff } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { errorMessage } from '@/api/client';
import { DEMO_MODE } from '@/api/demo';
import { useCloseShop } from '@/api/queries/settings';
import { Field } from '@/components/app/field';
import { Money } from '@/components/app/money';
import { useShop } from '@/lib/use-shop';
import type { ShopSettings } from './types';

const EXPORTS = [
  {
    type: 'customers',
    label: 'Customers & balances',
    hint: 'Every account with limit, balance and trust score',
  },
  {
    type: 'sales',
    label: 'Credit sales',
    hint: 'Every baki sale with what is paid and still owed',
  },
  { type: 'payments', label: 'Payments', hint: 'Every payment with method and TrxID' },
] as const;

function CloseShopDialog({ data }: { data: ShopSettings }) {
  const shop = useShop();
  const close = useCloseShop(shop.shopId);
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [confirmName, setConfirmName] = useState('');
  const [reason, setReason] = useState('');
  const owes = data.totalOutstanding > 0;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="outline"
          className="border-destructive/40 text-destructive hover:bg-destructive/10"
        >
          <PowerOff /> Close shop
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Close {data.name} for good?</DialogTitle>
          <DialogDescription>
            Nobody can record sales or payments after this, and it can't be opened again. Your
            records stay, and customers can still see their old statements.
          </DialogDescription>
        </DialogHeader>
        {owes ? (
          <p className="rounded-lg border border-destructive/30 bg-destructive/8 px-4 py-3 text-sm">
            Customers still owe <Money value={data.totalOutstanding} className="font-semibold" />.
            Collect it or write it off first.
          </p>
        ) : (
          <div className="space-y-4">
            <Field label="Why are you closing?" htmlFor="close-reason">
              <Textarea
                id="close-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                rows={2}
              />
            </Field>
            <Field label={`Type “${data.name}” to confirm`} htmlFor="close-name">
              <Input
                id="close-name"
                value={confirmName}
                onChange={(e) => setConfirmName(e.target.value)}
              />
            </Field>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Keep it open
          </Button>
          <Button
            variant="destructive"
            disabled={
              owes ||
              close.isPending ||
              reason.trim().length < 5 ||
              confirmName.trim().toLowerCase() !== data.name.toLowerCase()
            }
            onClick={async () => {
              try {
                await close.mutateAsync({ confirmName, reason });
                toast.success(`${data.name} is closed`);
                setOpen(false);
                navigate('/login', { replace: true });
              } catch (e) {
                toast.error('Could not close the shop', { description: errorMessage(e) });
              }
            }}
          >
            {close.isPending && <Loader2 className="animate-spin" />} Close shop
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function DataTab({ data }: { data: ShopSettings }) {
  const shop = useShop();
  const base = `${import.meta.env.BASE_URL.replace(/\/$/, '')}/api/shops/${shop.shopId}/settings/export`;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <FileSpreadsheet className="size-4 text-muted-foreground" /> Download your records
          </CardTitle>
          <CardDescription>
            CSV files that open in Excel or Google Sheets. Good for your accountant or a backup.
          </CardDescription>
        </CardHeader>
        <CardContent className="divide-y p-0">
          {EXPORTS.map((x) => (
            <div key={x.type} className="flex items-center gap-4 px-6 py-3.5">
              <div className="min-w-0 flex-1">
                <p className="font-medium">{x.label}</p>
                <p className="text-xs text-muted-foreground">{x.hint}</p>
              </div>
              {DEMO_MODE ? (
                <Button size="sm" variant="outline" disabled>
                  <Download /> CSV
                </Button>
              ) : (
                <Button size="sm" variant="outline" asChild>
                  <a href={`${base}?type=${x.type}`} download>
                    <Download /> CSV
                  </a>
                </Button>
              )}
            </div>
          ))}
        </CardContent>
      </Card>

      {shop.role === 'owner' && data.status !== 'closed' && (
        <Card className="border-destructive/30">
          <CardHeader>
            <CardTitle className="text-base text-destructive">Danger zone</CardTitle>
            <CardDescription>
              Closing is for when you stop trading. If you only need a break, just stop giving baki.
              You can't close while customers owe you money.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <CloseShopDialog data={data} />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
