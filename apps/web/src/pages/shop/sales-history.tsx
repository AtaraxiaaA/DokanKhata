// every credit sale at the shop. click a row for the full bill
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import type { ColumnDef } from '@tanstack/react-table';
import { Plus, ReceiptText } from 'lucide-react';
import {
  formatDate,
  formatDateTime,
  SALE_STATUS_LABEL,
  SALE_STATUSES,
  type SaleStatus,
} from '@dokankhata/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useSales, type SalesFilter } from '@/api/queries/sales';
import { DataTable } from '@/components/app/data-table';
import { useLedgerSheets } from '@/components/app/ledger-sheets';
import { Money } from '@/components/app/money';
import { PageHeader } from '@/components/app/page-header';
import { Pager } from '@/components/app/pager';
import { EmptyState, ErrorState } from '@/components/app/states';
import { SaleStatusBadge } from '@/components/app/status-badge';
import { useShop } from '@/lib/use-shop';

type Row = NonNullable<ReturnType<typeof useSales>['data']>['rows'][number];
const PAGE = 50;

export default function SalesHistoryPage() {
  const shop = useShop();
  const sheets = useLedgerSheets();
  const [status, setStatus] = useState<SaleStatus | 'all' | 'unpaid'>('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [offset, setOffset] = useState(0);

  const filter: SalesFilter = {
    status: status === 'all' || status === 'unpaid' ? undefined : status,
    unpaid: status === 'unpaid' ? '1' : undefined,
    from: from || undefined,
    to: to || undefined,
    limit: String(PAGE),
    offset: String(offset),
  };
  const q = useSales(shop.shopId, filter);
  const reset = () => setOffset(0);

  const columns = useMemo<ColumnDef<Row>[]>(
    () => [
      {
        accessorKey: 'soldAt',
        header: 'Date',
        cell: ({ row }) => (
          <div>
            <p className="tabular">{formatDateTime(row.original.soldAt)}</p>
            <p className="tabular text-xs text-muted-foreground">Bill #{row.original.saleId}</p>
          </div>
        ),
      },
      {
        accessorKey: 'customerName',
        header: 'Customer',
        cell: ({ row }) => (
          <div>
            <p className="font-medium">{row.original.customerName}</p>
            <p className="tabular text-xs text-muted-foreground">{row.original.phone}</p>
          </div>
        ),
      },
      {
        accessorKey: 'staffName',
        header: 'Given by',
        cell: ({ row }) => <span className="text-muted-foreground">{row.original.staffName}</span>,
      },
      {
        accessorKey: 'totalAmount',
        header: () => <div className="text-right">Bill</div>,
        cell: ({ row }) => (
          <div className="text-right">
            <Money value={row.original.totalAmount} />
          </div>
        ),
      },
      {
        accessorKey: 'balance',
        header: () => <div className="text-right">Still owed</div>,
        cell: ({ row }) => (
          <div className="text-right">
            <Money
              value={row.original.balance}
              tone={row.original.balance > 0 ? 'default' : 'muted'}
              className="font-medium"
            />
          </div>
        ),
      },
      {
        accessorKey: 'dueDate',
        header: 'Due',
        cell: ({ row }) => (
          <span
            className={row.original.daysOverdue > 0 ? 'text-destructive' : 'text-muted-foreground'}
          >
            {formatDate(row.original.dueDate)}
          </span>
        ),
      },
      {
        accessorKey: 'status',
        header: 'Status',
        cell: ({ row }) => <SaleStatusBadge status={row.original.status} />,
      },
    ],
    [],
  );

  return (
    <div>
      <PageHeader
        title="Sales history"
        description="Every credit sale at this shop. Click one to see the bill and what has been paid on it."
        actions={
          shop.canGiveCredit && (
            <Button asChild>
              <Link to={`/shop/${shop.shopId}/sales/new`}>
                <Plus /> New baki
              </Link>
            </Button>
          )
        }
      />

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="space-y-1.5">
          <Label className="text-xs text-muted-foreground">Status</Label>
          <Select
            value={status}
            onValueChange={(v) => {
              setStatus(v as typeof status);
              reset();
            }}
          >
            <SelectTrigger className="w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All sales</SelectItem>
              <SelectItem value="unpaid">Not fully paid</SelectItem>
              {SALE_STATUSES.map((s) => (
                <SelectItem key={s} value={s}>
                  {SALE_STATUS_LABEL[s]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="from" className="text-xs text-muted-foreground">
            From
          </Label>
          <Input
            id="from"
            type="date"
            value={from}
            onChange={(e) => (setFrom(e.target.value), reset())}
            className="w-40"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="to" className="text-xs text-muted-foreground">
            To
          </Label>
          <Input
            id="to"
            type="date"
            value={to}
            onChange={(e) => (setTo(e.target.value), reset())}
            className="w-40"
          />
        </div>
        {q.data && (
          <p className="ml-auto text-sm text-muted-foreground">
            <span className="tabular">{q.data.total}</span> sales ·{' '}
            <Money value={q.data.sumTotal} /> billed ·{' '}
            <Money value={q.data.sumOutstanding} className="text-foreground" /> still owed
          </p>
        )}
      </div>

      {q.isError ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <DataTable
          columns={columns}
          data={q.data?.rows}
          loading={q.isPending}
          onRowClick={(r) => sheets.openSale(r.saleId)}
          empty={
            <EmptyState
              icon={ReceiptText}
              title="No sales match"
              description="Try another status or date range."
            />
          }
        />
      )}
      <Pager offset={offset} pageSize={PAGE} total={q.data?.total ?? 0} onChange={setOffset} />
      {sheets.element}
    </div>
  );
}
