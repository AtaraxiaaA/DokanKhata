import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CalendarCheck,
  CheckCircle2,
  Clock,
  Loader2,
  Phone,
  Plus,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  formatDate,
  normalizePhone,
  PHONE_REGEX,
  PROMISE_STATUSES,
  type PromiseStatus,
} from '@dokankhata/shared';
import { api, ApiError, errorMessage } from '@/api/client';
import { useCustomerLookup } from '@/api/queries/customers';
import { Badge } from '@/components/ui/badge';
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
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Money } from '@/components/app/money';
import { PageHeader } from '@/components/app/page-header';
import { EmptyState, ErrorState } from '@/components/app/states';
import { useShop } from '@/lib/use-shop';

interface PromiseRow {
  promiseId: number;
  shopCustomerId: number;
  customerName: string;
  phone: string;
  promisedAmount: number;
  promisedDate: string;
  status: PromiseStatus;
  createdAt: string;
  resolvedAt: string | null;
  recordedBy: string;
  balance: number;
}

interface RepeatBreakerRow {
  shopCustomerId: number;
  fullName: string;
  phone: string;
  brokenCount: number;
  brokenAmount: number;
  lastBroken: string;
  balance: number;
}

const todayIso = () => new Date().toISOString().slice(0, 10);

const statusMeta: Record<
  PromiseStatus,
  { label: string; badgeVariant: 'default' | 'secondary' | 'destructive' | 'outline'; icon: typeof Clock }
> = {
  pending: { label: 'Pending', badgeVariant: 'secondary', icon: Clock },
  kept: { label: 'Kept', badgeVariant: 'default', icon: CheckCircle2 },
  broken: { label: 'Broken', badgeVariant: 'destructive', icon: XCircle },
};

async function readJsonOrThrow<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let code = 'API_ERROR';
    let message = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      // our API sends { error: { code, message } }
      const err = body?.error && typeof body.error === 'object' ? body.error : body;
      if (err && typeof err.code === 'string') code = err.code;
      if (err && typeof err.message === 'string') message = err.message;
      else if (body && typeof body.error === 'string') message = body.error;
    } catch {
      // ignore non-JSON error body
    }
    throw new ApiError(res.status, code, message);
  }
  return res.json() as Promise<T>;
}

