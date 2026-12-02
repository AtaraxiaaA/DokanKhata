import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowUpRight,
  Ban,
  FileCheck2,
  Loader2,
  Percent,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
  Wrench,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  ADJUSTMENT_TYPES,
  formatDate,
  type AdjustmentType,
} from '@dokankhata/shared';
import { api, ApiError, errorMessage } from '@/api/client';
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
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { ConfirmDialog } from '@/components/app/confirm-dialog';
import { Money } from '@/components/app/money';
import { PageHeader } from '@/components/app/page-header';
import { EmptyState, ErrorState } from '@/components/app/states';
import { useShop } from '@/lib/use-shop';

interface AdjustmentRow {
  adjustmentId: number;
  saleId: number;
  adjType: AdjustmentType;
  amount: number;
  reason: string;
  createdAt: string;
  approvedBy: string;
  shopCustomerId: number;
  customerName: string;
}

interface AdjustmentsResponse {
  rows: AdjustmentRow[];
  total: number;
  sumAmount: number;
}

type FilterTab = 'all' | AdjustmentType;

const typeMeta: Record<
  AdjustmentType,
  {
    label: string;
    description: string;
    badgeVariant: 'default' | 'secondary' | 'destructive' | 'outline';
    icon: typeof RotateCcw;
  }
> = {
  return: {
    label: 'Return',
    description: 'Customer returned goods from a credit sale',
    badgeVariant: 'secondary',
    icon: RotateCcw,
  },
  discount: {
    label: 'Discount',
    description: 'Post-sale price reduction or concession',
    badgeVariant: 'default',
    icon: Percent,
  },
  correction: {
    label: 'Correction',
    description: 'Fix a billing or quantity mistake',
    badgeVariant: 'outline',
    icon: Wrench,
  },
  write_off: {
    label: 'Write-off',
    description: 'Uncollectible debt written off (manager/owner only)',
    badgeVariant: 'destructive',
    icon: Ban,
  },
};

async function readJsonOrThrow<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let code = 'API_ERROR';
    let message = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (body?.error && typeof body.error === 'object') {
        if (typeof body.error.code === 'string') code = body.error.code;
        if (typeof body.error.message === 'string') message = body.error.message;
      } else {
        if (typeof body?.code === 'string') code = body.code;
        if (typeof body?.message === 'string') message = body.message;
        else if (typeof body?.error === 'string') message = body.error;
      }
    } catch {
      // ignore non-JSON error body
    }
    throw new ApiError(res.status, code, message);
  }
  return res.json() as Promise<T>;
}

