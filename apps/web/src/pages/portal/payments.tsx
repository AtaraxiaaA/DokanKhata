// every payment I've made at every shop, with a receipt for each (which bills it cleared)
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ChevronRight, Printer, ReceiptText } from 'lucide-react';
import {
  formatDate,
  formatDateTime,
  PAYMENT_METHOD_LABEL,
  PAYMENT_METHODS,
  type PaymentMethod,
  type SaleStatus,
} from '@dokankhata/shared';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { usePortalHome, usePortalPayments, usePortalReceipt } from '@/api/queries/portal';
import { MethodBadge } from '@/components/app/ledger-sheets';
import { Money } from '@/components/app/money';
import { PageHeader } from '@/components/app/page-header';
import { Pager } from '@/components/app/pager';
import { EmptyState, ErrorState } from '@/components/app/states';
import { SaleStatusBadge } from '@/components/app/status-badge';

function ReceiptSheet({ paymentId, onClose }: { paymentId: number | null; onClose: () => void }) {
  const r = usePortalReceipt(paymentId);
  const d = r.data;
  return (
    <Sheet open={paymentId !== null} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle>Receipt #{paymentId}</SheetTitle>
          <SheetDescription>{d ? d.payment.shopName : 'Loading…'}</SheetDescription>
        </SheetHeader>
        {r.isError ? (
          <ErrorState error={r.error} />
        ) : !d ? (
          <div className="space-y-3 p-4">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-32 w-full" />
          </div>
        ) : (
          <div className="space-y-5 px-4 pb-6">
            <div className="rounded-xl border border-dashed p-5 text-center">
              <Money value={d.payment.amount} exact className="text-3xl font-semibold" />
              <p className="mt-1 text-sm text-muted-foreground">
                {PAYMENT_METHOD_LABEL[d.payment.method as PaymentMethod]} ·{' '}
                {formatDateTime(d.payment.paidAt)}
              </p>
              {d.payment.trxRef && (
                <p className="tabular text-xs text-muted-foreground">TrxID {d.payment.trxRef}</p>
              )}
              <p className="text-xs text-muted-foreground">Received by {d.payment.receivedBy}</p>
            </div>
            <div className="space-y-2">
              <p className="text-sm font-medium">Bills it cleared</p>
              {d.allocations.map((a) => (
                <Link
                  key={a.saleId}
                  to={`/me/bills/${a.saleId}`}
                  onClick={onClose}
                  className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5 text-sm hover:bg-muted/50"
                >
                  <span>
                    Bill #{a.saleId}
                    <span className="block text-xs text-muted-foreground">
                      {formatDate(a.soldAt)} · bill of <Money value={a.totalAmount} />
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    <SaleStatusBadge status={a.status as SaleStatus} />
                    <Money value={a.amount} className="font-medium" />
                  </span>
                </Link>
              ))}
            </div>
            {d.payment.receiptNote && (
              <p className="border-t border-dashed pt-3 text-center text-sm text-muted-foreground">
                {d.payment.receiptNote}
              </p>
            )}
            <Button variant="outline" className="w-full" onClick={() => window.print()}>
              <Printer /> Print receipt
            </Button>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

export default function PortalPaymentsPage() {
  const [params, setParams] = useSearchParams();
  const home = usePortalHome();
  const [shop, setShop] = useState('all');
  const [method, setMethod] = useState<PaymentMethod | 'all'>('all');
  const [offset, setOffset] = useState(0);
  const list = usePortalPayments({
    shopCustomerId: shop === 'all' ? undefined : Number(shop),
    method: method === 'all' ? undefined : method,
    offset,
  });
  const receipt = params.get('receipt');

  return (
    <div>
      <PageHeader
        title="Payments & receipts"
        description="Everything you've paid, at every shop. Tap one for its receipt."
      />
      <ReceiptSheet
        paymentId={receipt ? Number(receipt) : null}
        onClose={() => setParams({}, { replace: true })}
      />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row">
        <Select
          value={shop}
          onValueChange={(v) => {
            setShop(v);
            setOffset(0);
          }}
        >
          <SelectTrigger className="w-full sm:w-64">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All shops</SelectItem>
            {(home.data?.accounts ?? []).map((a) => (
              <SelectItem key={a.shopCustomerId} value={String(a.shopCustomerId)}>
                {a.shopName}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={method}
          onValueChange={(v) => {
            setMethod(v as PaymentMethod | 'all');
            setOffset(0);
          }}
        >
          <SelectTrigger className="w-full sm:w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Any method</SelectItem>
            {PAYMENT_METHODS.map((m) => (
              <SelectItem key={m} value={m}>
                {PAYMENT_METHOD_LABEL[m]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {list.data && (
          <p className="text-sm text-muted-foreground sm:ml-auto sm:self-center">
            {list.data.total} payments ·{' '}
            <Money value={list.data.sumAmount} className="font-medium text-foreground" />
          </p>
        )}
      </div>

      {list.isError ? (
        <ErrorState error={list.error} onRetry={() => list.refetch()} />
      ) : list.isPending ? (
        <Skeleton className="h-80 w-full rounded-xl" />
      ) : list.data.rows.length === 0 ? (
        <Card>
          <EmptyState icon={ReceiptText} title="No payments here" />
        </Card>
      ) : (
        <Card className="gap-0 divide-y p-0">
          {list.data.rows.map((p) => (
            <button
              key={p.paymentId}
              type="button"
              onClick={() => setParams({ receipt: String(p.paymentId) })}
              className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-muted/50"
            >
              <MethodBadge method={p.method} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{p.shopName}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {formatDateTime(p.paidAt)} · cleared {p.bills} bill{p.bills === 1 ? '' : 's'}
                  {p.trxRef && ` · ${p.trxRef}`}
                </span>
              </span>
              <Money value={p.amount} className="text-sm font-medium text-success" />
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
            </button>
          ))}
        </Card>
      )}
      <Pager offset={offset} pageSize={30} total={list.data?.total ?? 0} onChange={setOffset} />
    </div>
  );
}