export default function PromisesPage() {
  const shop = useShop();
  const [activeTab, setActiveTab] = useState<PromiseStatus>('pending');



  const [dialogOpen, setDialogOpen] = useState(false);
  const [phoneInput, setPhoneInput] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [dateInput, setDateInput] = useState(todayIso);
  const [submitting, setSubmitting] = useState(false);

  const normalizedPhone = normalizePhone(phoneInput);
  const lookup = useCustomerLookup(shop.shopId, normalizedPhone);
  const account = lookup.data?.account;

  // react-query does the loading/error state and refetches when the tab changes
  const qc = useQueryClient();
  const promisesQuery = useQuery({
    queryKey: ['shops', shop.shopId, 'promises', activeTab],
    queryFn: async () =>
      readJsonOrThrow<PromiseRow[]>(
        await api.shops[':shopId'].promises.$get({
          param: { shopId: String(shop.shopId) },
          query: { status: activeTab },
        }),
      ),
  });
  const promises = promisesQuery.data ?? [];
  const loadingPromises = promisesQuery.isPending;
  const promisesError = promisesQuery.error;

  // the repeat-breakers banner is optional, so its errors are ignored
  const breakersQuery = useQuery({
    queryKey: ['shops', shop.shopId, 'promises', 'repeat-breakers'],
    queryFn: async () =>
      readJsonOrThrow<RepeatBreakerRow[]>(
        await api.shops[':shopId'].promises['repeat-breakers'].$get({
          param: { shopId: String(shop.shopId) },
        }),
      ),
  });
  const breakers = breakersQuery.data ?? [];
  const loadingBreakers = breakersQuery.isPending;

  const loadPromises = (status: PromiseStatus) =>
    qc.invalidateQueries({ queryKey: ['shops', shop.shopId, 'promises', status] });
  const loadBreakers = () =>
    qc.invalidateQueries({ queryKey: ['shops', shop.shopId, 'promises', 'repeat-breakers'] });

  const parsedAmount = Number(amountInput);
  const canCreate =
    !!account &&
    account.status === 'active' &&
    Number.isFinite(parsedAmount) &&
    parsedAmount > 0 &&
    /^\d{4}-\d{2}-\d{2}$/.test(dateInput) &&
    !submitting;

  const resetForm = () => {
    setPhoneInput('');
    setAmountInput('');
    setDateInput(todayIso());
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!account || !canCreate) return;
    setSubmitting(true);
    try {
      const res = await api.shops[':shopId'].promises.$post({
        param: { shopId: String(shop.shopId) },
        json: {
          shopCustomerId: account.shopCustomerId,
          promisedAmount: parsedAmount,
          promisedDate: dateInput,
        },
      });
      const created = await readJsonOrThrow<{ promiseId: number }>(res);
      toast.success(`Promise recorded · #${created.promiseId}`, {
        description: `${lookup.data?.fullName}: ৳${parsedAmount.toLocaleString('en-IN')} on ${formatDate(dateInput)}`,
      });
      setDialogOpen(false);
      resetForm();
      if (activeTab === 'pending') {
        await loadPromises('pending');
      } else {
        setActiveTab('pending');
      }
      await loadBreakers();
    } catch (err) {
      toast.error(
        err instanceof ApiError && err.status === 422
          ? 'Could not record promise'
          : 'Failed to save promise',
        { description: errorMessage(err) },
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Promises"
        description='Track customer payment promises like "I’ll pay on the 5th." The nightly event marks them kept or broken.'
        actions={
          <Button onClick={() => setDialogOpen(true)}>
            <Plus className="size-4" />
            Record promise
          </Button>
        }
      />

      {/* Repeat breakers callout (2+ broken promises -> Q11) */}
      {!loadingBreakers && breakers.length > 0 && (
        <Card className="border-destructive/40 bg-destructive/5 p-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 size-5 shrink-0 text-destructive" />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-destructive">
                  Repeat promise breakers ({breakers.length} with 2+ broken)
                </h2>
                <span className="text-xs text-muted-foreground">
                  Consider checking balance &amp; trust score before giving more baki
                </span>
              </div>
              <ul className="divide-y divide-border/60 rounded-md border bg-background">
                {breakers.map((b) => (
                  <li
                    key={b.shopCustomerId}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm"
                  >
                    <div className="min-w-0">
                      <span className="font-medium">{b.fullName}</span>
                      <span className="tabular ml-2 text-xs text-muted-foreground">{b.phone}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-4 text-xs">
                      <Badge variant="destructive">{b.brokenCount} broken</Badge>
                      <span>
                        Broken: <Money value={b.brokenAmount} className="font-medium" />
                      </span>
                      <span>
                        Due: <Money value={b.balance} className="font-medium" />
                      </span>
                      <span className="text-muted-foreground">
                        Last: {formatDate(b.lastBroken)}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </Card>
      )}

      {/* Status tabs: pending / kept / broken */}
      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as PromiseStatus)}>
        <TabsList>
          {PROMISE_STATUSES.map((st) => (
            <TabsTrigger key={st} value={st} className="capitalize">
              {st}
            </TabsTrigger>
          ))}
        </TabsList>

        {PROMISE_STATUSES.map((st) => (
          <TabsContent key={st} value={st} className="mt-4">
            <Card className="gap-0 overflow-hidden p-0">
              {loadingPromises ? (
                <div className="space-y-2 p-4">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Skeleton key={i} className="h-11 w-full" />
                  ))}
                </div>
              ) : promisesError ? (
                <ErrorState error={promisesError} onRetry={() => loadPromises(activeTab)} />
              ) : promises.length === 0 ? (
                <EmptyState
                  icon={CalendarCheck}
                  title={`No ${st} promises`}
                  description={
                    st === 'pending'
                      ? 'Record a customer’s promised payment date to track it here.'
                      : `There are no ${st} promises for this shop yet.`
                  }
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="border-b bg-muted/40 text-xs text-muted-foreground">
                      <tr>
                        <th className="px-4 py-3 text-left font-medium">Customer</th>
                        <th className="px-4 py-3 text-left font-medium">Promised date</th>
                        <th className="px-4 py-3 text-right font-medium">Promised amount</th>
                        <th className="px-4 py-3 text-right font-medium">Current balance</th>
                        <th className="px-4 py-3 text-left font-medium">Recorded by</th>
                        <th className="px-4 py-3 text-left font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {promises.map((row) => {
                        const meta = statusMeta[row.status];
                        const Icon = meta.icon;
                        return (
                          <tr key={row.promiseId} className="hover:bg-muted/30">
                            <td className="px-4 py-3">
                              <div className="font-medium">{row.customerName}</div>
                              <div className="tabular text-xs text-muted-foreground">
                                {row.phone}
                              </div>
                            </td>
                            <td className="tabular px-4 py-3">
                              {formatDate(row.promisedDate)}
                            </td>
                            <td className="px-4 py-3 text-right font-medium">
                              <Money value={row.promisedAmount} />
                            </td>
                            <td className="px-4 py-3 text-right">
                              <Money value={row.balance} />
                            </td>
                            <td className="px-4 py-3 text-muted-foreground">
                              {row.recordedBy}
                            </td>
                            <td className="px-4 py-3">
                              <Badge variant={meta.badgeVariant} className="gap-1">
                                <Icon className="size-3" />
                                {meta.label}
                              </Badge>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </TabsContent>
        ))}
      </Tabs>

      {/* Record promise dialog */}
      <Dialog
        open={dialogOpen}
        onOpenChange={(open) => {
          setDialogOpen(open);
          if (!open) resetForm();
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record payment promise</DialogTitle>
            <DialogDescription>
              Save when a customer promises to pay and how much.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreate} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="promise-phone">Customer phone</Label>
              <div className="relative">
                <Phone className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="promise-phone"
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  placeholder="01712345678"
                  inputMode="tel"
                  className="tabular pl-9"
                />
                {lookup.isFetching && (
                  <Loader2 className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-muted-foreground" />
                )}
              </div>
              {normalizedPhone.length > 0 &&
                !PHONE_REGEX.test(normalizedPhone) &&
                normalizedPhone.length >= 11 && (
                  <p className="text-xs text-destructive">
                    Enter a valid 11-digit Bangladeshi mobile number.
                  </p>
                )}
              {lookup.data && (
                <p className="text-xs text-muted-foreground">
                  Customer: <span className="font-medium text-foreground">{lookup.data.fullName}</span>
                  {account && (
                    <>
                      {' '}
                      · Balance: <Money value={account.balance} className="font-medium" />
                    </>
                  )}
                </p>
              )}
              {lookup.isError && (
                <p className="text-xs text-destructive">{errorMessage(lookup.error)}</p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="promise-amount">Amount (৳)</Label>
                <Input
                  id="promise-amount"
                  type="number"
                  min="1"
                  step="0.01"
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  placeholder="2000"
                  className="tabular"
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="promise-date">Promised date</Label>
                <Input
                  id="promise-date"
                  type="date"
                  min={todayIso()}
                  value={dateInput}
                  onChange={(e) => setDateInput(e.target.value)}
                  className="tabular"
                  required
                />
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
                disabled={submitting}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={!canCreate}>
                {submitting && <Loader2 className="animate-spin" />}
                Save promise
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}