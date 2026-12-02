// collection trends (Q8, Q9): credit given vs collected per month, plus festival credit
import { useMemo } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { TrendingUp } from 'lucide-react';
import { formatTaka } from '@dokankhata/shared';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useFestival, useTrend } from '@/api/queries/reports';
import { DataTable } from '@/components/app/data-table';
import { Money } from '@/components/app/money';
import { PageHeader } from '@/components/app/page-header';
import { EmptyState, ErrorState } from '@/components/app/states';
import { Pill } from '@/components/app/status-badge';

type Row = NonNullable<ReturnType<typeof useTrend>['data']>[number];

function festivalDate(d: string) {
  return new Date(`${d}T00:00:00`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

// '2026-08-01' -> 'Aug 26'
function monthLabel(month: string) {
  return new Date(`${month}T00:00:00`).toLocaleDateString('en-US', {
    month: 'short',
    year: '2-digit',
  });
}

function pct(v: number | null) {
  if (v == null) return <span className="text-muted-foreground">–</span>;
  return (
    <span className={`tabular ${v < 0 ? 'text-destructive' : ''}`}>
      {v > 0 ? '+' : ''}
      {v}%
    </span>
  );
}

export default function TrendsReportPage() {
  // TODO: same shopId as the other shop pages (1 = Rahim General Store)
  const shopId = 1;
  const trend = useTrend(shopId, 6);
  const festival = useFestival(shopId);

  const chartData = useMemo(
    () =>
      (trend.data ?? []).map((r) => ({
        label: monthLabel(r.month),
        'Credit given': r.creditGiven,
        Collected: r.collected,
      })),
    [trend.data],
  );

  const columns = useMemo<ColumnDef<Row>[]>(
    () => [
      {
        accessorKey: 'month',
        header: 'Month',
        cell: ({ row }) => <span className="font-medium">{monthLabel(row.original.month)}</span>,
      },
      {
        accessorKey: 'creditGiven',
        header: () => <div className="text-right">Credit given</div>,
        cell: ({ row }) => (
          <div className="text-right">
            <Money value={row.original.creditGiven} />
          </div>
        ),
      },
      {
        accessorKey: 'creditChangePct',
        header: () => <div className="text-right">Change</div>,
        cell: ({ row }) => <div className="text-right">{pct(row.original.creditChangePct)}</div>,
      },
      {
        accessorKey: 'collected',
        header: () => <div className="text-right">Collected</div>,
        cell: ({ row }) => (
          <div className="text-right">
            <Money value={row.original.collected} />
          </div>
        ),
      },
      {
        accessorKey: 'collectedChangePct',
        header: () => <div className="text-right">Change</div>,
        cell: ({ row }) => (
          <div className="text-right">{pct(row.original.collectedChangePct)}</div>
        ),
      },
      {
        accessorKey: 'net',
        header: () => <div className="text-right">Net baki</div>,
        cell: ({ row }) => (
          <div className="text-right">
            <Money
              value={row.original.net}
              className={row.original.net < 0 ? 'text-destructive' : undefined}
            />
          </div>
        ),
      },
      {
        accessorKey: 'salesCount',
        header: () => <div className="text-right">Sales</div>,
        cell: ({ row }) => <div className="tabular text-right">{row.original.salesCount}</div>,
      },
    ],
    [],
  );

  const hasData = (trend.data ?? []).some((r) => r.creditGiven > 0 || r.collected > 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Collection trends"
        description="Credit given vs. collected per month, with change from last month."
      />

      {trend.isError ? (
        <ErrorState error={trend.error} onRetry={() => trend.refetch()} />
      ) : (
        <>
          <Card className="gap-4 p-5">
            <div>
              <h2 className="font-medium">Credit vs collected</h2>
              <p className="text-sm text-muted-foreground">
                Net baki is what was added to the khata that month: credit given minus collected.
              </p>
            </div>
            {trend.isPending ? (
              <Skeleton className="h-72 w-full" />
            ) : !hasData ? (
              <EmptyState icon={TrendingUp} title="No credit or payments yet" />
            ) : (
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
                    <CartesianGrid vertical={false} stroke="var(--border)" strokeWidth={1} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      width={56}
                      tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v: number) => `${Math.round(v / 1000)}k`}
                    />
                    <Tooltip
                      formatter={(v: unknown) => formatTaka(Number(v))}
                      contentStyle={{
                        background: 'var(--popover)',
                        border: '1px solid var(--border)',
                        borderRadius: 8,
                        fontSize: 12,
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Line
                      type="monotone"
                      dataKey="Credit given"
                      stroke="var(--chart-1)"
                      strokeWidth={2}
                      dot={{ r: 3 }}
                      isAnimationActive={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="Collected"
                      stroke="var(--chart-2)"
                      strokeWidth={2}
                      dot={{ r: 3 }}
                      isAnimationActive={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>

          {(festival.data ?? []).length > 0 && (
            <Card className="gap-3 p-5">
              <div>
                <h2 className="font-medium">Festival credit</h2>
                <p className="text-sm text-muted-foreground">
                  Credit given in the 14 days before each festival, compared with a normal 14 days.
                </p>
              </div>
              <div className="space-y-3">
                {festival.data?.map((f) => (
                  <div
                    key={f.festivalId}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3"
                  >
                    <div>
                      <p className="font-medium">
                        {f.name} <span className="text-muted-foreground">{f.banglaName}</span>
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {festivalDate(f.festivalDate)} · {f.salesBefore} sales before
                      </p>
                    </div>
                    <div className="text-right text-sm">
                      <Money value={f.creditBefore} className="font-medium" />
                      <p className="text-xs text-muted-foreground">
                        normal: <Money value={f.normal14Days} />
                      </p>
                    </div>
                                      {f.timesNormal == null ? (
                      <Pill t="gray">No baseline</Pill>
                    ) : f.timesNormal >= 1.2 ? (
                      <Pill t="amber">{f.timesNormal}× normal, spike</Pill>
                    ) : (
                      <Pill t="green">{f.timesNormal}× normal</Pill>
                    )}
                  </div>
                ))}
              </div>
            </Card>
          )}

          <DataTable
            columns={columns}
            data={trend.data}
            loading={trend.isPending}
            empty={<EmptyState icon={TrendingUp} title="No months to show" />}
          />
        </>
      )}
    </div>
  );
}