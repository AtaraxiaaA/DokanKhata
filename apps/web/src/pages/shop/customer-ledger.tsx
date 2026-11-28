// one customer's khata page: what they owe, and every sale, payment and adjustment with
// the running balance after each one (Q7). click a line to open the bill or the payment
import { useMemo } from 'react';
import { Link, useParams } from 'react-router';
import { ArrowLeft, Ban, Handshake, Pencil, Plus, ShieldCheck, Wallet } from 'lucide-react';
import { formatDate, formatDateTime, type SaleStatus } from '@dokankhata/shared';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useCustomerDetail } from '@/api/queries/customers';
import { useLedger } from '@/api/queries/ledger';
import { useLedgerSheets } from '@/components/app/ledger-sheets';
import { Money } from '@/components/app/money';
import { EmptyState, ErrorState } from '@/components/app/states';
import { AccountStatusBadge, Pill, SaleStatusBadge } from '@/components/app/status-badge';
import { TrustScoreRing, trustBand } from '@/components/app/trust-score';
import { useShop } from '@/lib/use-shop';
import { cn } from '@/lib/utils';

export default function CustomerLedgerPage() {
  const shop = useShop();
  const id = Number(useParams().shopCustomerId);
  const ledger = useLedger(shop.shopId, id);
  const detail = useCustomerDetail(shop.shopId, id);
  const sheets = useLedgerSheets();
  const base = `/shop/${shop.shopId}`;

  // newest first on screen; the running balance was worked out oldest-first by the query
  const lines = useMemo(() => [...(ledger.data?.lines ?? [])].reverse(), [ledger.data]);

  if (ledger.isError) return <ErrorState error={ledger.error} onRetry={() => ledger.refetch()} />;
  const a = ledger.data?.account;
  const more = detail.data?.account;

  if (!a)
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-72" />
        <Skeleton className="h-40 w-full rounded-xl" />
        <Skeleton className="h-96 w-full rounded-xl" />
      </div>
    );

  const used = a.creditLimit > 0 ? Math.min(100, (100 * a.balance) / a.creditLimit) : 0;
  const over = a.balance > a.creditLimit;
  const band = trustBand(a.trustScore);

  return (
    <div className="space-y-6">
      <Link
        to={`${base}/customers`}
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> Customers
      </Link>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">{a.fullName}</h1>
            <AccountStatusBadge status={a.status as 'active' | 'blocked' | 'closed'} />
          </div>
          <p className="text-sm text-muted-foreground">
            <span className="tabular">{a.phone}</span>
            {more?.joinedOn && ` · customer since ${formatDate(more.joinedOn)}`}
            {more?.areaName && ` · ${more.areaName}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {shop.isManager && (
            <Button asChild variant="outline">
              <Link to={`${base}/customers/${id}/edit`}>
                <Pencil /> Edit
              </Link>
            </Button>
          )}
          <Button asChild variant="outline">
            <Link to={`${base}/payments/new?phone=${a.phone}`}>
              <Wallet /> Record payment
            </Link>
          </Button>
          {shop.canGiveCredit && a.status === 'active' && (
            <Button asChild>
              <Link to={`${base}/sales/new?phone=${a.phone}`}>
                <Plus /> New baki
              </Link>
            </Button>
          )}
        </div>
      </div>

      {a.status === 'blocked' && (
        <div className="flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm">
          <Ban className="mt-0.5 size-4 shrink-0 text-destructive" />
          <div>
            <p className="font-medium text-destructive">No new baki for this customer</p>
            {more?.blockedReason && <p className="text-muted-foreground">{more.blockedReason}</p>}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-[auto_1fr_1fr]">
        <Card className="flex-row items-center gap-4 p-5">
          <TrustScoreRing score={a.trustScore} size={64} />
          <div>
            <p className="text-sm text-muted-foreground">Trust score</p>
            <p className={cn('font-semibold', band.className)}>{band.label}</p>
            <p className="text-xs text-muted-foreground">across every shop</p>
          </div>
        </Card>
        <Card className="gap-3 p-5">
          <div className="flex items-baseline justify-between">
            <p className="text-sm text-muted-foreground">Owes this shop</p>
            <p className="text-xs text-muted-foreground">
              limit <Money value={a.creditLimit} />
            </p>
          </div>
          <Money
            value={a.balance}
            exact
            className={cn('text-2xl font-semibold tracking-tight', over && 'text-destructive')}
          />
          <Progress
            value={used}
            className={cn(
              'h-2',
              over ? '[&>*]:bg-destructive' : used > 80 ? '[&>*]:bg-warning' : '',
            )}
          />
          <p className="text-xs text-muted-foreground">
            {over ? (
              <span className="text-destructive">
                <Money value={a.balance - a.creditLimit} /> over the limit
              </span>
            ) : (
              <>
                <Money value={a.availableCredit} /> more can be given
              </>
            )}
          </p>
        </Card>
        <Card className="gap-1 p-5 text-sm">
          <div className="flex justify-between">
            <span className="text-muted-foreground">Given on baki</span>
            <Money value={a.totalCredit} />
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Paid back</span>
            <Money value={a.totalPaid} />
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Adjusted</span>
            <Money value={a.totalAdjusted} />
          </div>
          <div className="mt-1 flex justify-between border-t pt-2">
            <span className="text-muted-foreground">Most late</span>
            {a.maxDaysOverdue > 0 ? (
              <span className="font-medium text-destructive">{a.maxDaysOverdue} days</span>
            ) : (
              <span className="font-medium text-success">Nothing late</span>
            )}
          </div>
        </Card>
      </div>

      <Tabs defaultValue="statement">
        <TabsList>
          <TabsTrigger value="statement">Statement</TabsTrigger>
          <TabsTrigger value="details">Guarantors & promises</TabsTrigger>
        </TabsList>

        <TabsContent value="statement" className="mt-3">
          <div className="overflow-hidden rounded-xl border bg-card">
            <Table>
              <TableHeader className="bg-muted/50">
                <TableRow className="hover:bg-transparent">
                  <TableHead className="h-10 text-xs text-muted-foreground">Date</TableHead>
                  <TableHead className="h-10 text-xs text-muted-foreground">What</TableHead>
                  <TableHead className="h-10 text-right text-xs text-muted-foreground">
                    Baki
                  </TableHead>
                  <TableHead className="h-10 text-right text-xs text-muted-foreground">
                    Paid / adjusted
                  </TableHead>
                  <TableHead className="h-10 text-right text-xs text-muted-foreground">
                    Balance
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {lines.length === 0 ? (
                  <TableRow className="hover:bg-transparent">
                    <TableCell colSpan={5}>
                      <EmptyState
                        title="Nothing in the khata yet"
                        description="Their first baki will show up here."
                      />
                    </TableCell>
                  </TableRow>
                ) : (
                  lines.map((l) => {
                    const open =
                      l.kind === 'payment'
                        ? () => sheets.openPayment(l.refId)
                        : l.saleId
                          ? () => sheets.openSale(l.saleId!)
                          : undefined;
                    return (
                      <TableRow
                        key={`${l.kind}-${l.refId}`}
                        onClick={open}
                        className={cn(open && 'cursor-pointer')}
                      >
                        <TableCell className="tabular py-3 whitespace-nowrap text-muted-foreground">
                          {formatDateTime(l.happenedAt)}
                        </TableCell>
                        <TableCell className="py-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className={cn(l.kind === 'adjustment' && 'capitalize')}>
                              {l.description}
                            </span>
                            {l.kind === 'sale' && l.saleStatus && (
                              <SaleStatusBadge status={l.saleStatus as SaleStatus} />
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="py-3 text-right">
                          {l.debit > 0 && <Money value={l.debit} />}
                        </TableCell>
                        <TableCell className="py-3 text-right">
                          {l.credit > 0 && <Money value={l.credit} className="text-success" />}
                        </TableCell>
                        <TableCell className="py-3 text-right">
                          <Money value={l.runningBalance} className="font-medium" />
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            Newest first. Payments always pay off the oldest bill first. Nothing here can be edited
            or deleted; mistakes are fixed with an adjustment.
          </p>
        </TabsContent>

        <TabsContent value="details" className="mt-3">
          {detail.isError ? (
            <ErrorState error={detail.error} onRetry={() => detail.refetch()} />
          ) : !detail.data ? (
            <Skeleton className="h-48 w-full rounded-xl" />
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 [&>*]:min-w-0">
              <Card className="gap-0 p-0">
                <h3 className="flex items-center gap-2 border-b px-5 py-3 text-sm font-medium">
                  <ShieldCheck className="size-4 text-muted-foreground" /> Guaranteed by
                </h3>
                {detail.data.guarantors.length === 0 ? (
                  <p className="px-5 py-4 text-sm text-muted-foreground">
                    No guarantor (jamindar).
                  </p>
                ) : (
                  <ul className="divide-y text-sm">
                    {detail.data.guarantors.map((g) => (
                      <li key={g.customerId} className="flex justify-between gap-3 px-5 py-3">
                        <span>
                          <span className="font-medium">{g.fullName}</span>
                          <span className="tabular block text-xs text-muted-foreground">
                            {g.phone}
                          </span>
                        </span>
                        <span className="text-right text-xs text-muted-foreground">
                          up to
                          <Money
                            value={g.guaranteeLimit}
                            className="block text-sm text-foreground"
                          />
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
              <Card className="gap-0 p-0">
                <h3 className="flex items-center gap-2 border-b px-5 py-3 text-sm font-medium">
                  <ShieldCheck className="size-4 text-muted-foreground" /> Guarantees for
                </h3>
                {detail.data.guarantees.length === 0 ? (
                  <p className="px-5 py-4 text-sm text-muted-foreground">
                    Doesn't guarantee anyone here.
                  </p>
                ) : (
                  <ul className="divide-y text-sm">
                    {detail.data.guarantees.map((g) => (
                      <li key={g.shopCustomerId}>
                        <Link
                          to={`${base}/customers/${g.shopCustomerId}`}
                          className="flex justify-between gap-3 px-5 py-3 hover:bg-accent/60"
                        >
                          <span>
                            <span className="font-medium">{g.fullName}</span>
                            <span className="block text-xs text-muted-foreground">
                              owes <Money value={g.balance} />
                            </span>
                          </span>
                          {g.maxDaysOverdue > 0 ? (
                            <Pill t="red">{g.maxDaysOverdue} days late</Pill>
                          ) : (
                            <Pill t="green">On time</Pill>
                          )}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
              <Card className="gap-0 p-0">
                <h3 className="flex items-center gap-2 border-b px-5 py-3 text-sm font-medium">
                  <Handshake className="size-4 text-muted-foreground" /> Promises to pay
                </h3>
                {detail.data.promises.length === 0 ? (
                  <p className="px-5 py-4 text-sm text-muted-foreground">No promises recorded.</p>
                ) : (
                  <ul className="divide-y text-sm">
                    {detail.data.promises.map((p) => (
                      <li
                        key={p.promiseId}
                        className="flex items-center justify-between gap-3 px-5 py-3"
                      >
                        <span>
                          <Money value={p.promisedAmount} className="font-medium" />
                          <span className="block text-xs text-muted-foreground">
                            by {formatDate(p.promisedDate)}
                          </span>
                        </span>
                        <Pill
                          t={
                            p.status === 'kept' ? 'green' : p.status === 'broken' ? 'red' : 'amber'
                          }
                        >
                          {p.status}
                        </Pill>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </div>
          )}
        </TabsContent>
      </Tabs>

      {sheets.element}
    </div>
  );
}
