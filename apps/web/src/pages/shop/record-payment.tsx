// take money from a customer. the procedure puts it on the oldest unpaid bills first (FIFO),
// so while you type the amount we ask the API which bills it would clear (preview, nothing saved).
// after saving we show the real split that came back (Q6)
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { CheckCircle2, Loader2, Phone, ReceiptText, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import {
  formatDate,
  formatDateTime,
  normalizePhone,
  PAYMENT_METHOD_LABEL,
  PAYMENT_METHODS,
  PHONE_REGEX,
  type PaymentMethod,
  type SaleStatus,
} from '@dokankhata/shared';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError, errorMessage } from '@/api/client';
import { useCustomerLookup } from '@/api/queries/customers';
import { usePaymentPreview, useRecordPayment } from '@/api/queries/payments';
import { useShopSettings } from '@/api/queries/settings';
import { CustomerRiskCard } from '@/components/app/customer-risk-card';
import { MethodBadge } from '@/components/app/ledger-sheets';
import { Money } from '@/components/app/money';
import { PageHeader } from '@/components/app/page-header';
import { ErrorState } from '@/components/app/states';
import { SaleStatusBadge } from '@/components/app/status-badge';
import { useDebounced } from '@/hooks/use-debounced';
import { useShop } from '@/lib/use-shop';
import { cn } from '@/lib/utils';

type Receipt = {
  name: string;
  payment: {
    paymentId: number;
    amount: number;
    method: string;
    trxRef: string | null;
    paidAt: string;
  };
  allocations: {
    saleId: number;
    soldAt: string;
    totalAmount: number;
    amount: number;
    status: string;
  }[];
};

