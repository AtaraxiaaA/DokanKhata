// promises to pay: the ones I made here and the ones a shop noted at the counter.
// each night the database checks them (ev_check_promises): kept if I paid enough by the date,
// broken if not. broken promises lower my trust score, so the form says so up front
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { CheckCircle2, Handshake, Info, Loader2, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { formatDate, formatDateTime } from '@dokankhata/shared';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { errorMessage } from '@/api/client';
import { useMakePromise, usePortalHome, usePortalPromises } from '@/api/queries/portal';
import { Field } from '@/components/app/field';
import { Money } from '@/components/app/money';
import { PageHeader } from '@/components/app/page-header';
import { DueLabel, StatusPillFor } from '@/components/app/portal-ui';
import { EmptyState, ErrorState } from '@/components/app/states';

// YYYY-MM-DD in local time, n days from today
const isoIn = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toLocaleDateString('en-CA');
};

function NewPromiseDialog({
  open,
  onClose,
  preset,
}: {
  open: boolean;
  onClose: () => void;
  preset: string;
}) {
  const home = usePortalHome();
  const make = useMakePromise();
  const owing = (home.data?.accounts ?? []).filter((a) => a.balance > 0);
  const [account, setAccount] = useState(preset);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(() => isoIn(7));
  const acct = owing.find((a) => String(a.shopCustomerId) === account);
  const amt = Number(amount) || 0;

  const save = async () => {
    try {
      await make.mutateAsync({
        shopCustomerId: Number(account),
        promisedAmount: amt,
        promisedDate: date,
      });
      toast.success('Promise saved', { description: `${acct?.shopName} can see it.` });
      onClose();
    } catch (e) {
      toast.error('Could not save it', { description: errorMessage(e) });
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Promise a payment</DialogTitle>
          <DialogDescription>
            Tell the shop when you'll pay. Keep it and your trust score goes up; miss it and it goes
            down.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <Field label="Shop">
            <Select value={account} onValueChange={setAccount}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Pick a shop" />
              </SelectTrigger>
              <SelectContent>
                {owing.map((a) => (
                  <SelectItem key={a.shopCustomerId} value={String(a.shopCustomerId)}>
                    {a.shopName} · owe ৳{a.balance.toLocaleString('en-IN')}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Amount (৳)"
              htmlFor="pr-amount"
              error={acct && amt > acct.balance ? `You owe ৳${acct.balance} here` : undefined}
            >
              <Input
                id="pr-amount"
                inputMode="decimal"
                className="tabular"
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))}
              />
            </Field>
            <Field label="I'll pay by" htmlFor="pr-date" hint="Within 30 days">
              <Input
                id="pr-date"
                type="date"
                min={isoIn(0)}
                max={isoIn(30)}
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </Field>
          </div>
          {acct && (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => setAmount(String(acct.balance))}>
                All · <Money value={acct.balance} />
              </Button>
              {acct.overdueAmount > 0 && acct.overdueAmount < acct.balance && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setAmount(String(acct.overdueAmount))}
                >
                  Late part · <Money value={acct.overdueAmount} />
                </Button>
              )}
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!acct || amt <= 0 || amt > acct.balance || !date || make.isPending}
            onClick={save}
          >
            {make.isPending ? <Loader2 className="animate-spin" /> : <Handshake />} Promise
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function PortalPromisesPage() {
  const [params, setParams] = useSearchParams();
  const list = usePortalPromises();
  const open = params.get('new') === '1';
  const pending = list.data?.filter((p) => p.status === 'pending') ?? [];
  const done = list.data?.filter((p) => p.status !== 'pending') ?? [];
  const kept = done.filter((p) => p.status === 'kept').length;

  return (
    <div>
      <PageHeader
        title="Promises"
        description="“I'll pay on the 5th.” Checked every night: kept if you paid enough by that day."
        actions={
          <Button onClick={() => setParams({ new: '1' })}>
            <Plus /> Make a promise
          </Button>
        }
      />
      {open && (
        <NewPromiseDialog
          open
          preset={params.get('account') ?? ''}
          onClose={() => setParams({}, { replace: true })}
        />
      )}

      {list.isError ? (
        <ErrorState error={list.error} onRetry={() => list.refetch()} />
      ) : list.isPending ? (
        <Skeleton className="h-64 w-full rounded-xl" />
      ) : list.data.length === 0 ? (
        <Card>
          <EmptyState
            icon={Handshake}
            title="No promises yet"
            description="Can't pay everything now? Promise a date. Shops trust customers who keep their word."
          />
        </Card>
      ) : (
        <div className="space-y-6">
          {done.length > 0 && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <CheckCircle2 className="size-4 text-success" /> You kept {kept} of {done.length}{' '}
              promises
            </p>
          )}
          {pending.length > 0 && (
            <Card className="gap-0 divide-y p-0">
              <p className="bg-muted/40 px-4 py-2 text-xs font-medium text-muted-foreground">
                To keep
              </p>
              {pending.map((p) => (
                <div key={p.promiseId} className="flex items-center gap-3 px-4 py-3">
                  <Handshake className="size-4 shrink-0 text-info" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">
                      <Money value={p.promisedAmount} /> to {p.shopName}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      by {formatDate(p.promisedDate)} · <DueLabel date={p.promisedDate} /> ·{' '}
                      {p.byMe ? 'you promised' : `noted by ${p.recordedByName}`}
                    </p>
                  </div>
                  <Button asChild size="sm" variant="outline">
                    <Link to={`/me/pay?account=${p.shopCustomerId}`}>Pay</Link>
                  </Button>
                </div>
              ))}
            </Card>
          )}
          {done.length > 0 && (
            <Card className="gap-0 divide-y p-0">
              <p className="bg-muted/40 px-4 py-2 text-xs font-medium text-muted-foreground">
                Past promises
              </p>
              {done.map((p) => (
                <div key={p.promiseId} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">
                      <Money value={p.promisedAmount} /> to {p.shopName} by{' '}
                      {formatDate(p.promisedDate)}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {p.byMe ? 'you promised' : `noted by ${p.recordedByName}`} · checked{' '}
                      {formatDateTime(p.resolvedAt)}
                    </p>
                  </div>
                  <StatusPillFor kind="promise" status={p.status} />
                </div>
              ))}
            </Card>
          )}
          <p className="flex items-start gap-2 text-xs text-muted-foreground">
            <Info className="mt-0.5 size-3.5 shrink-0" /> One promise at a time per shop, up to 30
            days ahead.
          </p>
        </div>
      )}
    </div>
  );
}
