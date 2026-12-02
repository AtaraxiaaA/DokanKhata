// pay my baki by bKash / Nagad / Rocket. PROTOTYPE: there's no real gateway, the wallet
// screens are pretend and the server makes up a TrxID. the payment itself is real though:
// sp_record_payment clears my oldest bills first, and the shop sees it straight away.
// only the wallets the shop takes are offered (the database refuses the others anyway)
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  ArrowLeft,
  CheckCircle2,
  Loader2,
  Lock,
  ReceiptText,
  ShieldCheck,
  Smartphone,
  Store,
  Wallet,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  formatDate,
  normalizePhone,
  PAYMENT_METHOD_LABEL,
  PHONE_REGEX,
  type SaleStatus,
} from '@dokankhata/shared';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { errorMessage } from '@/api/client';
import { usePortalHome, usePortalPay } from '@/api/queries/portal';
import { useAuth } from '@/auth/auth';
import { Money } from '@/components/app/money';
import { PageHeader } from '@/components/app/page-header';
import { EmptyState, ErrorState } from '@/components/app/states';
import { SaleStatusBadge } from '@/components/app/status-badge';
import { cn } from '@/lib/utils';

type Wallet = 'bkash' | 'nagad' | 'rocket';
type Step = 'choose' | 'wallet' | 'code' | 'pin' | 'done';
type Result = Awaited<ReturnType<ReturnType<typeof usePortalPay>['mutateAsync']>>;

function Choice({
  active,
  onClick,
  children,
  disabled,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      className={cn(
        'w-full rounded-xl border bg-card px-4 py-3 text-left transition-colors hover:bg-accent/60 disabled:cursor-not-allowed disabled:opacity-50',
        active && 'border-primary bg-primary/5 ring-1 ring-primary',
      )}
    >
      {children}
    </button>
  );
}

