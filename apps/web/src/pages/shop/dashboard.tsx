// shop dashboard: the first page owners and staff see. money out on baki, what's late,
// what came in this month, and the customers who need a call today
import { Link } from 'react-router';
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  CalendarClock,
  Clock,
  PackageX,
  Plus,
  TrendingDown,
  UserPlus,
  Wallet,
} from 'lucide-react';
import { daysFromToday, formatDate, formatTakaCompact } from '@dokankhata/shared';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useShopDashboard } from '@/api/queries/settings';
import { Money } from '@/components/app/money';
import { PageHeader } from '@/components/app/page-header';
import { StatCard } from '@/components/app/stat-card';
import { EmptyState, ErrorState } from '@/components/app/states';
import { Pill } from '@/components/app/status-badge';
import { useAuth } from '@/auth/auth';
import { useShop } from '@/lib/use-shop';

type Dashboard = NonNullable<ReturnType<typeof useShopDashboard>['data']>;

// aging buckets from "fine" to "very late": green, then amber -> orange -> red -> dark red,
// each step darker. checked with the dataviz palette validator so the neighbours stay
// tell-apart-able for colour-blind people too (the legend also prints every amount)
const AGING = [
  { key: 'notYetDue', label: 'Not due yet', color: 'var(--chart-1)' },
  { key: 'overdue130', label: '1–30 days late', color: 'oklch(0.82 0.15 88)' },
  { key: 'overdue3160', label: '31–60 days', color: 'oklch(0.7 0.18 50)' },
  { key: 'overdue6190', label: '61–90 days', color: 'oklch(0.55 0.22 25)' },
  { key: 'overdue90Plus', label: '90+ days', color: 'oklch(0.38 0.13 15)' },
] as const;

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

