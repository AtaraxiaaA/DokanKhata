// admin home: the verification queue, platform numbers, login security,
// people who owe several shops (Q3), sign-ups and the newest shops
import { useState } from 'react';
import { Link } from 'react-router';
import type { ColumnDef } from '@tanstack/react-table';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  AlertTriangle,
  ArrowRight,
  BadgeCheck,
  Banknote,
  ChevronRight,
  Clock,
  KeyRound,
  ReceiptText,
  ShieldAlert,
  ShieldCheck,
  Store,
  Users,
} from 'lucide-react';
import { formatDate, formatTakaCompact, parseDbDate } from '@dokankhata/shared';
import { hoursLabel } from '@/lib/device';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAdminOverview, useExposure } from '@/api/queries/admin';
import { DataTable } from '@/components/app/data-table';
import { Money } from '@/components/app/money';
import { PageHeader } from '@/components/app/page-header';
import { StatCard } from '@/components/app/stat-card';
import { EmptyState, ErrorState } from '@/components/app/states';
import { Pill } from '@/components/app/status-badge';
import { TrustScoreRing } from '@/components/app/trust-score';

type ExposureRow = NonNullable<ReturnType<typeof useExposure>['data']>[number];

const exposureColumns: ColumnDef<ExposureRow>[] = [
  {
    accessorKey: 'fullName',
    header: 'Customer',
    cell: ({ row }) => (
      <div className="flex items-center gap-3">
        <TrustScoreRing score={row.original.trustScore} size={32} stroke={3.5} />
        <div>
          <p className="font-medium">{row.original.fullName}</p>
          <p className="tabular text-xs text-muted-foreground">{row.original.phone}</p>
        </div>
      </div>
    ),
  },
  {
    accessorKey: 'shopsOwed',
    header: 'Shops',
    cell: ({ row }) => (
      <div>
        <p className="tabular font-medium">{row.original.shopsOwed}</p>
        <p
          className="max-w-64 truncate text-xs text-muted-foreground"
          title={row.original.shopNames}
        >
          {row.original.shopNames}
        </p>
      </div>
    ),
  },
  {
    accessorKey: 'totalOutstanding',
    header: () => <div className="text-right">Owes in total</div>,
    cell: ({ row }) => (
      <div className="text-right">
        <Money value={row.original.totalOutstanding} className="font-medium" />
      </div>
    ),
  },
  {
    accessorKey: 'maxDaysOverdue',
    header: 'Late',
    cell: ({ row }) =>
      row.original.maxDaysOverdue > 0 ? (
        <Pill t="red">
          <Money value={row.original.overdueAmount} /> · {row.original.maxDaysOverdue}d
        </Pill>
      ) : (
        <Pill t="green">On time</Pill>
      ),
  },
];

const STATUS_TONE = {
  pending: 'amber',
  active: 'green',
  suspended: 'red',
  closed: 'gray',
} as const;

