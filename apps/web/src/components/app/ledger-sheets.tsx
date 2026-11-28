// side panels for one bill or one payment. used by sales history, payment history and the
// customer ledger. clicking a payment inside a bill opens that payment and the other way
// round, so you can follow the money (that's Q6 on the payment side).
//
//   const sheets = useLedgerSheets();
//   <button onClick={() => sheets.openSale(12)}>...</button>
//   {sheets.element}
import { useState } from 'react';
import { CalendarPlus, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  daysFromToday,
  formatDate,
  formatDateTime,
  PAYMENT_METHOD_LABEL,
  type PaymentMethod,
  type SaleStatus,
} from '@dokankhata/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { errorMessage } from '@/api/client';
import { usePayment } from '@/api/queries/payments';
import { useExtendDueDate, useSale } from '@/api/queries/sales';
import { useShop } from '@/lib/use-shop';
import { Money } from './money';
import { ErrorState } from './states';
import { Pill, SaleStatusBadge } from './status-badge';

// small dot in the wallet's colour + the name. text stays in normal ink
const METHOD_DOT: Record<PaymentMethod, string> = {
  cash: 'var(--muted-foreground)',
  bkash: '#e2136e',
  nagad: '#f6921e',
  rocket: '#8c3494',
};
export function MethodBadge({ method }: { method: string }) {
  const m = method as PaymentMethod;
  return (
    <span className="inline-flex items-center gap-1.5 text-sm">
      <span
        className="size-2 rounded-full"
        style={{ background: METHOD_DOT[m] ?? 'var(--muted-foreground)' }}
      />
      {PAYMENT_METHOD_LABEL[m] ?? method}
    </span>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right">{children}</span>
    </div>
  );
}