const ago = (s: string | null) => {
  if (!s) return 'never';
  const d = -daysFromToday(s);
  return d === 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`;
};

function AgingBar({ aging, shopId }: { aging: Dashboard['aging']; shopId: number }) {
  const total = AGING.reduce((s, b) => s + aging[b.key], 0);
  return (
    <Card className="gap-4 p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-medium">How late is the money?</h2>
          <p className="text-sm text-muted-foreground">
            <Money value={total} /> owed in total, split by how far past the due date it is.
          </p>
        </div>
        <Button asChild variant="ghost" size="sm" className="shrink-0">
          <Link to={`/shop/${shopId}/reports/aging`}>
            Aging report <ArrowRight />
          </Link>
        </Button>
      </div>
      {total === 0 ? (
        <p className="text-sm text-muted-foreground">Nobody owes anything right now.</p>
      ) : (
        <>
          {/* one bar, a 2px gap between the buckets so neighbours stay apart */}
          <div
            className="flex h-3 w-full gap-0.5 overflow-hidden rounded-full"
            role="img"
            aria-label="Aging of money owed"
          >
            {AGING.filter((b) => aging[b.key] > 0).map((b) => (
              <Tooltip key={b.key}>
                <TooltipTrigger asChild>
                  <div
                    className="h-full min-w-1 transition-opacity hover:opacity-80"
                    style={{ width: `${(aging[b.key] / total) * 100}%`, background: b.color }}
                  />
                </TooltipTrigger>
                <TooltipContent>
                  {b.label}: <Money value={aging[b.key]} /> (
                  {Math.round((aging[b.key] / total) * 100)}%)
                </TooltipContent>
              </Tooltip>
            ))}
          </div>
          <ul className="grid gap-x-6 gap-y-2 sm:grid-cols-3 lg:grid-cols-5">
            {AGING.map((b) => (
              <li key={b.key} className="flex items-start gap-2 text-sm">
                <span
                  className="mt-1.5 size-2.5 shrink-0 rounded-sm"
                  style={{ background: b.color }}
                />
                <span>
                  <span className="block text-muted-foreground">{b.label}</span>
                  <Money value={aging[b.key]} className="font-medium" />
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

function PersonRow({
  to,
  name,
  sub,
  amount,
  badge,
}: {
  to: string;
  name: string;
  sub: React.ReactNode;
  amount: number;
  badge?: React.ReactNode;
}) {
  return (
    <li>
      <Link
        to={to}
        className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-accent/60"
      >
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{name}</p>
          <p className="truncate text-xs text-muted-foreground">{sub}</p>
        </div>
        {badge}
        <Money value={amount} className="font-medium" />
      </Link>
    </li>
  );
}

export default function ShopDashboardPage() {
  const shop = useShop();
  const { user } = useAuth();
  const q = useShopDashboard(shop.shopId);
  const d = q.data;
  const base = `/shop/${shop.shopId}`;

  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;

  const overduePct =
    d && d.kpis.totalOutstanding > 0 ? (100 * d.kpis.overdueAmount) / d.kpis.totalOutstanding : 0;
  const net = d ? d.kpis.creditThisMonth - d.kpis.collectedThisMonth : 0;
  const month = new Date().toLocaleDateString('en-GB', { month: 'long' });

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${greeting()}, ${user?.fullName.split(' ')[0] ?? ''}`}
        description={`${shop.shopName} · ${new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}`}
        actions={
          <>
            <Button asChild variant="outline">
              <Link to={`${base}/customers/new`}>
                <UserPlus /> Add customer
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link to={`${base}/payments/new`}>
                <Wallet /> Record payment
              </Link>
            </Button>
            {shop.canGiveCredit && (
              <Button asChild>
                <Link to={`${base}/sales/new`}>
                  <Plus /> New baki
                </Link>
              </Button>
            )}
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard
          label="Money out on baki"
          icon={Banknote}
          loading={!d}
          value={d && <Money value={d.kpis.totalOutstanding} />}
          hint={d && `${d.kpis.customersOwing} customers owe you`}
        />
        <StatCard
          label="Late"
          icon={AlertTriangle}
          loading={!d}
          value={
            d && (
              <Money
                value={d.kpis.overdueAmount}
                className={d.kpis.overdueAmount > 0 ? 'text-destructive' : ''}
              />
            )
          }
          hint={d && `${overduePct.toFixed(0)}% of what's owed is past due`}
        />
        <StatCard
          label="Collected"
          icon={Wallet}
          loading={!d}
          value={d && <Money value={d.kpis.collectedThisMonth} />}
          hint={d && `in ${month}, vs ${formatTakaCompact(d.kpis.creditThisMonth)} given on baki`}
        />
        <StatCard
          label="Given on baki"
          icon={TrendingDown}
          loading={!d}
          value={d && <Money value={d.kpis.creditThisMonth} />}
          hint={
            d &&
            (net > 0
              ? `in ${month}, ${formatTakaCompact(net)} more than came back`
              : `in ${month}, ${formatTakaCompact(-net)} less than came back`)
          }
        />
        <StatCard
          label="Days to get paid"
          icon={Clock}
          loading={!d}
          value={d && <span className="tabular">{d.dso.dso ?? '–'}</span>}
          hint={d && `average over ${d.dso.paidSales} paid bills, last 90 days`}
        />
      </div>

      {d ? (
        <AgingBar aging={d.aging} shopId={shop.shopId} />
      ) : (
        <Skeleton className="h-36 w-full rounded-xl" />
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 [&>*]:min-w-0">
        {/* due soon */}
        <Card className="gap-0 p-0">
          <div className="flex items-center justify-between border-b px-5 py-4">
            <h2 className="flex items-center gap-2 font-medium">
              <CalendarClock className="size-4 text-muted-foreground" /> Due in the next 7 days
            </h2>
            {d && <span className="text-xs text-muted-foreground">{d.dueSoon.length} bills</span>}
          </div>
          {!d ? (
            <div className="space-y-2 p-5">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          ) : d.dueSoon.length === 0 ? (
            <EmptyState title="Nothing due this week" className="py-10" />
          ) : (
            <ul className="max-h-96 divide-y overflow-y-auto">
              {d.dueSoon.map((s) => {
                const days = daysFromToday(s.dueDate);
                return (
                  <PersonRow
                    key={s.saleId}
                    to={`${base}/customers/${s.shopCustomerId}`}
                    name={s.customerName}
                    sub={`Bill #${s.saleId} · due ${formatDate(s.dueDate)}`}
                    amount={s.balance}
                    badge={
                      <Pill t={days === 0 ? 'amber' : 'blue'}>
                        {days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : `${days} days`}
                      </Pill>
                    }
                  />
                );
              })}
            </ul>
          )}
        </Card>

        {/* people to call: over the limit (Q2) and gone quiet (Q4) */}
        <Card className="gap-0 p-0">
          <Tabs defaultValue="quiet" className="gap-0">
            <div className="flex items-center justify-between gap-3 border-b px-5 py-3">
              <h2 className="font-medium">Needs a call</h2>
              <TabsList>
                <TabsTrigger value="quiet">
                  Gone quiet {d ? `(${d.vanished.length})` : ''}
                </TabsTrigger>
                <TabsTrigger value="limit">
                  Over limit {d ? `(${d.overLimit.length})` : ''}
                </TabsTrigger>
              </TabsList>
            </div>
            <TabsContent value="quiet">
              <p className="px-5 pt-3 text-xs text-muted-foreground">
                Still owe money, but no purchase and no payment in 60 days.
              </p>
              {!d ? (
                <Skeleton className="m-5 h-24" />
              ) : d.vanished.length === 0 ? (
                <EmptyState title="Everyone who owes has been in lately" className="py-10" />
              ) : (
                <ul className="divide-y">
                  {d.vanished.map((c) => (
                    <PersonRow
                      key={c.shopCustomerId}
                      to={`${base}/customers/${c.shopCustomerId}`}
                      name={c.fullName}
                      sub={`Last bought ${ago(c.lastPurchaseAt)} · last paid ${ago(c.lastPaymentAt)}`}
                      amount={c.balance}
                    />
                  ))}
                </ul>
              )}
            </TabsContent>
            <TabsContent value="limit">
              <p className="px-5 pt-3 text-xs text-muted-foreground">
                Owe more than their credit limit (usually after the limit was lowered). New baki is
                refused for them.
              </p>
              {!d ? (
                <Skeleton className="m-5 h-24" />
              ) : d.overLimit.length === 0 ? (
                <EmptyState title="Nobody is over their limit" className="py-10" />
              ) : (
                <ul className="divide-y">
                  {d.overLimit.map((c) => (
                    <PersonRow
                      key={c.shopCustomerId}
                      to={`${base}/customers/${c.shopCustomerId}`}
                      name={c.fullName}
                      sub={
                        <>
                          Limit <Money value={c.creditLimit} />
                        </>
                      }
                      amount={c.balance}
                      badge={
                        <Pill t="red">
                          <Money value={c.overBy} /> over
                        </Pill>
                      }
                    />
                  ))}
                </ul>
              )}
            </TabsContent>
          </Tabs>
        </Card>
      </div>

      {/* low stock */}
      {d && d.lowStock.length > 0 && (
        <Card className="gap-0 p-0">
          <div className="flex items-center justify-between border-b px-5 py-4">
            <h2 className="flex items-center gap-2 font-medium">
              <PackageX className="size-4 text-muted-foreground" /> Running low
            </h2>
            {shop.isManager && (
              <Button asChild variant="ghost" size="sm">
                <Link to={`${base}/stock`}>
                  Price & stock <ArrowRight />
                </Link>
              </Button>
            )}
          </div>
          <ul className="grid divide-y sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-3">
            {d.lowStock.map((p) => (
              <li
                key={p.shopProductId}
                className="flex items-center justify-between gap-3 px-5 py-3"
              >
                <span className="truncate text-sm font-medium">{p.name}</span>
                <span className="tabular shrink-0 text-sm">
                  <span
                    className={p.stockQty === 0 ? 'font-medium text-destructive' : 'font-medium'}
                  >
                    {p.stockQty === 0 ? 'Out' : `${p.stockQty} ${p.unit}`}
                  </span>
                  <span className="text-muted-foreground"> / reorder at {p.reorderLevel}</span>
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
