// everyone with an account at this shop, with what they owe. click a row for their khata page
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import type { ColumnDef } from '@tanstack/react-table';
import { Search, UserPlus, Users } from 'lucide-react';
import { formatDate, type CustomerBalanceRow } from '@dokankhata/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useCustomers } from '@/api/queries/customers';
import { DataTable } from '@/components/app/data-table';
import { Money } from '@/components/app/money';
import { PageHeader } from '@/components/app/page-header';
import { Pager } from '@/components/app/pager';
import { EmptyState, ErrorState } from '@/components/app/states';
import { AccountStatusBadge, Pill } from '@/components/app/status-badge';
import { TrustScoreRing } from '@/components/app/trust-score';
import { useDebounced } from '@/hooks/use-debounced';
import { useShop } from '@/lib/use-shop';
import { cn } from '@/lib/utils';

const PAGE = 50;
type Tab = 'all' | 'owing' | 'blocked';

export default function CustomersPage() {
  const shop = useShop();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<Tab>('all');
  const [offset, setOffset] = useState(0);
  const q = useDebounced(search.trim(), 250);

  const list = useCustomers(shop.shopId, {
    q: q || undefined,
    owing: tab === 'owing' ? '1' : undefined,
    status: tab === 'blocked' ? 'blocked' : undefined,
    limit: String(PAGE),
    offset: String(offset),
  });

  const columns = useMemo<ColumnDef<CustomerBalanceRow>[]>(
    () => [
      {
        accessorKey: 'fullName',
        header: 'Customer',
        cell: ({ row }) => (
          <div className="flex items-center gap-3">
            <TrustScoreRing score={row.original.trustScore} size={34} stroke={3.5} />
            <div className="min-w-0">
              <p className="truncate font-medium">{row.original.fullName}</p>
              <p className="tabular text-xs text-muted-foreground">{row.original.phone}</p>
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'balance',
        header: () => <div className="text-right">Owes</div>,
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
        id: 'limit',
        header: 'Credit used',
        cell: ({ row }) => {
          const r = row.original;
          const pct = r.creditLimit > 0 ? Math.min(100, (100 * r.balance) / r.creditLimit) : 0;
          const over = r.balance > r.creditLimit;
          return (
            <div className="w-36 space-y-1">
              <Progress
                value={pct}
                className={cn(
                  'h-1.5',
                  over ? '[&>*]:bg-destructive' : pct > 80 ? '[&>*]:bg-warning' : '',
                )}
              />
              <p className="text-xs text-muted-foreground">
                of <Money value={r.creditLimit} />
                {over && <span className="text-destructive"> · over</span>}
              </p>
            </div>
          );
        },
      },
      {
        accessorKey: 'maxDaysOverdue',
        header: 'Late',
        cell: ({ row }) =>
          row.original.maxDaysOverdue > 0 ? (
            <Pill t={row.original.maxDaysOverdue > 60 ? 'red' : 'amber'}>
              {row.original.maxDaysOverdue} days
            </Pill>
          ) : row.original.balance > 0 ? (
            <span className="text-xs text-muted-foreground">On time</span>
          ) : null,
      },
      {
        accessorKey: 'lastPurchaseAt',
        header: 'Last bought',
        cell: ({ row }) => (
          <span className="text-muted-foreground">
            {row.original.lastPurchaseAt ? formatDate(row.original.lastPurchaseAt) : '—'}
          </span>
        ),
      },
      {
        accessorKey: 'status',
        header: 'Account',
        cell: ({ row }) => <AccountStatusBadge status={row.original.status} />,
      },
    ],
    [],
  );

  return (
    <div>
      <PageHeader
        title="Customers"
        description="Everyone who buys on baki here. A customer is the same person at every shop, found by phone number."
        actions={
          <Button asChild>
            <Link to={`/shop/${shop.shopId}/customers/new`}>
              <UserPlus /> Add customer
            </Link>
          </Button>
        }
      />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs
          value={tab}
          onValueChange={(v) => {
            setTab(v as Tab);
            setOffset(0);
          }}
        >
          <TabsList>
            <TabsTrigger value="all">All</TabsTrigger>
            <TabsTrigger value="owing">Owe money</TabsTrigger>
            <TabsTrigger value="blocked">Blocked</TabsTrigger>
          </TabsList>
        </Tabs>
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setOffset(0);
            }}
            placeholder="Name or phone"
            className="pl-9"
          />
        </div>
      </div>

      {list.isError ? (
        <ErrorState error={list.error} onRetry={() => list.refetch()} />
      ) : (
        <DataTable
          columns={columns}
          data={list.data?.rows}
          loading={list.isPending}
          onRowClick={(r) => navigate(`/shop/${shop.shopId}/customers/${r.shopCustomerId}`)}
          empty={
            <EmptyState
              icon={Users}
              title={q ? 'Nobody matches that' : 'No customers here yet'}
              description={
                q
                  ? 'Try part of the name or the last digits of the phone.'
                  : 'Add your first customer to start their khata.'
              }
            />
          }
        />
      )}
      <Pager offset={offset} pageSize={PAGE} total={list.data?.total ?? 0} onChange={setOffset} />
    </div>
  );
}
