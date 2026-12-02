// one bill: what I bought, what's paid and left, which payments cleared it, any returns or
// discounts, and its disputes. I can report a problem with it from here
import { Link, useNavigate, useParams } from 'react-router';
import { ArrowLeft, Printer, ShieldAlert, Store, Wallet } from 'lucide-react';
import { formatDate, formatDateTime, type SaleStatus } from '@dokankhata/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { usePortalBill } from '@/api/queries/portal';
import { MethodBadge } from '@/components/app/ledger-sheets';
import { Money } from '@/components/app/money';
import { DueLabel, StatusPillFor } from '@/components/app/portal-ui';
import { ErrorState } from '@/components/app/states';
import { SaleStatusBadge } from '@/components/app/status-badge';

const ADJ_LABEL: Record<string, string> = {
  return: 'Return',
  discount: 'Discount',
  correction: 'Correction',
  write_off: 'Written off',
};

export default function BillPage() {
  const { saleId } = useParams();
  const navigate = useNavigate();
  const q = usePortalBill(Number(saleId));

  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (q.isPending)
    return (
      <div className="max-w-3xl space-y-4">
        <Skeleton className="h-10 w-56" />
        <Skeleton className="h-40 rounded-xl" />
        <Skeleton className="h-64 rounded-xl" />
      </div>
    );

  const { sale: s, items, paidBy, adjustments, disputes, canDispute } = q.data;
  const settledPct =
    s.totalAmount > 0 ? (100 * (s.paidAmount + s.adjustedAmount)) / s.totalAmount : 100;

  return (
    <div className="max-w-3xl space-y-6">
      <button
        type="button"
        onClick={() => navigate(-1)}
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground print:hidden"
      >
        <ArrowLeft className="size-4" /> Back
      </button>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h1 className="flex flex-wrap items-center gap-2 text-2xl font-semibold tracking-tight">
            Bill #{s.saleId} <SaleStatusBadge status={s.status as SaleStatus} />
          </h1>
          <p className="text-sm text-muted-foreground">
            <Link
              to={`/me/shops/${s.shopCustomerId}`}
              className="inline-flex items-center gap-1 hover:text-foreground"
            >
              <Store className="size-3.5" /> {s.shopName}
            </Link>{' '}
            · {formatDateTime(s.soldAt)} · served by {s.soldBy}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          {s.balance > 0 && s.status !== 'disputed' && (
            <Button asChild>
              <Link to={`/me/pay?account=${s.shopCustomerId}`}>
                <Wallet /> Pay
              </Link>
            </Button>
          )}
          {canDispute && (
            <Button asChild variant="outline">
              <Link to={`/me/disputes/new?account=${s.shopCustomerId}&saleId=${s.saleId}`}>
                <ShieldAlert /> Something wrong?
              </Link>
            </Button>
          )}
          <Button variant="ghost" onClick={() => window.print()}>
            <Printer /> Print
          </Button>
        </div>
      </div>

      <Card className="gap-4 p-5">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div>
            <p className="text-xs text-muted-foreground">Bill total</p>
            <Money value={s.totalAmount} className="text-lg font-semibold" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Paid</p>
            <Money value={s.paidAmount} className="text-lg font-semibold text-success" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Returns & discounts</p>
            <Money value={s.adjustedAmount} className="text-lg font-semibold" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Left to pay</p>
            <Money value={s.balance} className="text-lg font-semibold" />
          </div>
        </div>
        <Progress value={settledPct} />
        <p className="text-xs text-muted-foreground">
          Due {formatDate(s.dueDate)}
          {s.balance > 0 && (
            <>
              {' · '}
              <DueLabel date={s.dueDate} />
            </>
          )}
          {s.note && ` · note: ${s.note}`}
        </p>
      </Card>

      <Card className="gap-0 p-0">
        <CardHeader className="pt-5">
          <CardTitle className="text-base">What you bought</CardTitle>
        </CardHeader>
        <CardContent className="divide-y p-0">
          {items.map((i) => (
            <div key={i.itemId} className="flex items-center gap-3 px-6 py-3 text-sm">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">
                  {i.name}
                  {i.banglaName && (
                    <span className="font-bangla ml-2 font-normal text-muted-foreground">
                      {i.banglaName}
                    </span>
                  )}
                </p>
                <p className="tabular text-xs text-muted-foreground">
                  {i.qty} {i.unit} × <Money value={i.unitPrice} />
                  {i.brand && i.brand !== 'Loose' && ` · ${i.brand}`}
                </p>
              </div>
              <Money value={i.lineTotal} className="font-medium" />
            </div>
          ))}
          <div className="flex justify-between px-6 py-3 text-sm font-semibold">
            <span>Total</span>
            <Money value={s.totalAmount} />
          </div>
        </CardContent>
      </Card>

      {(paidBy.length > 0 || adjustments.length > 0) && (
        <Card className="gap-0 p-0">
          <CardHeader className="pt-5">
            <CardTitle className="text-base">How it was settled</CardTitle>
          </CardHeader>
          <CardContent className="divide-y p-0">
            {paidBy.map((p) => (
              <Link
                key={`p${p.paymentId}`}
                to={`/me/payments?receipt=${p.paymentId}`}
                className="flex items-center gap-3 px-6 py-3 text-sm hover:bg-muted/50"
              >
                <MethodBadge method={p.method} />
                <span className="min-w-0 flex-1 text-muted-foreground">
                  {formatDateTime(p.paidAt)}
                  {p.trxRef && ` · ${p.trxRef}`}
                </span>
                <Money value={p.amount} className="font-medium text-success" />
              </Link>
            ))}
            {adjustments.map((a) => (
              <div key={`a${a.adjustmentId}`} className="flex items-center gap-3 px-6 py-3 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="font-medium">{ADJ_LABEL[a.adjType] ?? a.adjType}</span>
                  <span className="text-muted-foreground">
                    {' '}
                    · {a.reason} · {formatDate(a.createdAt)}
                  </span>
                </span>
                <Money value={a.amount} className="font-medium" />
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {disputes.length > 0 && (
        <Card className="gap-0 p-0">
          <CardHeader className="pt-5">
            <CardTitle className="text-base">Disputes</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 pb-5">
            {disputes.map((d) => (
              <div key={d.disputeId} className="rounded-lg border px-4 py-3 text-sm">
                <p className="flex flex-wrap items-center gap-2">
                  <StatusPillFor kind="dispute" status={d.status} />
                  <span className="text-xs text-muted-foreground">
                    raised {formatDateTime(d.raisedAt)}
                  </span>
                </p>
                <p className="mt-1">“{d.reason}”</p>
                {d.resolution && (
                  <p className="mt-1 text-muted-foreground">
                    Shop’s answer ({formatDate(d.resolvedAt)}): “{d.resolution}”
                  </p>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
