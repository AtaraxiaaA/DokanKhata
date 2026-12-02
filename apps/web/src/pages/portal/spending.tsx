// where my baki goes: bought vs paid each month, by category, my most-bought items, by shop
import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { PieChart, ShoppingBasket } from 'lucide-react';
import { formatTaka, formatTakaCompact } from '@dokankhata/shared';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { usePortalSpending } from '@/api/queries/portal';
import { Money } from '@/components/app/money';
import { PageHeader } from '@/components/app/page-header';
import { StatCard } from '@/components/app/stat-card';
import { EmptyState, ErrorState } from '@/components/app/states';

const monthShort = (s: string) =>
  new Date(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, 1).toLocaleDateString('en-GB', {
    month: 'short',
  });

const tooltipStyle = {
  background: 'var(--popover)',
  border: '1px solid var(--border)',
  borderRadius: 8,
  fontSize: 12,
  color: 'var(--popover-foreground)',
};

export default function SpendingPage() {
  const [months, setMonths] = useState(6);
  const q = usePortalSpending(months);
  const d = q.data;
  const topCat = d?.categories[0]?.amount ?? 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Spending"
        description="What you buy on baki and how fast you pay it back."
        actions={
          <Tabs value={String(months)} onValueChange={(v) => setMonths(Number(v))}>
            <TabsList>
              <TabsTrigger value="3">3 months</TabsTrigger>
              <TabsTrigger value="6">6 months</TabsTrigger>
              <TabsTrigger value="12">12 months</TabsTrigger>
            </TabsList>
          </Tabs>
        }
      />
      {q.isError ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : !d ? (
        <div className="space-y-4">
          <Skeleton className="h-28 w-full rounded-xl" />
          <Skeleton className="h-72 w-full rounded-xl" />
        </div>
      ) : d.summary.bills === 0 ? (
        <Card>
          <EmptyState icon={ShoppingBasket} title="No baki in this period" />
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard
              label="Bought on baki"
              value={<Money value={d.summary.credit} />}
              hint={`${d.summary.bills} bills`}
            />
            <StatCard
              label="Paid back"
              value={
                <Money value={d.monthly.reduce((s, m) => s + m.paid, 0)} className="text-success" />
              }
              hint={`last ${months} months`}
            />
            <StatCard label="Average bill" value={<Money value={d.summary.avgBill ?? 0} />} />
            <StatCard
              label="Shops"
              value={<span className="tabular">{d.shops.length}</span>}
              hint={d.shops[0] ? `most at ${d.shops[0].shopName}` : undefined}
            />
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Bought vs paid, each month</CardTitle>
              <CardDescription>
                When the green bar is taller you paid off more than you bought.
              </CardDescription>
            </CardHeader>
            <CardContent className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={d.monthly.map((m) => ({ ...m, label: monthShort(m.month) }))}
                  margin={{ left: -8, right: 8 }}
                >
                  <CartesianGrid vertical={false} stroke="var(--border)" />
                  <XAxis
                    dataKey="label"
                    tickLine={false}
                    axisLine={false}
                    fontSize={11}
                    stroke="var(--muted-foreground)"
                  />
                  <YAxis
                    tickLine={false}
                    axisLine={false}
                    fontSize={11}
                    stroke="var(--muted-foreground)"
                    tickFormatter={(v) => formatTakaCompact(Number(v))}
                  />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    cursor={{ fill: 'var(--muted)', opacity: 0.6 }}
                    formatter={(v, name) => [
                      formatTaka(Number(v)),
                      name === 'credit' ? 'Bought on baki' : 'Paid',
                    ]}
                  />
                  <Legend
                    formatter={(v) => (v === 'credit' ? 'Bought on baki' : 'Paid')}
                    wrapperStyle={{ fontSize: 12 }}
                  />
                  <Bar
                    dataKey="credit"
                    fill="var(--chart-2)"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={26}
                  />
                  <Bar dataKey="paid" fill="var(--chart-1)" radius={[4, 4, 0, 0]} maxBarSize={26} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <PieChart className="size-4 text-muted-foreground" /> By category
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {d.categories.map((c) => (
                  <div key={c.category} className="space-y-1">
                    <div className="flex justify-between gap-3 text-sm">
                      <span className="min-w-0 truncate">
                        {c.category}
                        {c.banglaName && (
                          <span className="font-bangla ml-1.5 text-muted-foreground">
                            {c.banglaName}
                          </span>
                        )}
                      </span>
                      <Money value={c.amount} className="font-medium" />
                    </div>
                    <Progress value={topCat ? (100 * c.amount) / topCat : 0} className="h-1.5" />
                  </div>
                ))}
              </CardContent>
            </Card>
            <Card className="gap-0 p-0">
              <CardHeader className="pt-6">
                <CardTitle className="flex items-center gap-2 text-base">
                  <ShoppingBasket className="size-4 text-muted-foreground" /> What you buy most
                </CardTitle>
              </CardHeader>
              <CardContent className="divide-y p-0">
                {d.products.map((p, i) => (
                  <div key={p.name} className="flex items-center gap-3 px-6 py-2.5 text-sm">
                    <span className="tabular w-5 text-muted-foreground">{i + 1}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">
                        {p.name}
                        {p.banglaName && (
                          <span className="font-bangla ml-1.5 font-normal text-muted-foreground">
                            {p.banglaName}
                          </span>
                        )}
                      </span>
                      <span className="tabular block text-xs text-muted-foreground">
                        {p.qty} {p.unit} · on {p.times} bill{p.times === 1 ? '' : 's'}
                      </span>
                    </span>
                    <Money value={p.amount} className="font-medium" />
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