export default function PayPage() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const home = usePortalHome();
  const pay = usePortalPay();

  const [accountId, setAccountId] = useState<number | null>(Number(params.get('account')) || null);
  const [amountInput, setAmountInput] = useState('');
  const [method, setMethod] = useState<Wallet | null>(null);
  const [step, setStep] = useState<Step>('choose');
  const [walletNo, setWalletNo] = useState(user?.phone ?? '');
  const [code, setCode] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  if (home.isError) return <ErrorState error={home.error} onRetry={() => home.refetch()} />;
  if (home.isPending)
    return (
      <div className="max-w-2xl space-y-4">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-64 rounded-xl" />
      </div>
    );

  const payable = home.data.accounts.filter((a) => a.balance > 0);
  const acct = payable.find((a) => a.shopCustomerId === accountId) ?? null;
  const wallets = acct
    ? (
        [
          ['bkash', acct.acceptBkash, acct.bkashNumber],
          ['nagad', acct.acceptNagad, acct.nagadNumber],
          ['rocket', acct.acceptRocket, acct.rocketNumber],
        ] as const
      ).filter(([, on]) => on)
    : [];
  const amount = Math.round((Number(amountInput) || 0) * 100) / 100;
  const amountOk = !!acct && amount > 0 && amount <= acct.balance;
  const ready = amountOk && !!method && acct?.shopStatus === 'active';

  const startOver = () => {
    setStep('choose');
    setAmountInput('');
    setMethod(null);
    setCode('');
    setPin('');
    setError(null);
    setResult(null);
  };

  const confirm = async () => {
    if (!acct || !method) return;
    setError(null);
    try {
      const r = await pay.mutateAsync({ shopCustomerId: acct.shopCustomerId, amount, method });
      setResult(r);
      setStep('done');
      toast.success('Payment done', { description: `${acct.shopName} can see it now.` });
    } catch (e) {
      setError(errorMessage(e));
      setStep('choose');
    }
  };

  // ---------------------------------------------------------------- receipt
  if (step === 'done' && result && acct)
    return (
      <div className="max-w-xl space-y-6">
        <Card className="gap-0 p-0">
          <div className="flex flex-col items-center gap-1 border-b px-5 py-8 text-center">
            <CheckCircle2 className="size-10 text-success" />
            <Money value={result.amount} exact className="text-3xl font-semibold tracking-tight" />
            <p className="text-sm text-muted-foreground">
              paid to {acct.shopName} by {PAYMENT_METHOD_LABEL[result.method]}
            </p>
            <p className="tabular text-xs text-muted-foreground">TrxID {result.trxRef}</p>
          </div>
          <div className="px-5 pt-4 pb-1">
            <p className="text-sm font-medium">Bills this cleared (oldest first)</p>
          </div>
          <ul className="divide-y text-sm">
            {result.allocations.map((a) => (
              <li key={a.saleId} className="flex items-center justify-between gap-3 px-5 py-3">
                <Link to={`/me/bills/${a.saleId}`} className="hover:underline">
                  Bill #{a.saleId}
                  <span className="block text-xs text-muted-foreground">
                    {formatDate(a.soldAt)}
                  </span>
                </Link>
                <span className="flex items-center gap-2">
                  <SaleStatusBadge status={a.status as SaleStatus} />
                  <Money value={a.amount} className="font-medium" />
                </span>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2 border-t p-4">
            <Button asChild>
              <Link to={`/me/payments?receipt=${result.paymentId}`}>
                <ReceiptText /> Full receipt
              </Link>
            </Button>
            <Button variant="outline" onClick={startOver}>
              Pay another
            </Button>
          </div>
        </Card>
      </div>
    );

  // ---------------------------------------------------------------- pretend wallet
  if (step !== 'choose' && acct && method) {
    const label = PAYMENT_METHOD_LABEL[method];
    return (
      <div className="mx-auto max-w-sm space-y-4">
        <button
          type="button"
          onClick={() => setStep('choose')}
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" /> Change amount or wallet
        </button>
        <Card className="gap-0 overflow-hidden p-0">
          <div className="bg-primary px-5 py-4 text-primary-foreground">
            <p className="flex items-center gap-2 text-sm font-medium">
              <Smartphone className="size-4" /> {label} payment
            </p>
            <p className="mt-2 text-2xl font-semibold">
              <Money value={amount} exact />
            </p>
            <p className="text-xs text-primary-foreground/80">to {acct.shopName}</p>
          </div>
          <div className="space-y-4 p-5">
            {step === 'wallet' && (
              <>
                <div className="space-y-2">
                  <Label htmlFor="w-no">Your {label} number</Label>
                  <Input
                    id="w-no"
                    autoFocus
                    inputMode="tel"
                    className="tabular"
                    value={walletNo}
                    onChange={(e) => setWalletNo(e.target.value)}
                  />
                </div>
                <Button
                  className="w-full"
                  disabled={!PHONE_REGEX.test(normalizePhone(walletNo))}
                  onClick={() => setStep('code')}
                >
                  Next
                </Button>
              </>
            )}
            {step === 'code' && (
              <>
                <p className="rounded-lg border border-dashed px-3 py-2 text-xs text-muted-foreground">
                  Prototype: no SMS. The code is{' '}
                  <span className="tabular font-semibold text-foreground">123456</span>.
                </p>
                <div className="space-y-2">
                  <Label htmlFor="w-code">Code sent to {normalizePhone(walletNo)}</Label>
                  <Input
                    id="w-code"
                    autoFocus
                    inputMode="numeric"
                    maxLength={6}
                    className="tabular text-lg tracking-[0.4em]"
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                  />
                </div>
                <Button
                  className="w-full"
                  disabled={code !== '123456'}
                  onClick={() => setStep('pin')}
                >
                  Next
                </Button>
              </>
            )}
            {step === 'pin' && (
              <>
                <div className="space-y-2">
                  <Label htmlFor="w-pin" className="flex items-center gap-1.5">
                    <Lock className="size-3.5" /> {label} PIN
                  </Label>
                  <Input
                    id="w-pin"
                    autoFocus
                    type="password"
                    inputMode="numeric"
                    maxLength={5}
                    className="tabular text-lg tracking-[0.4em]"
                    value={pin}
                    onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                  />
                  <p className="text-xs text-muted-foreground">
                    Any 4 or 5 digits. Nothing is checked.
                  </p>
                </div>
                <Button
                  className="w-full"
                  disabled={pin.length < 4 || pay.isPending}
                  onClick={confirm}
                >
                  {pay.isPending ? <Loader2 className="animate-spin" /> : <ShieldCheck />} Confirm
                  and pay
                </Button>
              </>
            )}
          </div>
        </Card>
        <p className="text-center text-xs text-muted-foreground">
          Prototype only: no real money moves, but the shop's khata is updated.
        </p>
      </div>
    );
  }

  // ---------------------------------------------------------------- choose shop, amount, wallet
  return (
    <div className="max-w-2xl">
      <PageHeader
        title="Pay your baki"
        description="Pay any shop from your phone. Your oldest bills are cleared first."
      />
      {payable.length === 0 ? (
        <Card>
          <EmptyState
            icon={CheckCircle2}
            title="You don't owe anything"
            description="Nothing to pay right now."
          />
        </Card>
      ) : (
        <div className="space-y-6">
          <section className="space-y-2">
            <p className="text-sm font-medium">1 · Which shop?</p>
            <div className="space-y-2">
              {payable.map((a) => (
                <Choice
                  key={a.shopCustomerId}
                  active={a.shopCustomerId === accountId}
                  onClick={() => {
                    setAccountId(a.shopCustomerId);
                    setMethod(null);
                    setAmountInput('');
                    setError(null);
                  }}
                >
                  <span className="flex items-center gap-3">
                    <Store className="size-4 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{a.shopName}</span>
                      <span className="block text-xs text-muted-foreground">
                        {a.overdueAmount > 0 ? (
                          <span className="text-destructive">
                            <Money value={a.overdueAmount} /> late
                          </span>
                        ) : (
                          'nothing late'
                        )}
                      </span>
                    </span>
                    <Money value={a.balance} className="font-semibold" />
                  </span>
                </Choice>
              ))}
            </div>
          </section>

          {acct && (
            <>
              {acct.shopStatus !== 'active' && (
                <p className="rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm">
                  {acct.shopName} isn't taking payments in the app right now. Pay at the counter.
                </p>
              )}
              <section className="space-y-2">
                <p className="text-sm font-medium">2 · How much?</p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setAmountInput(String(acct.balance))}
                  >
                    Everything · <Money value={acct.balance} />
                  </Button>
                  {acct.overdueAmount > 0 && acct.overdueAmount < acct.balance && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setAmountInput(String(acct.overdueAmount))}
                    >
                      Late only · <Money value={acct.overdueAmount} />
                    </Button>
                  )}
                </div>
                <Input
                  inputMode="decimal"
                  placeholder="Or type an amount"
                  className="tabular h-11 text-lg"
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value.replace(/[^\d.]/g, ''))}
                  aria-invalid={amount > acct.balance}
                />
                {amount > acct.balance && (
                  <p className="text-xs text-destructive">
                    You only owe <Money value={acct.balance} /> here.
                  </p>
                )}
              </section>
              <section className="space-y-2">
                <p className="text-sm font-medium">3 · Pay with</p>
                {wallets.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    {acct.shopName} only takes cash. Pay at the counter.
                  </p>
                ) : (
                  <div className="grid grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-3">
                    {wallets.map(([m, , num]) => (
                      <Choice key={m} active={method === m} onClick={() => setMethod(m)}>
                        <span className="flex items-center gap-2 font-medium">
                          <Wallet className="size-4 text-muted-foreground" />{' '}
                          {PAYMENT_METHOD_LABEL[m]}
                        </span>
                        {num && (
                          <span className="tabular block text-xs text-muted-foreground">
                            to {num}
                          </span>
                        )}
                      </Choice>
                    ))}
                  </div>
                )}
              </section>
              {error && (
                <p
                  role="alert"
                  className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive"
                >
                  {error}
                </p>
              )}
              <Button
                size="lg"
                className="w-full sm:w-auto"
                disabled={!ready}
                onClick={() => setStep('wallet')}
              >
                <Wallet /> Pay {amountOk ? <Money value={amount} exact /> : ''}
              </Button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