export default function AdminDashboardPage() {
  const overview = useAdminOverview();
  const [minShops, setMinShops] = useState(2);
  const exposure = useExposure(minShops);
  const o = overview.data;

  if (overview.isError)
    return <ErrorState error={overview.error} onRetry={() => overview.refetch()} />;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Platform overview"
        description="Every shop on DokanKhata at a glance."
        actions={
          o && o.verification.waiting > 0 ? (
            <Button asChild>
              <Link to="/admin/verifications">
                <ShieldCheck /> Review {o.verification.waiting} request
                {o.verification.waiting > 1 ? 's' : ''}
              </Link>
            </Button>
          ) : undefined
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard
          label="Shops"
          icon={Store}
          loading={!o}
          value={<span className="tabular">{o?.counts.shops}</span>}
          hint={o && `${o.counts.pendingShops} not verified yet`}
        />
        <StatCard
          label="Customers"
          icon={Users}
          loading={!o}
          value={<span className="tabular">{o?.counts.customers}</span>}
          hint={o && `${o.money.customersOwing} accounts owe money right now`}
        />
        <StatCard
          label="Credit given, last 30 days"
          icon={ReceiptText}
          loading={!o}
          value={o && formatTakaCompact(o.counts.creditLast30)}
          hint={o && `${o.counts.salesLast30} sales`}
        />
        <StatCard
          label="Money out on baki"
          icon={Banknote}
          loading={!o}
          value={o && <Money value={o.money.totalOutstanding} />}
          hint="across all shops"
        />
        <StatCard
          label="Overdue"
          icon={AlertTriangle}
          loading={!o}
          value={o && <Money value={o.money.overdueAmount} className="text-destructive" />}
          hint={
            o && o.money.totalOutstanding > 0
              ? `${((100 * o.money.overdueAmount) / o.money.totalOutstanding).toFixed(1)}% of what's owed`
              : undefined
          }
        />
        <StatCard
          label="Logins"
          icon={Clock}
          loading={!o}
          value={<span className="tabular">{o?.counts.users}</span>}
          hint="owners, staff, customers and admins"
        />
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section className="space-y-3">
          <div className="flex items-end justify-between">
            <div>
              <h2 className="font-semibold">Verification queue</h2>
              <p className="text-sm text-muted-foreground">
                {o
                  ? `${o.verification.waiting} waiting · ${o.verification.overdue} past the ${o.verification.slaHours} h target · average answer ${o.verification.avgReviewHours ?? '—'} h`
                  : 'Loading…'}
              </p>
            </div>
            <Button asChild variant="ghost" size="sm">
              <Link to="/admin/verifications">
                Queue <ArrowRight />
              </Link>
            </Button>
          </div>
          <Card className="gap-0 divide-y p-0">
            {o && o.queue.length === 0 && (
              <EmptyState
                icon={BadgeCheck}
                title="Nothing waiting"
                description="Every request has an answer."
              />
            )}
            {(o?.queue ?? []).map((r) => {
              const late = r.hoursWaiting > (o?.verification.slaHours ?? 48);
              return (
                <Link
                  key={r.verificationId}
                  to={`/admin/verifications/${r.verificationId}`}
                  className="flex items-center gap-3 px-5 py-3.5 hover:bg-muted/50"
                >
                  <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                    <Store className="size-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{r.shopName}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {r.ownerName} · {r.areaName}
                      {r.earlierRejections > 0 && ' · resubmitted'}
                    </p>
                  </div>
                  <span
                    className={cn(
                      'shrink-0 text-xs',
                      late ? 'font-medium text-destructive' : 'text-muted-foreground',
                    )}
                  >
                    {hoursLabel(r.hoursWaiting)}
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                </Link>
              );
            })}
          </Card>
        </section>

        <section className="space-y-3">
          <div className="flex items-end justify-between">
            <div>
              <h2 className="font-semibold">New shops per week</h2>
              <p className="text-sm text-muted-foreground">Sign-ups over the last 8 weeks</p>
            </div>
          </div>
          <Card className="h-[15.5rem] p-4">
            {o && (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={o.signups.map((w) => ({
                    week: parseDbDate(w.weekStart).toLocaleDateString('en-GB', {
                      day: 'numeric',
                      month: 'short',
                    }),
                    shops: w.shops,
                  }))}
                  margin={{ top: 8, right: 8, bottom: 0, left: -24 }}
                >
                  <CartesianGrid vertical={false} stroke="var(--border)" />
                  <XAxis
                    dataKey="week"
                    tickLine={false}
                    axisLine={false}
                    fontSize={11}
                    stroke="var(--muted-foreground)"
                  />
                  <YAxis
                    allowDecimals={false}
                    tickLine={false}
                    axisLine={false}
                    fontSize={11}
                    stroke="var(--muted-foreground)"
                  />
                  <Tooltip
                    cursor={{ fill: 'var(--muted)', opacity: 0.6 }}
                    contentStyle={{
                      background: 'var(--popover)',
                      border: '1px solid var(--border)',
                      borderRadius: 8,
                      fontSize: 12,
                      color: 'var(--popover-foreground)',
                    }}
                    formatter={(v) => [v, 'new shops']}
                    labelFormatter={(l) => `Week of ${l}`}
                  />
                  <Bar
                    dataKey="shops"
                    fill="var(--chart-1)"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={28}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </Card>
        </section>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Failed logins, 24 h"
          icon={ShieldAlert}
          loading={!o}
          value={
            <span
              className={cn('tabular', (o?.security.failedLogins24 ?? 0) > 0 && 'text-warning')}
            >
              {o?.security.failedLogins24}
            </span>
          }
          hint={
            o &&
            `${o.security.lockedNow} account${o.security.lockedNow === 1 ? '' : 's'} locked right now`
          }
        />
        <StatCard
          label="Logged in now"
          icon={KeyRound}
          loading={!o}
          value={<span className="tabular">{o?.security.activeSessions}</span>}
          hint={o && `${o.security.logins24} logins in the last 24 h`}
        />
        <StatCard
          label="Declined, 30 days"
          icon={BadgeCheck}
          loading={!o}
          value={<span className="tabular">{o?.verification.declined30}</span>}
          hint={
            <Link to="/admin/security" className="underline-offset-2 hover:underline">
              See login activity →
            </Link>
          }
        />
      </div>

      <section className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="font-semibold">Owing several shops</h2>
            <p className="text-sm text-muted-foreground">
              Customers with unpaid baki at more than one shop at the same time. No single shop can
              see this.
            </p>
          </div>
          <Tabs value={String(minShops)} onValueChange={(v) => setMinShops(Number(v))}>
            <TabsList>
              <TabsTrigger value="2">2+ shops</TabsTrigger>
              <TabsTrigger value="3">3+ shops</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
        {exposure.isError ? (
          <ErrorState error={exposure.error} onRetry={() => exposure.refetch()} />
        ) : (
          <DataTable
            columns={exposureColumns}
            data={exposure.data}
            loading={exposure.isPending}
            empty={
              <EmptyState title="Nobody owes that many shops" description="That’s good news." />
            }
          />
        )}
      </section>

      <section className="space-y-3">
        <div className="flex items-end justify-between">
          <h2 className="font-semibold">Newest shops</h2>
          <Button asChild variant="ghost" size="sm">
            <Link to="/admin/shops">
              All shops <ArrowRight />
            </Link>
          </Button>
        </div>
        <Card className="gap-0 divide-y p-0">
          {(o?.recentShops ?? []).map((s) => (
            <div key={s.shopId} className="flex items-center gap-4 px-5 py-3.5">
              <div className="grid size-9 place-items-center rounded-lg bg-muted text-muted-foreground">
                <Store className="size-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{s.name}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {s.ownerName} · {s.areaName} · joined {formatDate(s.createdAt)}
                </p>
              </div>
              <Pill t={STATUS_TONE[s.status as keyof typeof STATUS_TONE] ?? 'gray'}>
                {s.status}
              </Pill>
            </div>
          ))}
        </Card>
      </section>
    </div>
  );
}
