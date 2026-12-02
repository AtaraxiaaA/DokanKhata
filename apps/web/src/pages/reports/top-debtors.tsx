// top debtors (Q10): who owes the most, and for how long
import { useMemo } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { Users } from 'lucide-react';
import { useTopDebtors } from '@/api/queries/reports';
import { DataTable } from '@/components/app/data-table';
import { Money } from '@/components/app/money';
import { PageHeader } from '@/components/app/page-header';
import { EmptyState, ErrorState } from '@/components/app/states';
import { Pill } from '@/components/app/status-badge';

type Row = NonNullable<ReturnType<typeof useTopDebtors>['data']>[number];

function latePill(days: number) {
  if (days <= 0) return <Pill t="green">On time</Pill>;
  if (days <= 30) return <Pill t="amber">{days}d late</Pill>;
  return <Pill t="red">{days}d late</Pill>;
}

function trustPill(score: number | null) {
  if (score == null) return <Pill t="gray">No score</Pill>;
  if (score >= 70) return <Pill t="green">{score}</Pill>;
  if (score >= 40) return <Pill t="amber">{score}</Pill>;
  return <Pill t="red">{score}</Pill>;
}

export default function TopDebtorsPage() {
  // TODO: same shopId as the other shop pages (1 = Rahim General Store)
  const shopId = 1;
  const debtors = useTopDebtors(shopId, 10);

  const columns = useMemo<ColumnDef<Row>[]>(
    () => [
      {
        accessorKey: 'rnk',
        header: '#',
        cell: ({ row }) => <span className="tabular text-muted-foreground">{row.original.rnk}</span>,
      },
      {
        accessorKey: 'fullName',
        header: 'Customer',
        cell: ({ row }) => (
          <div>
            <p className="font-medium">{row.original.fullName}</p>
            <p className="text-xs text-muted-foreground">{row.original.phone}</p>
          </div>
        ),
      },
      {
        accessorKey: 'balance',
        header: () => <div className="text-right">Owes</div>,
        cell: ({ row }) => (
          <div className="text-right font-medium">
            <Money value={row.original.balance} />
          </div>
        ),
      },
      {
        accessorKey: 'creditLimit',
        header: () => <div className="text-right">Limit used</div>,
        cell: ({ row }) => {
          const pct =
            row.original.creditLimit > 0
              ? Math.round((row.original.balance / row.original.creditLimit) * 100)
              : 0;
          return <div className="tabular text-right">{pct}%</div>;
        },
      },
      {
        accessorKey: 'unpaidSales',
        header: () => <div className="text-right">Unpaid sales</div>,
        cell: ({ row }) => <div className="tabular text-right">{row.original.unpaidSales}</div>,
      },
      {
        accessorKey: 'maxDaysOverdue',
        header: 'Status',
        cell: ({ row }) => latePill(row.original.maxDaysOverdue),
      },
      {
        accessorKey: 'trustScore',
        header: 'Trust',
        cell: ({ row }) => trustPill(row.original.trustScore),
      },
    ],
    [],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Top debtors"
        description="The 10 biggest debtors and how long they have owed."
      />

      {debtors.isError ? (
        <ErrorState error={debtors.error} onRetry={() => debtors.refetch()} />
      ) : (
        <DataTable
          columns={columns}
          data={debtors.data}
          loading={debtors.isPending}
          empty={<EmptyState icon={Users} title="Nobody owes anything right now" />}
        />
      )}
    </div>
  );
}