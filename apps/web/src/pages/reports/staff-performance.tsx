// staff performance (Q13): credit given vs collected per person, and red flags
import { useMemo } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { UserRoundCheck } from 'lucide-react';
import { useStaffReport } from '@/api/queries/reports';
import { DataTable } from '@/components/app/data-table';
import { Money } from '@/components/app/money';
import { PageHeader } from '@/components/app/page-header';
import { EmptyState, ErrorState } from '@/components/app/states';
import { Pill } from '@/components/app/status-badge';

type Row = NonNullable<ReturnType<typeof useStaffReport>['data']>[number];

const ROLE_LABEL: Record<string, string> = {
  owner: 'Owner',
  manager: 'Manager',
  cashier: 'Cashier',
};

export default function StaffPerformancePage() {
  // TODO: same shopId as the other shop pages (1 = Rahim General Store)
  const shopId = 1;
  const staff = useStaffReport(shopId);

  const columns = useMemo<ColumnDef<Row>[]>(
    () => [
      {
        accessorKey: 'fullName',
        header: 'Staff',
        cell: ({ row }) => (
          <div>
            <p className="font-medium">{row.original.fullName}</p>
            <p className="text-xs text-muted-foreground">
              {ROLE_LABEL[row.original.role] ?? row.original.role}
            </p>
          </div>
        ),
      },
      {
        accessorKey: 'sales',
        header: () => <div className="text-right">Sales</div>,
        cell: ({ row }) => <div className="tabular text-right">{row.original.sales}</div>,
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
        accessorKey: 'collected',
        header: () => <div className="text-right">Collected</div>,
        cell: ({ row }) => (
          <div className="text-right">
            <Money value={row.original.collected} />
          </div>
        ),
      },
      {
        accessorKey: 'disputedSales',
        header: () => <div className="text-right">Disputed sales</div>,
        cell: ({ row }) => (
          <div className="tabular text-right">
            {row.original.disputedSales}{' '}
            <span className="text-xs text-muted-foreground">({row.original.disputePct}%)</span>
          </div>
        ),
      },
      {
        accessorKey: 'salesToBlocked',
        header: () => <div className="text-right">To blocked</div>,
        cell: ({ row }) => (
          <div
            className={`tabular text-right ${row.original.salesToBlocked > 0 ? 'text-destructive' : ''}`}
          >
            {row.original.salesToBlocked}
          </div>
        ),
      },
      {
        accessorKey: 'redFlag',
        header: 'Flag',
        cell: ({ row }) =>
          row.original.redFlag ? <Pill t="red">Red flag</Pill> : <Pill t="green">OK</Pill>,
      },
    ],
    [],
  );

  const shopAvg = staff.data?.[0]?.shopAvgDisputePct;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Staff performance"
        description={
          shopAvg != null
            ? `Credit given vs. collected per staff member, and red flags. Shop average dispute rate: ${shopAvg}%.`
            : 'Credit given vs. collected per staff member, and red flags.'
        }
      />

      {staff.isError ? (
        <ErrorState error={staff.error} onRetry={() => staff.refetch()} />
      ) : (
        <DataTable
          columns={columns}
          data={staff.data}
          loading={staff.isPending}
          empty={<EmptyState icon={UserRoundCheck} title="No sales by any staff yet" />}
        />
      )}
    </div>
  );
}