function SaleBody({
  saleId,
  onOpenPayment,
}: {
  saleId: number;
  onOpenPayment: (id: number) => void;
}) {
  const shop = useShop();
  const q = useSale(shop.shopId, saleId);
  const extend = useExtendDueDate(shop.shopId, saleId);
  const [newDue, setNewDue] = useState('');

  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data)
    return (
      <div className="space-y-3 p-4">
        <Skeleton className="h-6 w-1/2" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );

  const { sale, items, allocations, adjustments, disputes } = q.data;
  const late = sale.balance > 0 ? -daysFromToday(sale.dueDate) : 0;

  const doExtend = async () => {
    try {
      await extend.mutateAsync(newDue);
      toast.success(`Bill #${sale.saleId} is now due ${formatDate(newDue)}`);
      setNewDue('');
    } catch (e) {
      toast.error('Could not change the due date', { description: errorMessage(e) });
    }
  };

  return (
    <div className="space-y-6 px-4 pb-8">
      <div className="space-y-1">
        <Row label="Customer">
          <span className="font-medium">{sale.customerName}</span>{' '}
          <span className="tabular text-muted-foreground">{sale.phone}</span>
        </Row>
        <Row label="Date">{formatDateTime(sale.soldAt)}</Row>
        <Row label="Given by">{sale.staffName}</Row>
        <Row label="Due">
          {formatDate(sale.dueDate)}
          {late > 0 && <span className="text-destructive"> · {late} days late</span>}
        </Row>
        {sale.note && <Row label="Note">{sale.note}</Row>}
      </div>

      <section>
        <h3 className="mb-2 text-sm font-medium">Items</h3>
        <ul className="divide-y rounded-lg border text-sm">
          {items.map((it) => (
            <li key={it.itemId} className="flex items-center justify-between gap-3 px-3 py-2">
              <div className="min-w-0">
                <p className="truncate font-medium">
                  {it.name}
                  {it.brand !== 'Loose' && (
                    <span className="font-normal text-muted-foreground"> · {it.brand}</span>
                  )}
                </p>
                <p className="text-xs text-muted-foreground">
                  <span className="tabular">{it.qty}</span> {it.unit} ×{' '}
                  <Money value={it.unitPrice} />
                </p>
              </div>
              <Money value={it.lineTotal} className="font-medium" />
            </li>
          ))}
        </ul>
        <div className="mt-3 space-y-0.5">
          <Row label="Bill total">
            <Money value={sale.totalAmount} exact />
          </Row>
          <Row label="Paid">
            <Money value={-sale.paidAmount} exact tone="muted" />
          </Row>
          {sale.adjustedAmount > 0 && (
            <Row label="Adjusted">
              <Money value={-sale.adjustedAmount} exact tone="muted" />
            </Row>
          )}
          <Separator className="my-1" />
          <Row label="Still owed">
            <Money value={sale.balance} exact tone="auto" className="font-semibold" />
          </Row>
        </div>
      </section>

      <section>
        <h3 className="mb-2 text-sm font-medium">Payments that went to this bill</h3>
        {allocations.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing paid yet.</p>
        ) : (
          <ul className="divide-y rounded-lg border text-sm">
            {allocations.map((a) => (
              <li key={a.paymentId}>
                <button
                  type="button"
                  onClick={() => onOpenPayment(a.paymentId)}
                  className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-accent/60"
                >
                  <span>
                    <span className="font-medium">Payment #{a.paymentId}</span>
                    <span className="block text-xs text-muted-foreground">
                      {formatDateTime(a.paidAt)} · <MethodBadge method={a.method} />
                    </span>
                  </span>
                  <Money value={a.amount} className="font-medium" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {adjustments.length > 0 && (
        <section>
          <h3 className="mb-2 text-sm font-medium">Adjustments</h3>
          <ul className="divide-y rounded-lg border text-sm">
            {adjustments.map((a) => (
              <li key={a.adjustmentId} className="flex items-start justify-between gap-3 px-3 py-2">
                <span>
                  <span className="font-medium capitalize">{a.adjType.replace('_', ' ')}</span>
                  <span className="block text-xs text-muted-foreground">
                    {a.reason} · {a.approvedBy}, {formatDate(a.createdAt)}
                  </span>
                </span>
                <Money value={-a.amount} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {disputes.length > 0 && (
        <section>
          <h3 className="mb-2 text-sm font-medium">Disputes</h3>
          <ul className="space-y-2 text-sm">
            {disputes.map((d) => (
              <li key={d.disputeId} className="rounded-lg border px-3 py-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">“{d.reason}”</span>
                  <Pill
                    t={d.status === 'open' ? 'amber' : d.status === 'accepted' ? 'green' : 'gray'}
                  >
                    {d.status}
                  </Pill>
                </div>
                <p className="text-xs text-muted-foreground">
                  Raised {formatDate(d.raisedAt)}
                  {d.resolution && ` · ${d.resolution}`}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {shop.isManager && sale.balance > 0 && (
        <section className="space-y-2 rounded-lg bg-muted/50 p-3">
          <h3 className="text-sm font-medium">Give more time</h3>
          <p className="text-xs text-muted-foreground">
            Due dates can only move later, never earlier.
          </p>
          <div className="flex gap-2">
            <Input
              type="date"
              value={newDue}
              min={sale.dueDate}
              onChange={(e) => setNewDue(e.target.value)}
              className="h-9"
            />
            <Button
              size="sm"
              className="h-9"
              disabled={!newDue || extend.isPending}
              onClick={doExtend}
            >
              {extend.isPending ? <Loader2 className="animate-spin" /> : <CalendarPlus />} Extend
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}

function PaymentBody({
  paymentId,
  onOpenSale,
}: {
  paymentId: number;
  onOpenSale: (id: number) => void;
}) {
  const shop = useShop();
  const q = usePayment(shop.shopId, paymentId);
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data)
    return (
      <div className="space-y-3 p-4">
        <Skeleton className="h-6 w-1/2" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  const { payment, allocations } = q.data;
  return (
    <div className="space-y-6 px-4 pb-8">
      <div className="rounded-xl border p-4 text-center">
        <Money value={payment.amount} exact className="text-3xl font-semibold tracking-tight" />
        <p className="mt-1 text-sm text-muted-foreground">
          <MethodBadge method={payment.method} />
          {payment.trxRef && <span className="tabular"> · TrxID {payment.trxRef}</span>}
        </p>
      </div>
      <div className="space-y-1">
        <Row label="Customer">
          <span className="font-medium">{payment.customerName}</span>{' '}
          <span className="tabular text-muted-foreground">{payment.phone}</span>
        </Row>
        <Row label="Paid">{formatDateTime(payment.paidAt)}</Row>
        <Row label="Received by">{payment.receivedBy}</Row>
        {payment.note && <Row label="Note">{payment.note}</Row>}
      </div>
      <section>
        <h3 className="mb-1 text-sm font-medium">Bills it cleared</h3>
        <p className="mb-2 text-xs text-muted-foreground">
          Payments always go to the oldest unpaid bill first.
        </p>
        <ul className="divide-y rounded-lg border text-sm">
          {allocations.map((a) => (
            <li key={a.saleId}>
              <button
                type="button"
                onClick={() => onOpenSale(a.saleId)}
                className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-accent/60"
              >
                <span>
                  <span className="font-medium">Bill #{a.saleId}</span>
                  <span className="block text-xs text-muted-foreground">
                    {formatDate(a.soldAt)} · bill of <Money value={a.totalAmount} />
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <SaleStatusBadge status={a.status as SaleStatus} />
                  <Money value={a.amount} className="font-medium" />
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

export function useLedgerSheets() {
  const [open, setOpen] = useState<{ kind: 'sale' | 'payment'; id: number } | null>(null);
  const openSale = (id: number) => setOpen({ kind: 'sale', id });
  const openPayment = (id: number) => setOpen({ kind: 'payment', id });

  const element = (
    <Sheet open={open !== null} onOpenChange={(v) => !v && setOpen(null)}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle>
            {open?.kind === 'payment' ? `Payment #${open.id}` : `Bill #${open?.id ?? ''}`}
          </SheetTitle>
          <SheetDescription>
            {open?.kind === 'payment' ? 'Money received' : 'Credit sale'}
          </SheetDescription>
        </SheetHeader>
        {open?.kind === 'sale' && <SaleBody saleId={open.id} onOpenPayment={openPayment} />}
        {open?.kind === 'payment' && <PaymentBody paymentId={open.id} onOpenSale={openSale} />}
      </SheetContent>
    </Sheet>
  );
  return { openSale, openPayment, element };
}
