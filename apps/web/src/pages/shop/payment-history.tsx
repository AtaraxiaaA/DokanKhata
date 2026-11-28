// every payment received. click a row to see which bills it cleared
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import type { ColumnDef } from '@tanstack/react-table';
import { Wallet } from 'lucide-react';
import {
  formatDateTime,
  PAYMENT_METHOD_LABEL,
  PAYMENT_METHODS,
  type PaymentMethod,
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
import { usePayments } from '@/api/queries/payments';
import { DataTable } from '@/components/app/data-table';
import { MethodBadge, useLedgerSheets } from '@/components/app/ledger-sheets';
import { Money } from '@/components/app/money';
import { PageHeader } from '@/components/app/page-header';
import { Pager } from '@/components/app/pager';
import { EmptyState, ErrorState } from '@/components/app/states';
import { useShop } from '@/lib/use-shop';

type Row = NonNullable<ReturnType<typeof usePayments>['data']>['rows'][number];
const PAGE = 50;

export default function PaymentHistoryPage() {
  const shop = useShop();
  const sheets = useLedgerSheets();
  const [method, setMethod] = useState<PaymentMethod | 'all'>('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [offset, setOffset] = useState(0);

  const q = usePayments(shop.shopId, {
    method: method === 'all' ? undefined : method,
    from: from || undefined,
    to: to || undefined,
    limit: String(PAGE),
    offset: String(offset),
  });

  const columns = useMemo<ColumnDef<Row>[]>(
    () => [
      {
        accessorKey: 'paidAt',
        header: 'Date',
        cell: ({ row }) => (
          <div>
            <p className="tabular">{formatDateTime(row.original.paidAt)}</p>
            <p className="tabular text-xs text-muted-foreground">
              Payment #{row.original.paymentId}
            </p>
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
        accessorKey: 'method',
        header: 'Method',
        cell: ({ row }) => (
          <div>
            <MethodBadge method={row.original.method} />
            {row.original.trxRef && (
              <p className="tabular text-xs text-muted-foreground">{row.original.trxRef}</p>
            )}
          </div>
        ),
      },
      {
        accessorKey: 'receivedBy',
        header: 'Received by',
        cell: ({ row }) => <span className="text-muted-foreground">{row.original.receivedBy}</span>,
      },
      {
        accessorKey: 'salesCleared',
        header: 'Bills',
        cell: ({ row }) => (
          <span className="tabular text-muted-foreground">{row.original.salesCleared}</span>
        ),
      },
      {
        accessorKey: 'amount',
        header: () => <div className="text-right">Amount</div>,
        cell: ({ row }) => (
          <div className="text-right">
            <Money value={row.original.amount} className="font-medium" />
          </div>
        ),
      },
    ],
    [],
  );

  return (
    <div>
      <PageHeader
        title="Payment history"
        description="Every payment received. Click one to see which bills it paid off."
        actions={
          <Button asChild>
            <Link to={`/shop/${shop.shopId}/payments/new`}>
              <Wallet /> Record payment
            </Link>
          </Button>
        }
      />

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="space-y-1.5">
          <Label className="text-xs text-muted-foreground">Method</Label>
          <Select
            value={method}
            onValueChange={(v) => {
              setMethod(v as typeof method);
              setOffset(0);
            }}
          >
            <SelectTrigger className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All methods</SelectItem>
              {PAYMENT_METHODS.map((m) => (
                <SelectItem key={m} value={m}>
                  {PAYMENT_METHOD_LABEL[m]}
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
            onChange={(e) => (setFrom(e.target.value), setOffset(0))}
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
            onChange={(e) => (setTo(e.target.value), setOffset(0))}
            className="w-40"
          />
        </div>
        {q.data && (
          <p className="ml-auto text-sm text-muted-foreground">
            <span className="tabular">{q.data.total}</span> payments ·{' '}
            <Money value={q.data.sumAmount} className="text-foreground" /> received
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
          onRowClick={(r) => sheets.openPayment(r.paymentId)}
          empty={
            <EmptyState
              icon={Wallet}
              title="No payments match"
              description="Try another method or date range."
            />
          }
        />
      )}
      <Pager offset={offset} pageSize={PAGE} total={q.data?.total ?? 0} onChange={setOffset} />
      {sheets.element}
    </div>
  );
}
