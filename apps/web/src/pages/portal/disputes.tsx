// every dispute about my bills: open ones first, with the shop's answer once it's decided
import { Link } from 'react-router';
import { ChevronRight, Plus, ShieldAlert } from 'lucide-react';
import { formatDate, formatDateTime } from '@dokankhata/shared';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { usePortalDisputes } from '@/api/queries/portal';
import { Money } from '@/components/app/money';
import { PageHeader } from '@/components/app/page-header';
import { StatusPillFor } from '@/components/app/portal-ui';
import { EmptyState, ErrorState } from '@/components/app/states';

export default function PortalDisputesPage() {
  const list = usePortalDisputes();
  return (
    <div>
      <PageHeader
        title="Disputes"
        description="A bill you think is wrong. While it's open the bill is on hold: it isn't counted late and payments skip it."
        actions={
          <Button asChild>
            <Link to="/me/disputes/new">
              <Plus /> Report a bill
            </Link>
          </Button>
        }
      />
      {list.isError ? (
        <ErrorState error={list.error} onRetry={() => list.refetch()} />
      ) : list.isPending ? (
        <Skeleton className="h-64 w-full rounded-xl" />
      ) : list.data.length === 0 ? (
        <Card>
          <EmptyState
            icon={ShieldAlert}
            title="No disputes"
            description="If a bill has something you didn't buy or the wrong price, report it and the shop will check."
          />
        </Card>
      ) : (
        <Card className="gap-0 divide-y p-0">
          {list.data.map((d) => (
            <Link
              key={d.disputeId}
              to={`/me/bills/${d.saleId}`}
              className="flex items-start gap-3 px-4 py-4 hover:bg-muted/50"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                  Bill #{d.saleId} · {d.shopName} <StatusPillFor kind="dispute" status={d.status} />
                </p>
                <p className="text-sm">“{d.reason}”</p>
                {d.resolution && (
                  <p className="text-sm text-muted-foreground">
                    {d.resolvedByName ?? 'Shop'}: “{d.resolution}”
                  </p>
                )}
                <p className="text-xs text-muted-foreground">
                  Bill of <Money value={d.saleTotal} /> from {formatDate(d.soldAt)} · raised{' '}
                  {formatDateTime(d.raisedAt)}
                  {d.resolvedAt && ` · decided ${formatDate(d.resolvedAt)}`}
                </p>
              </div>
              <ChevronRight className="mt-1 size-4 shrink-0 text-muted-foreground" />
            </Link>
          ))}
        </Card>
      )}
    </div>
  );
}