export default function RecordPaymentPage() {
  const shop = useShop();
  const [params] = useSearchParams();
  const [phoneInput, setPhoneInput] = useState(params.get('phone') ?? '');
  const phone = normalizePhone(phoneInput);
  const lookup = useCustomerLookup(shop.shopId, phone);
  const account = lookup.data?.account ?? undefined;

  const [amountInput, setAmountInput] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [trxRef, setTrxRef] = useState('');
  const [receipt, setReceipt] = useState<Receipt | null>(null);

  const amount = Math.round((Number(amountInput) || 0) * 100) / 100;
  const debouncedAmount = useDebounced(amount, 300);
  const preview = usePaymentPreview(shop.shopId, account?.shopCustomerId, debouncedAmount);
  const pay = useRecordPayment(shop.shopId);
  // only the methods the shop takes (Settings > Payments). the DB refuses the others anyway
  const settings = useShopSettings(shop.shopId).data;
  const methods = PAYMENT_METHODS.filter(
    (m) =>
      !settings ||
      m === 'cash' ||
      (m === 'bkash' && settings.acceptBkash) ||
      (m === 'nagad' && settings.acceptNagad) ||
      (m === 'rocket' && settings.acceptRocket),
  );
  const walletNumber =
    method === 'bkash'
      ? settings?.bkashNumber
      : method === 'nagad'
        ? settings?.nagadNumber
        : method === 'rocket'
          ? settings?.rocketNumber
          : null;

  const payable = preview.data?.payable;
  const tooMuch = payable !== undefined && amount > payable + 0.001;
  const needsTrx = method !== 'cash';
  const canSubmit =
    !!account &&
    amount > 0 &&
    !tooMuch &&
    (!needsTrx || trxRef.trim().length > 0) &&
    !pay.isPending;

  const submit = async () => {
    if (!account || !lookup.data) return;
    try {
      const res = await pay.mutateAsync({
        shopCustomerId: account.shopCustomerId,
        amount,
        method,
        trxRef: needsTrx ? trxRef.trim() : undefined,
      });
      setReceipt({ name: lookup.data.fullName, ...res });
      toast.success(`Payment #${res.payment.paymentId} saved`, {
        description: `${lookup.data.fullName} paid ৳${res.payment.amount.toLocaleString('en-IN')}`,
      });
      setAmountInput('');
      setTrxRef('');
    } catch (e) {
      // 422/409 come from the DB (paying more than owed, a TrxID used before), show them as-is
      toast.error(
        e instanceof ApiError && (e.status === 422 || e.status === 409)
          ? 'The payment was refused'
          : 'Could not save the payment',
        { description: errorMessage(e) },
      );
    }
  };

  const startOver = () => {
    setReceipt(null);
    setPhoneInput('');
    setMethod('cash');
  };

  return (
    <div>
      <PageHeader
        title="Record payment"
        description="Take cash or a bKash, Nagad or Rocket payment. It always pays off the oldest bill first."
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_400px]">
        {/* ------------ left: who, how much, how ------------ */}
        <div className="min-w-0 space-y-6">
          <section className="space-y-3">
            <Label htmlFor="phone" className="text-sm font-medium">
              1 · Customer
            </Label>
            <div className="relative">
              <Phone className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="phone"
                value={phoneInput}
                onChange={(e) => {
                  setPhoneInput(e.target.value);
                  setReceipt(null);
                }}
                placeholder="Mobile number, e.g. 01712345678"
                inputMode="tel"
                autoFocus={!params.get('phone')}
                className="tabular h-11 pl-9 text-base"
              />
              {lookup.isFetching && (
                <Loader2 className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-muted-foreground" />
              )}
            </div>
            {phone.length >= 11 && !PHONE_REGEX.test(phone) && (
              <p className="text-xs text-destructive">
                That doesn’t look like a Bangladeshi mobile number.
              </p>
            )}
            {lookup.isError &&
              (lookup.error instanceof ApiError && lookup.error.status === 404 ? (
                <Card className="p-4 text-sm text-muted-foreground">
                  Nobody with this number is on DokanKhata.
                </Card>
              ) : (
                <ErrorState error={lookup.error} onRetry={() => lookup.refetch()} />
              ))}
            {lookup.data && !lookup.data.account && (
              <Card className="p-4 text-sm text-muted-foreground">
                {lookup.data.fullName} has no account at this shop, so there’s nothing to pay.
              </Card>
            )}
            {lookup.data?.account && <CustomerRiskCard data={lookup.data} shopId={shop.shopId} />}
          </section>

          {account && (
            <section className="space-y-4">
              <div className="flex items-baseline justify-between gap-3">
                <Label htmlFor="amount" className="text-sm font-medium">
                  2 · Amount
                </Label>
                {payable !== undefined && (
                  <span className="text-xs text-muted-foreground">
                    can pay up to <Money value={payable} exact />
                  </span>
                )}
              </div>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground">
                    ৳
                  </span>
                  <Input
                    id="amount"
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value.replace(/[^\d.]/g, ''))}
                    placeholder="0"
                    inputMode="decimal"
                    autoFocus
                    aria-invalid={tooMuch}
                    className="tabular h-11 pl-8 text-base"
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  className="h-11"
                  disabled={!payable}
                  onClick={() => setAmountInput(String(payable))}
                >
                  Pay all
                </Button>
              </div>
              {tooMuch && (
                <p className="text-xs text-destructive">
                  That’s more than they owe. The most they can pay now is{' '}
                  <Money value={payable!} exact />.
                </p>
              )}
              {payable === 0 && (
                <p className="text-xs text-muted-foreground">
                  Nothing to pay. Either they owe nothing or every unpaid bill is under dispute.
                </p>
              )}

              <div className="space-y-2">
                <Label className="text-sm font-medium">3 · Paid by</Label>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {methods.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMethod(m)}
                      aria-pressed={method === m}
                      className={cn(
                        'flex h-11 items-center justify-center rounded-lg border bg-card text-sm transition-colors hover:bg-accent/60',
                        method === m && 'border-primary bg-primary/5 ring-1 ring-primary',
                      )}
                    >
                      <MethodBadge method={m} />
                    </button>
                  ))}
                </div>
              </div>

              {needsTrx && (
                <div className="space-y-2">
                  <Label htmlFor="trx" className="text-sm font-medium">
                    {PAYMENT_METHOD_LABEL[method]} TrxID
                  </Label>
                  <Input
                    id="trx"
                    value={trxRef}
                    onChange={(e) => setTrxRef(e.target.value.toUpperCase())}
                    placeholder="From the customer’s SMS, e.g. 9GH7K2LQ1P"
                    className="tabular h-11 uppercase"
                    maxLength={40}
                  />
                  <p className="text-xs text-muted-foreground">
                    {walletNumber && (
                      <>
                        Customer sends to your {PAYMENT_METHOD_LABEL[method]} number{' '}
                        <span className="tabular font-medium text-foreground">{walletNumber}</span>
                        .{' '}
                      </>
                    )}
                    Each TrxID can only be used once, so the same payment can’t be entered twice.
                  </p>
                </div>
              )}

              <Button
                size="lg"
                className="h-11 w-full sm:w-auto"
                disabled={!canSubmit}
                onClick={submit}
              >
                {pay.isPending ? <Loader2 className="animate-spin" /> : <Wallet />}
                Save payment{amount > 0 && <> · ৳{amount.toLocaleString('en-IN')}</>}
              </Button>
            </section>
          )}
        </div>

        {/* ------------ right: preview, or the receipt after saving ------------ */}
        <aside className="min-w-0 lg:sticky lg:top-20 lg:self-start">
          {receipt ? (
            <ReceiptCard
              receipt={receipt}
              shopId={shop.shopId}
              note={settings?.receiptNote ?? null}
              onAnother={startOver}
            />
          ) : (
            <Card className="gap-0 p-0">
              <div className="border-b px-5 py-4">
                <h2 className="font-medium">Where the money goes</h2>
                <p className="text-xs text-muted-foreground">
                  Oldest bill first. Disputed bills are skipped.
                </p>
              </div>
              {!account ? (
                <p className="px-5 py-8 text-center text-sm text-muted-foreground">
                  Find the customer to see their unpaid bills.
                </p>
              ) : preview.isError ? (
                <div className="p-4">
                  <ErrorState error={preview.error} onRetry={() => preview.refetch()} />
                </div>
              ) : !preview.data ? (
                <div className="space-y-2 p-4">
                  <Skeleton className="h-12 w-full" />
                  <Skeleton className="h-12 w-full" />
                </div>
              ) : amount <= 0 ? (
                <p className="px-5 py-8 text-center text-sm text-muted-foreground">
                  Type an amount to see which bills it clears.
                </p>
              ) : (
                <ul className={cn('divide-y text-sm', preview.isFetching && 'opacity-60')}>
                  {preview.data.allocations.map((a) => (
                    <li
                      key={a.saleId}
                      className="flex items-center justify-between gap-3 px-5 py-3"
                    >
                      <span>
                        <span className="font-medium">Bill #{a.saleId}</span>
                        <span className="block text-xs text-muted-foreground">
                          {formatDate(a.soldAt)} · owes <Money value={a.balance} />
                        </span>
                      </span>
                      <span className="text-right">
                        <Money value={a.takes} className="font-medium" />
                        <span
                          className={cn(
                            'block text-xs',
                            a.clears ? 'text-success' : 'text-muted-foreground',
                          )}
                        >
                          {a.clears ? (
                            'fully paid'
                          ) : (
                            <>
                              <Money value={a.balance - a.takes} /> left
                            </>
                          )}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}
        </aside>
      </div>
    </div>
  );
}

function ReceiptCard({
  receipt,
  shopId,
  note,
  onAnother,
}: {
  receipt: Receipt;
  shopId: number;
  // Settings > Reminders & receipts
  note: string | null;
  onAnother: () => void;
}) {
  const { payment, allocations } = receipt;
  return (
    <Card className="gap-0 p-0">
      <div className="flex flex-col items-center gap-1 border-b px-5 py-6 text-center">
        <CheckCircle2 className="size-8 text-success" />
        <Money value={payment.amount} exact className="text-3xl font-semibold tracking-tight" />
        <p className="text-sm text-muted-foreground">
          from {receipt.name} · <MethodBadge method={payment.method} />
        </p>
        <p className="tabular text-xs text-muted-foreground">
          Payment #{payment.paymentId} · {formatDateTime(payment.paidAt)}
          {payment.trxRef && ` · TrxID ${payment.trxRef}`}
        </p>
      </div>
      <div className="px-5 pt-4 pb-1">
        <h3 className="text-sm font-medium">Bills it went to</h3>
      </div>
      <ul className="divide-y text-sm">
        {allocations.map((a) => (
          <li key={a.saleId} className="flex items-center justify-between gap-3 px-5 py-3">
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
          </li>
        ))}
      </ul>
      {note && (
        <p className="border-t border-dashed px-5 py-3 text-center text-sm text-muted-foreground">
          {note}
        </p>
      )}
      <div className="flex flex-wrap gap-2 border-t p-4">
        <Button onClick={onAnother}>
          <Wallet /> Record another
        </Button>
        <Button asChild variant="outline">
          <Link to={`/shop/${shopId}/payments`}>
            <ReceiptText /> Payment history
          </Link>
        </Button>
      </div>
    </Card>
  );
}
