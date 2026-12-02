// monthly statements: frozen month-end summary per customer account
import { useMemo, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { FileText, Printer, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useGenerateStatements, useStatementMonths, useStatements } from '@/api/queries/statements';
import { DataTable } from '@/components/app/data-table';
import { Money } from '@/components/app/money';
import { PageHeader } from '@/components/app/page-header';
import { EmptyState, ErrorState } from '@/components/app/states';

type Row = NonNullable<ReturnType<typeof useStatements>['data']>[number];

// '2026-10-01' -> 'October 2026'
function monthName(month: string) {
  return new Date(`${month}T00:00:00`).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });
}

export default function StatementsPage() {
  // TODO: same shopId as the other shop pages (1 = Rahim General Store)
  const shopId = 1;
  const months = useStatementMonths(shopId);
  const [picked, setPicked] = useState<string | undefined>();
  const [search, setSearch] = useState('');

  // until someone picks a month, show the newest one that has statements
  const month = picked ?? months.data?.[0]?.month;
  const statements = useStatements(shopId, month);
  const generate = useGenerateStatements(shopId);

  const rows = useMemo(() => {
    const all = statements.data ?? [];
    const q = search.trim().toLowerCase();
    return q
      ? all.filter((r) => r.customerName.toLowerCase().includes(q) || r.phone.includes(q))
      : all;
  }, [statements.data, search]);

  const columns = useMemo<ColumnDef<Row>[]>(
    () => [
      {
        accessorKey: 'customerName',
        header: 'Customer',
        cell: ({ row }) => (
          <div>
            <p className="font-medium">{row.original.customerName}</p>
            <p className="text-xs text-muted-foreground">{row.original.phone}</p>
          </div>
        ),
      },
      {
        accessorKey: 'openingBalance',
        header: () => <div className="text-right">Opening</div>,
        cell: ({ row }) => (
          <div className="text-right">
            <Money value={row.original.openingBalance} />
          </div>
        ),
      },
      {
        accessorKey: 'creditTotal',
        header: () => <div className="text-right">Credit</div>,
        cell: ({ row }) => (
          <div className="text-right">
            <Money value={row.original.creditTotal} />
          </div>
        ),
      },
      {
        accessorKey: 'paidTotal',
        header: () => <div className="text-right">Paid</div>,
        cell: ({ row }) => (
          <div className="text-right">
            <Money value={row.original.paidTotal} />
          </div>
        ),
      },
      {
        accessorKey: 'adjustmentTotal',
        header: () => <div className="text-right">Adjustments</div>,
        cell: ({ row }) => (
          <div className="text-right">
            {row.original.adjustmentTotal > 0 ? (
              <Money value={row.original.adjustmentTotal} />
            ) : (
              <span className="text-muted-foreground">–</span>
            )}
          </div>
        ),
      },
      {
        accessorKey: 'closingBalance',
        header: () => <div className="text-right">Closing</div>,
        cell: ({ row }) => (
          <div className="text-right font-medium">
            <Money value={row.original.closingBalance} />
          </div>
        ),
      },
    ],
    [],
  );

  const generatedAt = statements.data?.[0]?.generatedAt;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Monthly statements"
        description="Frozen month-end statements per customer: opening + credit − paid − adjustments = closing."
        actions={
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <select
              className="h-9 rounded-md border bg-background px-3 text-sm"
              value={month ?? ''}
              onChange={(e) => setPicked(e.target.value)}
              disabled={!months.data?.length}
              aria-label="Statement month"
            >
              {(months.data ?? []).map((m) => (
                <option key={m.month} value={m.month}>
                  {monthName(m.month)} ({m.accounts})
                </option>
              ))}
            </select>
            <Button
              variant="outline"
              disabled={!month || generate.isPending}
              onClick={() => month && generate.mutate(month)}
            >
              <RefreshCw className={`size-4 ${generate.isPending ? 'animate-spin' : ''}`} />
              Regenerate
            </Button>
            <Button variant="outline" disabled={rows.length === 0} onClick={() => window.print()}>
              <Printer className="size-4" />
              Print
            </Button>
          </div>
        }
      />

      {generate.isError && (
        <p className="text-sm text-destructive print:hidden">
          {generate.error instanceof Error ? generate.error.message : 'Could not generate'}
        </p>
      )}

      {months.isError ? (
        <ErrorState error={months.error} onRetry={() => months.refetch()} />
      ) : months.isSuccess && months.data.length === 0 ? (
        <EmptyState icon={FileText} title="No statements yet" />
      ) : statements.isError ? (
        <ErrorState error={statements.error} onRetry={() => statements.refetch()} />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
            <input
              className="h-9 w-full max-w-xs rounded-md border bg-background px-3 text-sm"
              placeholder="Search name or phone"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {generatedAt && (
              <p className="text-xs text-muted-foreground">Generated {generatedAt}</p>
            )}
          </div>

          {month && <h2 className="hidden font-medium print:block">{monthName(month)}</h2>}

          <DataTable
            columns={columns}
            data={statements.isPending ? undefined : rows}
            loading={months.isPending || statements.isPending}
            empty={<EmptyState icon={FileText} title="No statements match" />}
          />
        </>
      )}
    </div>
  );
}