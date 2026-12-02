// my account at one shop: how to reach and pay the shop, my terms, and tabs for the khata
// (running balance), bills, payments, month-end statements, and promises/disputes
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import {
  ArrowLeft,
  ChevronRight,
  Handshake,
  MapPin,
  Phone,
  Printer,
  ShieldAlert,
  Smartphone,
  Users,
  Wallet,
} from 'lucide-react';
import {
  formatDate,
  formatDateTime,
  PAYMENT_METHOD_LABEL,
  type SaleStatus,
} from '@dokankhata/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { usePortalAccount } from '@/api/queries/portal';
import { MethodBadge } from '@/components/app/ledger-sheets';
import { Money } from '@/components/app/money';
import { DueLabel, StatusPillFor } from '@/components/app/portal-ui';
import { StatCard } from '@/components/app/stat-card';
import { EmptyState, ErrorState } from '@/components/app/states';
import { Pill, SaleStatusBadge } from '@/components/app/status-badge';
import { cn } from '@/lib/utils';

const monthName = (s: string) =>
  new Date(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, 1).toLocaleDateString('en-GB', {
    month: 'long',
    year: 'numeric',
  });

export default function ShopAccountPage() {
  const { shopCustomerId } = useParams();
  const q = usePortalAccount(Number(shopCustomerId));
  const [tab, setTab] = useState('khata');
  // the khata can be months long, so start with the latest lines
  const [showAll, setShowAll] = useState(false);

  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (q.isPending)
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-64" />
        <div className="grid gap-4 sm:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-80 rounded-xl" />
      </div>
    );

  const {
    account: a,
    statement,
    bills,
    payments,
    statements,
    promises,
    disputes,
    guarantors,
  } = q.data;
  const wallets = (
    [
      ['bkash', a.acceptBkash, a.bkashNumber],
      ['nagad', a.acceptNagad, a.nagadNumber],
      ['rocket', a.acceptRocket, a.rocketNumber],
    ] as const
  ).filter(([, on]) => on);
  const canPay = a.balance > 0 && a.shopStatus === 'active' && wallets.length > 0;
  const lines = [...statement.lines].reverse();
  const unpaid = bills.filter((b) => b.balance > 0);

  return (
    <div className="space-y-6">
      <div className="print:hidden">
        <Link
          to="/me"
          className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" /> Home
        </Link>
      </div>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 space-y-1">
          <h1 className="flex flex-wrap items-center gap-2 text-2xl font-semibold tracking-tight">
            {a.shopName}
            {a.status !== 'active' && (
              <Pill t="red">{a.status === 'blocked' ? 'baki paused' : 'closed'}</Pill>
            )}
          </h1>
          <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
            <span className="flex items-center gap-1">
              <MapPin className="size-3.5" /> {a.shopAddress}
            </span>
            <a
              href={`tel:${a.shopPhone}`}
              className="tabular flex items-center gap-1 hover:text-foreground"
            >
              <Phone className="size-3.5" /> {a.shopPhone}
            </a>
          </p>
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          {canPay && (
            <Button asChild>
              <Link to={`/me/pay?account=${a.shopCustomerId}`}>
                <Wallet /> Pay
              </Link>
            </Button>
          )}
          {a.balance > 0 && (
            <Button asChild variant="outline">
              <Link to={`/me/promises?new=1&account=${a.shopCustomerId}`}>
                <Handshake /> Promise
              </Link>
            </Button>
          )}
          <Button asChild variant="outline">
            <Link to={`/me/disputes/new?account=${a.shopCustomerId}`}>
              <ShieldAlert /> Report a bill
            </Link>
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              // print the whole khata, not just the first 25 lines
              setShowAll(true);
              setTimeout(() => window.print(), 50);
            }}
          >
            <Printer /> Print
          </Button>
        </div>
      </div>

      {a.status === 'blocked' && (
        <p className="rounded-xl border border-destructive/30 bg-destructive/8 px-4 py-3 text-sm">
          {a.shopName} has paused new baki for you{a.blockedReason ? `: “${a.blockedReason}”` : '.'}{' '}
          Pay what you owe or talk to the shop to start again.
        </p>
      )}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard
          label="You owe"
          value={<Money value={a.balance} />}
          hint={`${a.unpaidSales} unpaid bill${a.unpaidSales === 1 ? '' : 's'}`}
        />
        <StatCard
          label="Late"
          value={
            <Money
              value={a.overdueAmount}
              className={cn(a.overdueAmount > 0 && 'text-destructive')}
            />
          }
          hint={
            a.overdueAmount > 0 ? (
              `oldest ${a.maxDaysOverdue} days`
            ) : a.nextDueDate ? (
              <DueLabel date={a.nextDueDate} />
            ) : (
              'nothing late'
            )
          }
        />
        <StatCard
          label="Credit limit"
          value={<Money value={a.creditLimit} />}
          hint={
            <>
              <Money value={Math.max(0, a.availableCredit)} /> left
            </>
          }
        />
        <StatCard
          label="Days to pay"
          value={<span className="tabular">{a.dueDays}</span>}
          hint={`customer since ${formatDate(a.joinedOn)}`}
        />
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-2 print:hidden">
        <Card className="gap-3 p-5">
          <p className="flex items-center gap-2 text-sm font-medium">
            <Smartphone className="size-4 text-muted-foreground" /> Pay this shop by
          </p>
          <div className="flex flex-wrap gap-2 text-sm">
            <span className="rounded-lg border px-3 py-1.5">Cash at the counter</span>
            {wallets.map(([m, , num]) => (
              <span key={m} className="rounded-lg border px-3 py-1.5">
                {PAYMENT_METHOD_LABEL[m]}
                {num && <span className="tabular ml-1.5 text-muted-foreground">{num}</span>}
              </span>
            ))}
          </div>
        </Card>
        <Card className="gap-3 p-5">
          <p className="flex items-center gap-2 text-sm font-medium">
            <Users className="size-4 text-muted-foreground" /> Guarantor (jamindar)
          </p>
          {guarantors.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nobody stands surety for you here.</p>
          ) : (
            guarantors.map((g) => (
              <p key={g.fullName} className="text-sm">
                {g.fullName} · up to <Money value={g.guaranteeLimit} />
              </p>
            ))
          )}
        </Card>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <div className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0 print:hidden">
          <TabsList className="w-max">
            <TabsTrigger value="khata">Khata</TabsTrigger>
            <TabsTrigger value="bills">Bills ({bills.length})</TabsTrigger>
            <TabsTrigger value="payments">Payments ({payments.length})</TabsTrigger>
            <TabsTrigger value="statements">Monthly</TabsTrigger>
            <TabsTrigger value="promises">Promises & disputes</TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="khata" className="mt-4">
          <Card className="gap-0 overflow-hidden p-0">
            <div className="hidden grid-cols-[8rem_minmax(0,1fr)_6rem_6rem_7rem] gap-3 border-b bg-muted/50 px-4 py-2.5 text-xs font-medium text-muted-foreground sm:grid">
              <span>When</span>
              <span>What</span>
              <span className="text-right">Baki</span>
              <span className="text-right">Paid</span>
              <span className="text-right">Balance</span>
            </div>
            {lines.length === 0 && <EmptyState title="Nothing yet" />}
            <div className="divide-y">
              {(showAll ? lines : lines.slice(0, 25)).map((l) => {
                const row = (
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5 px-4 py-3 text-sm sm:grid-cols-[8rem_minmax(0,1fr)_6rem_6rem_7rem] sm:items-center">
                    <span className="order-3 text-xs text-muted-foreground sm:order-none sm:text-sm">
                      {formatDateTime(l.happenedAt)}
                    </span>
                    <span className="order-1 min-w-0 truncate sm:order-none">
                      {l.description}
                      {l.saleStatus && l.kind === 'sale' && (
                        <span className="ml-2 align-middle">
                          <SaleStatusBadge status={l.saleStatus as SaleStatus} />
                        </span>
                      )}
                    </span>
                    <span className="order-2 text-right sm:order-none">
                      {/* phones: one amount, payments with a minus. wider: baki and paid columns */}
                      <span className="sm:hidden">
                        {l.debit > 0 ? (
                          <Money value={l.debit} />
                        ) : (
                          <span className="text-success">
                            −<Money value={l.credit} />
                          </span>
                        )}
                      </span>
                      <span className="hidden sm:inline">
                        {l.debit > 0 && <Money value={l.debit} />}
                      </span>
                    </span>
                    <span className="hidden text-right text-success sm:block">
                      {l.credit > 0 && <Money value={l.credit} />}
                    </span>
                    <span className="order-4 text-right text-xs text-muted-foreground sm:order-none sm:text-sm sm:font-medium sm:text-foreground">
                      <span className="sm:hidden">bal </span>
                      <Money value={l.runningBalance} />
                    </span>
                  </div>
                );
                return l.saleId ? (
                  <Link
                    key={`${l.kind}-${l.refId}`}
                    to={`/me/bills/${l.saleId}`}
                    className="block hover:bg-muted/40"
                  >
                    {row}
                  </Link>
                ) : l.kind === 'payment' ? (
                  <Link
                    key={`${l.kind}-${l.refId}`}
                    to={`/me/payments?receipt=${l.refId}`}
                    className="block hover:bg-muted/40"
                  >
                    {row}
                  </Link>
                ) : (
                  <div key={`${l.kind}-${l.refId}`}>{row}</div>
                );
              })}
            </div>
            {!showAll && lines.length > 25 && (
              <div className="border-t p-3 text-center print:hidden">
                <Button variant="ghost" size="sm" onClick={() => setShowAll(true)}>
                  Show all {lines.length} lines
                </Button>
              </div>
            )}
          </Card>
        </TabsContent>

        <TabsContent value="bills" className="mt-4">
          <Card className="gap-0 divide-y p-0">
            {bills.length === 0 && <EmptyState title="No bills yet" />}
            {unpaid.length > 0 && (
              <p className="bg-muted/40 px-4 py-2 text-xs font-medium text-muted-foreground">
                {unpaid.length} unpaid
              </p>
            )}
            {[...unpaid, ...bills.filter((b) => b.balance <= 0)].map((b) => (
              <Link
                key={b.saleId}
                to={`/me/bills/${b.saleId}`}
                className="flex items-center gap-3 px-4 py-3 hover:bg-muted/50"
              >
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                    Bill #{b.saleId} <SaleStatusBadge status={b.status as SaleStatus} />
                    {b.hasOpenDispute && <Pill t="amber">disputed</Pill>}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {formatDate(b.soldAt)} · {b.items} item{b.items === 1 ? '' : 's'}
                    {b.balance > 0 && (
                      <>
                        {' · '}
                        <DueLabel date={b.dueDate} />
                      </>
                    )}
                  </p>
                </div>
                <div className="text-right text-sm">
                  <Money value={b.totalAmount} className="font-medium" />
                  {b.balance > 0 && b.balance < b.totalAmount && (
                    <p className="text-xs text-muted-foreground">
                      <Money value={b.balance} /> left
                    </p>
                  )}
                </div>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
              </Link>
            ))}
          </Card>
        </TabsContent>

        <TabsContent value="payments" className="mt-4">
          <Card className="gap-0 divide-y p-0">
            {payments.length === 0 && <EmptyState title="No payments yet" />}
            {payments.map((p) => (
              <Link
                key={p.paymentId}
                to={`/me/payments?receipt=${p.paymentId}`}
                className="flex items-center gap-3 px-4 py-3 hover:bg-muted/50"
              >
                <MethodBadge method={p.method} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{formatDateTime(p.paidAt)}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {p.trxRef ? `TrxID ${p.trxRef} · ` : ''}cleared {p.bills} bill
                    {p.bills === 1 ? '' : 's'}
                  </p>
                </div>
                <Money value={p.amount} className="text-sm font-medium text-success" />
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
              </Link>
            ))}
          </Card>
        </TabsContent>

        <TabsContent value="statements" className="mt-4">
          <Card className="gap-0 overflow-x-auto p-0">
            {statements.length === 0 ? (
              <EmptyState
                title="No month-end statements yet"
                description="They're made on the 1st of every month."
              />
            ) : (
              <table className="w-full min-w-[34rem] text-sm">
                <thead className="bg-muted/50 text-xs text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5 text-left font-medium">Month</th>
                    <th className="px-4 py-2.5 text-right font-medium">Opening</th>
                    <th className="px-4 py-2.5 text-right font-medium">Baki</th>
                    <th className="px-4 py-2.5 text-right font-medium">Paid</th>
                    <th className="px-4 py-2.5 text-right font-medium">Returns etc.</th>
                    <th className="px-4 py-2.5 text-right font-medium">Closing</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {statements.map((s) => (
                    <tr key={s.statementMonth}>
                      <td className="px-4 py-2.5 font-medium">{monthName(s.statementMonth)}</td>
                      <td className="px-4 py-2.5 text-right">
                        <Money value={s.openingBalance} tone="muted" />
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <Money value={s.creditTotal} />
                      </td>
                      <td className="px-4 py-2.5 text-right text-success">
                        <Money value={s.paidTotal} />
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <Money value={s.adjustmentTotal} tone="muted" />
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold">
                        <Money value={s.closingBalance} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </TabsContent>

        <TabsContent value="promises" className="mt-4 space-y-4">
          <Card className="gap-0 p-0">
            <CardHeader className="pt-5">
              <CardTitle className="text-base">Promises</CardTitle>
            </CardHeader>
            <CardContent className="divide-y p-0">
              {promises.length === 0 && (
                <p className="px-6 pb-5 text-sm text-muted-foreground">No promises.</p>
              )}
              {promises.map((p) => (
                <div key={p.promiseId} className="flex items-center gap-3 px-6 py-3 text-sm">
                  <span className="min-w-0 flex-1">
                    <Money value={p.promisedAmount} className="font-medium" /> by{' '}
                    {formatDate(p.promisedDate)}
                    <span className="block text-xs text-muted-foreground">
                      {p.byMe ? 'made by you' : `noted by ${p.recordedByName}`} ·{' '}
                      {formatDate(p.createdAt)}
                    </span>
                  </span>
                  <StatusPillFor kind="promise" status={p.status} />
                </div>
              ))}
            </CardContent>
          </Card>
          <Card className="gap-0 p-0">
            <CardHeader className="pt-5">
              <CardTitle className="text-base">Disputes</CardTitle>
            </CardHeader>
            <CardContent className="divide-y p-0">
              {disputes.length === 0 && (
                <p className="px-6 pb-5 text-sm text-muted-foreground">No disputes.</p>
              )}
              {disputes.map((d) => (
                <Link
                  key={d.disputeId}
                  to={`/me/bills/${d.saleId}`}
                  className="flex items-center gap-3 px-6 py-3 text-sm hover:bg-muted/50"
                >
                  <span className="min-w-0 flex-1">
                    Bill #{d.saleId}: {d.reason}
                    {d.resolution && (
                      <span className="block text-xs text-muted-foreground">
                        Shop: “{d.resolution}”
                      </span>
                    )}
                  </span>
                  <StatusPillFor kind="dispute" status={d.status} />
                </Link>
              ))}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