export default function AdjustmentsPage() {
  const shop = useShop();
  const qc = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  // Matches requireShopAccess({ manager: true }) -> owner or manager
  const canCreateAdjustment = shop.role === 'owner' || shop.role === 'manager';

  const [activeType, setActiveType] = useState<FilterTab>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [search, setSearch] = useState('');

  // New adjustment modal state
  // deep link from DisputesPage: /shop/:shopId/adjustments?saleId=123 opens the dialog straight away
  const prefillSaleId = canCreateAdjustment ? searchParams.get('saleId') : null;
  const [dialogOpen, setDialogOpen] = useState(!!prefillSaleId);
  const [saleIdInput, setSaleIdInput] = useState(prefillSaleId ?? '');
  const [adjTypeInput, setAdjTypeInput] = useState<AdjustmentType>('return');
  const [amountInput, setAmountInput] = useState('');
  const [reasonInput, setReasonInput] = useState('');

  // then take ?saleId off the URL so a refresh doesn't open it again
  useEffect(() => {
    if (!searchParams.has('saleId')) return;
    const next = new URLSearchParams(searchParams);
    next.delete('saleId');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  const adjustmentsQuery = useQuery({
    queryKey: ['shops', shop.shopId, 'adjustments', activeType, fromDate, toDate],
    queryFn: async () => {
      const res = await api.shops[':shopId'].adjustments.$get({
        param: { shopId: String(shop.shopId) },
        query: {
          ...(activeType !== 'all' ? { type: activeType } : {}),
          ...(fromDate ? { from: fromDate } : {}),
          ...(toDate ? { to: toDate } : {}),
        },
      });
      return readJsonOrThrow<AdjustmentsResponse>(res);
    },
  });

  const resetForm = () => {
    setSaleIdInput('');
    setAdjTypeInput('return');
    setAmountInput('');
    setReasonInput('');
  };

  const createAdjustment = useMutation({
    mutationFn: async (payload: {
      saleId: number;
      type: AdjustmentType;
      amount: number;
      reason: string;
    }) => {
      const res = await api.shops[':shopId'].adjustments.$post({
        param: { shopId: String(shop.shopId) },
        json: payload,
      });
      return readJsonOrThrow<{ adjustmentId: number }>(res);
    },
    onSuccess: (created, vars) => {
      toast.success(
        `${typeMeta[vars.type].label} recorded · #${created.adjustmentId}`,
        {
          description: `৳${vars.amount.toLocaleString('en-IN')} applied to Sale #${vars.saleId}.`,
        },
      );
      setDialogOpen(false);
      resetForm();
      qc.invalidateQueries({ queryKey: ['shops', shop.shopId, 'adjustments'] });
    },
    onError: (e) => {
      toast.error(
        e instanceof ApiError && (e.status === 422 || e.status === 404)
          ? 'Adjustment refused'
          : 'Could not save adjustment',
        { description: errorMessage(e) },
      );
    },
  });

  const rows = useMemo(() => adjustmentsQuery.data?.rows ?? [], [adjustmentsQuery.data]);
  const totalCount = adjustmentsQuery.data?.total ?? 0;
  const sumAmount = adjustmentsQuery.data?.sumAmount ?? 0;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) =>
      [
        r.customerName,
        r.reason,
        r.approvedBy,
        `#${r.saleId}`,
        String(r.saleId),
        `#${r.adjustmentId}`,
      ].some((s) => s.toLowerCase().includes(q)),
    );
  }, [rows, search]);

  const parsedSaleId = Number(saleIdInput);
  const parsedAmount = Number(amountInput);
  const canSubmit =
    canCreateAdjustment &&
    Number.isInteger(parsedSaleId) &&
    parsedSaleId > 0 &&
    Number.isFinite(parsedAmount) &&
    parsedAmount > 0 &&
    reasonInput.trim().length > 0 &&
    !createAdjustment.isPending;

  const submitPayload = () => {
    if (!canSubmit) return;
    createAdjustment.mutate({
      saleId: parsedSaleId,
      type: adjTypeInput,
      amount: parsedAmount,
      reason: reasonInput.trim(),
    });
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit || adjTypeInput === 'write_off') return;
    submitPayload();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Adjustments & write-offs"
        description="The only way to fix a sale: return, discount, correction or write-off. Nothing is ever deleted."
        actions={
          canCreateAdjustment ? (
            <Button onClick={() => setDialogOpen(true)}>
              <Plus className="size-4" />
              New adjustment
            </Button>
          ) : undefined
        }
      />

      {!canCreateAdjustment && (
        <Card className="flex flex-row items-center gap-2.5 border-amber-500/40 bg-amber-500/5 px-4 py-3 text-xs text-muted-foreground">
          <ShieldAlert className="size-4 shrink-0 text-amber-600" />
          <span>
            Viewing in read-only mode. Only the shop owner or a manager can record adjustments or
            write-offs.
          </span>
        </Card>
      )}

      {/* Filter bar: type tabs + date range + search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          value={activeType}
          onValueChange={(v) => setActiveType(v as FilterTab)}
        >
          <TabsList>
            <TabsTrigger value="all">All</TabsTrigger>
            {ADJUSTMENT_TYPES.map((t) => (
              <TabsTrigger key={t} value={t}>
                {typeMeta[t].label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        <div className="flex flex-wrap items-center gap-2">
          <Input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            aria-label="From date"
            className="tabular h-9 w-36 text-xs"
          />
          <span className="text-xs text-muted-foreground">to</span>
          <Input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            aria-label="To date"
            className="tabular h-9 w-36 text-xs"
          />
          {(fromDate || toDate) && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setFromDate('');
                setToDate('');
              }}
            >
              Clear
            </Button>
          )}
          <div className="relative w-full sm:w-56">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search customer, sale #, reason…"
              className="h-9 pl-9"
            />
          </div>
        </div>
      </div>

      {/* Summary strip */}
      {!adjustmentsQuery.isPending && !adjustmentsQuery.isError && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Card className="px-4 py-3">
            <p className="text-xs text-muted-foreground">Matching adjustments</p>
            <p className="tabular mt-0.5 text-xl font-semibold">{totalCount}</p>
          </Card>
          <Card className="px-4 py-3">
            <p className="text-xs text-muted-foreground">Total adjusted amount</p>
            <Money value={sumAmount} className="mt-0.5 block text-xl font-semibold" />
          </Card>
        </div>
      )}

      {/* Adjustments table */}
      <Card className="gap-0 overflow-hidden p-0">
        {adjustmentsQuery.isPending ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : adjustmentsQuery.isError ? (
          <ErrorState
            error={adjustmentsQuery.error}
            onRetry={() => adjustmentsQuery.refetch()}
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={FileCheck2}
            title={
              search.trim() || activeType !== 'all' || fromDate || toDate
                ? 'No matching adjustments'
                : 'No adjustments recorded yet'
            }
            description={
              search.trim() || activeType !== 'all' || fromDate || toDate
                ? 'Try clearing your active filters.'
                : 'Returns, discounts, corrections and write-offs will appear here.'
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/40 text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 text-left font-medium">Type</th>
                  <th className="px-4 py-3 text-left font-medium">Customer &amp; sale</th>
                  <th className="px-4 py-3 text-left font-medium">Reason</th>
                  <th className="px-4 py-3 text-right font-medium">Amount</th>
                  <th className="px-4 py-3 text-left font-medium">Approved by</th>
                  <th className="px-4 py-3 text-left font-medium">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {filtered.map((row) => {
                  const meta = typeMeta[row.adjType];
                  const Icon = meta.icon;
                  return (
                    <tr key={row.adjustmentId} className="hover:bg-muted/30">
                      <td className="whitespace-nowrap px-4 py-3">
                        <Badge variant={meta.badgeVariant} className="gap-1">
                          <Icon className="size-3" />
                          {meta.label}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <Link
                          to={`/shop/${shop.shopId}/customers/${row.shopCustomerId}`}
                          className="inline-flex items-center gap-1 font-medium hover:underline"
                        >
                          {row.customerName}
                          <ArrowUpRight className="size-3 text-muted-foreground" />
                        </Link>
                        <div className="tabular text-xs text-muted-foreground">
                          Sale #{row.saleId} · Adj #{row.adjustmentId}
                        </div>
                      </td>
                      <td className="font-bangla max-w-md px-4 py-3 text-xs text-foreground/90">
                        {row.reason}
                      </td>
                      <td className="px-4 py-3 text-right font-medium">
                        <Money value={row.amount} />
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">
                        {row.approvedBy}
                      </td>
                      <td className="tabular whitespace-nowrap px-4 py-3 text-muted-foreground">
                        {formatDate(row.createdAt)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* New adjustment dialog */}
      <Dialog
        open={dialogOpen}
        onOpenChange={(open) => {
          setDialogOpen(open);
          if (!open) resetForm();
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New adjustment or write-off</DialogTitle>
            <DialogDescription>
              Reduce a sale’s remaining balance. The database checks that the amount does not
              exceed the sale’s unpaid balance.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleFormSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label>Adjustment type</Label>
              <div className="grid grid-cols-2 gap-2">
                {ADJUSTMENT_TYPES.map((t) => {
                  const meta = typeMeta[t];
                  const Icon = meta.icon;
                  const active = adjTypeInput === t;
                  return (
                    <Button
                      key={t}
                      type="button"
                      variant={
                        active
                          ? t === 'write_off'
                            ? 'destructive'
                            : 'default'
                          : 'outline'
                      }
                      className="justify-start"
                      onClick={() => setAdjTypeInput(t)}
                    >
                      <Icon className="size-4" />
                      {meta.label}
                    </Button>
                  );
                })}
              </div>
              <p className="text-xs text-muted-foreground">
                {typeMeta[adjTypeInput].description}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="adj-sale-id">Credit sale ID</Label>
                <Input
                  id="adj-sale-id"
                  type="number"
                  min="1"
                  step="1"
                  value={saleIdInput}
                  onChange={(e) => setSaleIdInput(e.target.value)}
                  placeholder="e.g. 1042"
                  className="tabular"
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="adj-amount">Amount (৳ ≤ sale balance)</Label>
                <Input
                  id="adj-amount"
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  placeholder="500"
                  className="tabular"
                  required
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="adj-reason">Reason</Label>
              <Textarea
                id="adj-reason"
                value={reasonInput}
                onChange={(e) => setReasonInput(e.target.value)}
                placeholder={
                  adjTypeInput === 'write_off'
                    ? 'Explain why this unpaid balance is being written off…'
                    : 'Explain why this adjustment is being applied…'
                }
                rows={3}
                maxLength={500}
                className="resize-none text-sm"
                required
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
                disabled={createAdjustment.isPending}
              >
                Cancel
              </Button>
              {adjTypeInput === 'write_off' ? (
                <ConfirmDialog
                  trigger={
                    <Button type="button" variant="destructive" disabled={!canSubmit}>
                      {createAdjustment.isPending && <Loader2 className="animate-spin" />}
                      Write off balance
                    </Button>
                  }
                  title="Confirm debt write-off"
                  description={`You are permanently writing off ৳${
                    Number.isFinite(parsedAmount) ? parsedAmount.toLocaleString('en-IN') : '0'
                  } on Sale #${saleIdInput}. Ledger entries are immutable and this will negatively impact the customer's cross-shop trust score.`}
                  confirmLabel="Confirm write-off"
                  onConfirm={submitPayload}
                />
              ) : (
                <Button type="submit" disabled={!canSubmit}>
                  {createAdjustment.isPending && <Loader2 className="animate-spin" />}
                  Save {typeMeta[adjTypeInput].label.toLowerCase()}
                </Button>
              )}
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}