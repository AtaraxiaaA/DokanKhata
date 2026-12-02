import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  FileWarning,
  Loader2,
  Phone,
  Plus,
  Search,
  ShieldAlert,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  DISPUTE_STATUSES,
  formatDate,
  type DisputeStatus,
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
import { Money } from '@/components/app/money';
import { PageHeader } from '@/components/app/page-header';
import { EmptyState, ErrorState } from '@/components/app/states';
import { useShop } from '@/lib/use-shop';
import { cn } from '@/lib/utils';

interface DisputeRow {
  disputeId: number;
  saleId: number;
  reason: string;
  status: DisputeStatus;
  resolution: string | null;
  raisedAt: string;
  resolvedAt: string | null;
  resolvedBy: string | null;
  customerName: string;
  phone: string;
  shopCustomerId: number;
  saleTotal: number;
  soldAt: string;
  staffName: string;
}

type FilterTab = 'all' | DisputeStatus;
type ResolutionChoice = Exclude<DisputeStatus, 'open'>;

const statusMeta: Record<
  DisputeStatus,
  {
    label: string;
    badgeVariant: 'default' | 'secondary' | 'destructive' | 'outline';
    icon: typeof Clock;
  }
> = {
  open: { label: 'Open', badgeVariant: 'destructive', icon: AlertTriangle },
  accepted: { label: 'Accepted', badgeVariant: 'default', icon: CheckCircle2 },
  rejected: { label: 'Rejected', badgeVariant: 'secondary', icon: XCircle },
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

export default function DisputesPage() {
  const shop = useShop();
  const qc = useQueryClient();

  // Matches requireShopAccess({ manager: true }) -> owner or manager
  const canResolve = shop.role === 'owner' || shop.role === 'manager';

  const [activeTab, setActiveTab] = useState<FilterTab>('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(null);

  // Resolution panel state (right card)
  const [decision, setDecision] = useState<ResolutionChoice>('accepted');
  const [resolutionNote, setResolutionNote] = useState('');

  // Record dispute modal state (POST /)
  const [createOpen, setCreateOpen] = useState(false);
  const [saleIdInput, setSaleIdInput] = useState('');
  const [reasonInput, setReasonInput] = useState('');

  const disputesQuery = useQuery({
    queryKey: ['shops', shop.shopId, 'disputes', activeTab],
    queryFn: async () => {
      const res = await api.shops[':shopId'].disputes.$get({
        param: { shopId: String(shop.shopId) },
        query: activeTab === 'all' ? {} : { status: activeTab },
      });
      return readJsonOrThrow<DisputeRow[]>(res);
    },
  });

  const createDispute = useMutation({
    mutationFn: async (payload: { saleId: number; reason: string }) => {
      const res = await api.shops[':shopId'].disputes.$post({
        param: { shopId: String(shop.shopId) },
        json: payload,
      });
      return readJsonOrThrow<{ disputeId: number }>(res);
    },
    onSuccess: (created, vars) => {
      toast.success(`Dispute recorded · #${created.disputeId}`, {
        description: `Sale #${vars.saleId} is now marked disputed and paused from FIFO payments.`,
      });
      setCreateOpen(false);
      setSaleIdInput('');
      setReasonInput('');
      setSelectedId(created.disputeId);
      qc.invalidateQueries({ queryKey: ['shops', shop.shopId, 'disputes'] });
    },
    onError: (e) => {
      toast.error(
        e instanceof ApiError && (e.status === 422 || e.status === 404)
          ? 'Could not record dispute'
          : 'Failed to save dispute',
        { description: errorMessage(e) },
      );
    },
  });

  const resolveDispute = useMutation({
    mutationFn: async ({
      disputeId,
      status,
      resolution,
    }: {
      disputeId: number;
      status: ResolutionChoice;
      resolution: string;
    }) => {
      const res = await api.shops[':shopId'].disputes[':disputeId'].$patch({
        param: {
          shopId: String(shop.shopId),
          disputeId: String(disputeId),
        },
        json: { status, resolution },
      });
      return readJsonOrThrow<{ ok: boolean; saleId: number }>(res);
    },
    onSuccess: (result, vars) => {
      toast.success(
        vars.status === 'accepted'
          ? `Dispute accepted · Sale #${result.saleId}`
          : `Dispute rejected · Sale #${result.saleId}`,
        {
          description:
            vars.status === 'accepted'
              ? 'If the sale amount needs to be reduced or waived, record an adjustment now.'
              : 'The sale can now be cleared normally by customer payments.',
        },
      );
      setResolutionNote('');
      qc.invalidateQueries({ queryKey: ['shops', shop.shopId, 'disputes'] });
    },
    onError: (e) => {
      toast.error(
        e instanceof ApiError && e.status === 422
          ? 'Could not resolve dispute'
          : 'Failed to update dispute',
        { description: errorMessage(e) },
      );
    },
  });

  const list = useMemo(() => disputesQuery.data ?? [], [disputesQuery.data]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter((d) =>
      [
        d.customerName,
        d.phone,
        d.reason,
        d.staffName,
        `#${d.saleId}`,
        String(d.saleId),
      ].some((s) => s.toLowerCase().includes(q)),
    );
  }, [list, search]);

  const selectedDispute = useMemo(() => {
    if (filtered.length === 0) return null;
    return filtered.find((d) => d.disputeId === selectedId) ?? filtered[0];
  }, [filtered, selectedId]);

  // Reset resolution form when switching to a different dispute
  // (done while rendering, the way the React docs suggest, instead of in an effect)
  const [formForId, setFormForId] = useState(selectedDispute?.disputeId);
  if (formForId !== selectedDispute?.disputeId) {
    setFormForId(selectedDispute?.disputeId);
    setDecision('accepted');
    setResolutionNote('');
  }

  const parsedSaleId = Number(saleIdInput);
  const canCreate =
    Number.isInteger(parsedSaleId) &&
    parsedSaleId > 0 &&
    reasonInput.trim().length > 0 &&
    !createDispute.isPending;

  const canSubmitResolution =
    canResolve &&
    selectedDispute?.status === 'open' &&
    resolutionNote.trim().length > 0 &&
    !resolveDispute.isPending;

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canCreate) return;
    createDispute.mutate({
      saleId: parsedSaleId,
      reason: reasonInput.trim(),
    });
  };

  const handleResolveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDispute || !canSubmitResolution) return;
    resolveDispute.mutate({
      disputeId: selectedDispute.disputeId,
      status: decision,
      resolution: resolutionNote.trim(),
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Disputes"
        description="Customers contesting a sale. While open, the sale is skipped by FIFO payments."
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="size-4" />
            Record dispute
          </Button>
        }
      />

      {/* Filter bar: All (open first) / Open / Accepted / Rejected + search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          value={activeTab}
          onValueChange={(v) => {
            setActiveTab(v as FilterTab);
            setSelectedId(null);
          }}
        >
          <TabsList>
            <TabsTrigger value="all">All (open first)</TabsTrigger>
            {DISPUTE_STATUSES.map((st) => (
              <TabsTrigger key={st} value={st}>
                {statusMeta[st].label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        <div className="relative w-full max-w-64">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customer, sale #, reason…"
            className="h-9 pl-9"
          />
        </div>
      </div>

      {/* Main split layout matching new-sale.tsx */}
      {disputesQuery.isPending ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_400px]">
          <Card className="space-y-2 p-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-16 w-full" />
            ))}
          </Card>
          <Card className="space-y-3 p-5">
            <Skeleton className="h-6 w-1/2" />
            <Skeleton className="h-28 w-full" />
            <Skeleton className="h-24 w-full" />
          </Card>
        </div>
      ) : disputesQuery.isError ? (
        <ErrorState error={disputesQuery.error} onRetry={() => disputesQuery.refetch()} />
      ) : filtered.length === 0 ? (
        <Card className="p-0">
          <EmptyState
            icon={FileWarning}
            title={
              search.trim()
                ? 'No matching disputes'
                : activeTab === 'all'
                  ? 'No disputes recorded'
                  : `No ${statusMeta[activeTab].label.toLowerCase()} disputes`
            }
            description={
              search.trim()
                ? 'Try clearing your search filter.'
                : 'When a customer contests a credit sale, it will appear here.'
            }
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_400px]">
          {/* ------------ left: disputes list (open sorted first by API) ------------ */}
          <div className="min-w-0">
            <Card className="gap-0 overflow-hidden p-0">
              <ul className="divide-y">
                {filtered.map((row) => {
                  const meta = statusMeta[row.status];
                  const Icon = meta.icon;
                  const isSelected = selectedDispute?.disputeId === row.disputeId;

                  return (
                    <li key={row.disputeId}>
                      <button
                        type="button"
                        onClick={() => setSelectedId(row.disputeId)}
                        className={cn(
                          'flex w-full items-start justify-between gap-4 px-4 py-3.5 text-left transition-colors hover:bg-accent/60',
                          isSelected && 'bg-accent/50',
                        )}
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate text-sm font-medium">
                              {row.customerName}
                            </span>
                            <span className="tabular text-xs text-muted-foreground">
                              {row.phone}
                            </span>
                            <Badge variant="outline" className="tabular text-xs">
                              Sale #{row.saleId} · <Money value={row.saleTotal} />
                            </Badge>
                          </div>

                          <p className="font-bangla line-clamp-2 text-xs text-foreground/90">
                            {row.reason}
                          </p>

                          <p className="tabular text-xs text-muted-foreground">
                            Raised {formatDate(row.raisedAt)} · Sold {formatDate(row.soldAt)} by{' '}
                            {row.staffName}
                          </p>
                        </div>

                        <Badge variant={meta.badgeVariant} className="shrink-0 gap-1">
                          <Icon className="size-3" />
                          {meta.label}
                        </Badge>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </Card>
          </div>

          {/* ------------ right: sticky dispute detail & resolution card ------------ */}
          {selectedDispute && (
            <aside className="lg:sticky lg:top-20 lg:self-start">
              <Card className="gap-0 p-0">
                <div className="flex items-center justify-between border-b px-5 py-4">
                  <h2 className="flex items-center gap-2 font-medium">
                    <FileWarning className="size-4" /> Dispute #{selectedDispute.disputeId}
                  </h2>
                  <Badge variant={statusMeta[selectedDispute.status].badgeVariant}>
                    {statusMeta[selectedDispute.status].label}
                  </Badge>
                </div>

                <div className="space-y-4 px-5 py-4">
                  {/* Customer + sale summary */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-medium">{selectedDispute.customerName}</p>
                      <Link
                        to={`/shop/${shop.shopId}/customers/${selectedDispute.shopCustomerId}`}
                        className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                      >
                        Ledger <ArrowUpRight className="size-3" />
                      </Link>
                    </div>
                    <p className="tabular flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Phone className="size-3" />
                      {selectedDispute.phone}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-3 rounded-lg border bg-muted/30 p-3 text-xs">
                    <div>
                      <span className="text-muted-foreground">Disputed sale</span>
                      <p className="tabular mt-0.5 font-medium">
                        #{selectedDispute.saleId} · <Money value={selectedDispute.saleTotal} />
                      </p>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Recorded by</span>
                      <p className="mt-0.5 truncate font-medium">{selectedDispute.staffName}</p>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Sale date</span>
                      <p className="tabular mt-0.5 font-medium">
                        {formatDate(selectedDispute.soldAt)}
                      </p>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Dispute raised</span>
                      <p className="tabular mt-0.5 font-medium">
                        {formatDate(selectedDispute.raisedAt)}
                      </p>
                    </div>
                  </div>

                  {/* Customer reason */}
                  <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">Customer reason</Label>
                    <div className="font-bangla rounded-lg border bg-muted/40 p-3 text-sm leading-relaxed whitespace-pre-wrap">
                      {selectedDispute.reason}
                    </div>
                  </div>

                  {/* Open -> resolution form (manager/owner only) OR resolved summary */}
                  {selectedDispute.status === 'open' ? (
                    canResolve ? (
                      <form onSubmit={handleResolveSubmit} className="space-y-3 border-t pt-4">
                        <div className="space-y-1.5">
                          <Label className="text-xs font-medium">Resolution decision</Label>
                          <div className="grid grid-cols-2 gap-2">
                            <Button
                              type="button"
                              variant={decision === 'accepted' ? 'default' : 'outline'}
                              className="justify-start"
                              onClick={() => setDecision('accepted')}
                            >
                              <CheckCircle2 className="size-4" />
                              Accept
                            </Button>
                            <Button
                              type="button"
                              variant={decision === 'rejected' ? 'destructive' : 'outline'}
                              className="justify-start"
                              onClick={() => setDecision('rejected')}
                            >
                              <XCircle className="size-4" />
                              Reject
                            </Button>
                          </div>
                          <p className="text-xs text-muted-foreground">
                            {decision === 'accepted'
                              ? 'Customer is right. After accepting, add an adjustment if the balance needs to be reduced.'
                              : 'Sale stands as recorded. Future payments will apply to this sale normally.'}
                          </p>
                        </div>

                        <div className="space-y-1.5">
                          <Label htmlFor="resolution-note" className="text-xs font-medium">
                            Resolution note
                          </Label>
                          <Textarea
                            id="resolution-note"
                            value={resolutionNote}
                            onChange={(e) => setResolutionNote(e.target.value)}
                            placeholder={
                              decision === 'accepted'
                                ? 'e.g. Verified wrong quantity billed; issuing return adjustment.'
                                : 'e.g. Checked receipt with customer; items were delivered.'
                            }
                            rows={3}
                            maxLength={500}
                            className="resize-none text-sm"
                            required
                          />
                        </div>

                        <Button
                          type="submit"
                          className="h-10 w-full"
                          disabled={!canSubmitResolution}
                        >
                          {resolveDispute.isPending && <Loader2 className="animate-spin" />}
                          {decision === 'accepted' ? 'Accept dispute' : 'Reject dispute'}
                        </Button>
                      </form>
                    ) : (
                      <div className="flex items-start gap-2.5 rounded-lg border bg-muted/40 p-3 text-xs text-muted-foreground">
                        <ShieldAlert className="mt-0.5 size-4 shrink-0 text-amber-600" />
                        <span>
                          Only the shop owner or a manager can accept or reject open disputes.
                        </span>
                      </div>
                    )
                  ) : (
                    <div className="space-y-2 border-t pt-4">
                      <div className="flex items-center gap-1.5 text-xs font-medium">
                        <UserCheck className="size-3.5 text-muted-foreground" />
                        <span>
                          Resolved by {selectedDispute.resolvedBy ?? 'Manager'}
                          {selectedDispute.resolvedAt &&
                            ` · ${formatDate(selectedDispute.resolvedAt)}`}
                        </span>
                      </div>
                      {selectedDispute.resolution && (
                        <div className="font-bangla rounded-lg border bg-muted/40 p-3 text-sm whitespace-pre-wrap">
                          {selectedDispute.resolution}
                        </div>
                      )}
                      {selectedDispute.status === 'accepted' && (
                        <Button asChild variant="outline" size="sm" className="w-full">
                          <Link
                            to={`/shop/${shop.shopId}/adjustments?saleId=${selectedDispute.saleId}`}
                          >
                            Record adjustment for Sale #{selectedDispute.saleId}
                            <ArrowUpRight className="size-3.5" />
                          </Link>
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              </Card>
            </aside>
          )}
        </div>
      )}

      {/* Record new dispute dialog (POST /api/shops/:shopId/disputes) */}
      <Dialog
        open={createOpen}
        onOpenChange={(open) => {
          setCreateOpen(open);
          if (!open) {
            setSaleIdInput('');
            setReasonInput('');
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record customer dispute</DialogTitle>
            <DialogDescription>
              Log a dispute against a credit sale. The sale will be paused from automatic FIFO
              payment allocation until resolved.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="dispute-sale-id">Credit sale ID</Label>
              <Input
                id="dispute-sale-id"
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
              <Label htmlFor="dispute-reason">Customer reason</Label>
              <Textarea
                id="dispute-reason"
                value={reasonInput}
                onChange={(e) => setReasonInput(e.target.value)}
                placeholder="Describe what the customer is contesting (wrong quantity, returned item, price mismatch…)"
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
                onClick={() => setCreateOpen(false)}
                disabled={createDispute.isPending}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={!canCreate}>
                {createDispute.isPending && <Loader2 className="animate-spin" />}
                Record dispute
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}