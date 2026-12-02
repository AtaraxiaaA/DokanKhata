// credit by product (Q15): what people buy on baki
import { useMemo, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ShoppingBasket } from 'lucide-react';
import { formatTaka } from '@dokankhata/shared';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useProductReport } from '@/api/queries/reports';
import { DataTable } from '@/components/app/data-table';
import { Money } from '@/components/app/money';
import { PageHeader } from '@/components/app/page-header';
import { EmptyState, ErrorState } from '@/components/app/states';

type ProductRow = NonNullable<ReturnType<typeof useProductReport>['data']>['products'][number];

export default function CreditByProductPage() {
  // TODO: same shopId as the other shop pages (1 = Rahim General Store)
  const shopId = 1;
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const report = useProductReport(shopId, from, to);

  const categories = report.data?.categories ?? [];

  const columns = useMemo<ColumnDef<ProductRow>[]>(
    () => [
      {
        accessorKey: 'name',
        header: 'Product',
        cell: ({ row }) => (
          <div>
            <p className="font-medium">
              {row.original.name}{' '}
              <span className="text-xs font-normal text-muted-foreground">
                {row.original.brand}
              </span>
            </p>
            <p className="text-xs text-muted-foreground">
              {row.original.banglaName} · {row.original.category}
            </p>
          </div>
        ),
      },
      {
        accessorKey: 'qty',
        header: () => <div className="text-right">Quantity</div>,
        cell: ({ row }) => (
          <div className="tabular text-right">
            {row.original.qty} <span className="text-xs text-muted-foreground">{row.original.unit}</span>
          </div>
        ),
      },
      {
        accessorKey: 'amount',
        header: () => <div className="text-right">Amount</div>,
        cell: ({ row }) => (
          <div className="text-right font-medium">
            <Money value={row.original.amount} />
          </div>
        ),
      },
      {
        accessorKey: 'sales',
        header: () => <div className="text-right">Sales</div>,
        cell: ({ row }) => <div className="tabular text-right">{row.original.sales}</div>,
      },
      {
        accessorKey: 'customers',
        header: () => <div className="text-right">Customers</div>,
        cell: ({ row }) => <div className="tabular text-right">{row.original.customers}</div>,
      },
    ],
    [],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Credit by product"
        description="What people buy on baki."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1 text-sm text-muted-foreground">
              From
              <input
                type="date"
                className="h-9 rounded-md border bg-background px-2 text-sm text-foreground"
                value={from}
                max={to || undefined}
                onChange={(e) => setFrom(e.target.value)}
              />
            </label>
            <label className="flex items-center gap-1 text-sm text-muted-foreground">
              To
              <input
                type="date"
                className="h-9 rounded-md border bg-background px-2 text-sm text-foreground"
                value={to}
                min={from || undefined}
                onChange={(e) => setTo(e.target.value)}
              />
            </label>
            {(from || to) && (
              <Button
                variant="ghost"
                onClick={() => {
                  setFrom('');
                  setTo('');
                }}
              >
                Clear
              </Button>
            )}
          </div>
        }
      />

      {report.isError ? (
        <ErrorState error={report.error} onRetry={() => report.refetch()} />
      ) : (
        <>
          <Card className="gap-4 p-5">
            <div>
              <h2 className="font-medium">Credit by category</h2>
              <p className="text-sm text-muted-foreground">
                Biggest first. The percentage is the share of all credit sold.
              </p>
            </div>
            {report.isPending ? (
              <Skeleton className="h-72 w-full" />
            ) : categories.length === 0 ? (
              <EmptyState icon={ShoppingBasket} title="No credit sales in this period" />
            ) : (
              <div style={{ height: categories.length * 36 + 32 }} className="w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={categories}
                    layout="vertical"
                    margin={{ top: 0, right: 48, bottom: 0, left: 0 }}
                  >
                    <CartesianGrid horizontal={false} stroke="var(--border)" strokeWidth={1} />
                    <XAxis
                      type="number"
                      tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v: number) => `${Math.round(v / 1000)}k`}
                    />
                    <YAxis
                      type="category"
                      dataKey="category"
                      width={140}
                      tick={{ fontSize: 12, fill: 'var(--foreground)' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      formatter={(v: unknown) => formatTaka(Number(v))}
                      cursor={{ fill: 'var(--muted)', opacity: 0.6 }}
                      contentStyle={{
                        background: 'var(--popover)',
                        border: '1px solid var(--border)',
                        borderRadius: 8,
                        fontSize: 12,
                      }}
                    />
                    <Bar
                      dataKey="amount"
                      name="Amount"
                      fill="var(--chart-1)"
                      radius={[0, 4, 4, 0]}
                      maxBarSize={22}
                      isAnimationActive={false}
                    >
                      <LabelList
                        dataKey="sharePct"
                        position="right"
                        formatter={(v: unknown) => `${v ?? 0}%`}
                        style={{ fontSize: 12, fill: 'var(--foreground)' }}
                        className="tabular"
                      />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>

          <DataTable
            columns={columns}
            data={report.data?.products}
            loading={report.isPending}
            empty={<EmptyState icon={ShoppingBasket} title="No products sold on credit" />}
          />
        </>
      )}
    </div>
  );
}