// every shop on the platform. verification itself happens in the Verifications queue
import { useState } from 'react';
import { Link } from 'react-router';
import { ChevronRight, MapPin, Search, Store, UserRound } from 'lucide-react';
import { formatDate, VERIFICATION_STATUS_LABEL, type VerificationStatus } from '@dokankhata/shared';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAdminShops } from '@/api/queries/admin';
import { Money } from '@/components/app/money';
import { PageHeader } from '@/components/app/page-header';
import { EmptyState, ErrorState } from '@/components/app/states';
import { Pill } from '@/components/app/status-badge';
import { useDebounced } from '@/hooks/use-debounced';

type Status = 'pending' | 'active' | 'suspended' | 'closed';
export const SHOP_TONE = {
  pending: 'amber',
  active: 'green',
  suspended: 'red',
  closed: 'gray',
} as const;

export default function ShopsPage() {
  const [tab, setTab] = useState<Status | 'all'>('all');
  const [search, setSearch] = useState('');
  const q = useDebounced(search.trim(), 250);
  const shops = useAdminShops(tab === 'all' ? undefined : tab, q);

  return (
    <div>
      <PageHeader
        title="All shops"
        description="Every shop on DokanKhata. Open one to see its numbers, staff and history, or to suspend it."
      />
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <Tabs value={tab} onValueChange={(v) => setTab(v as Status | 'all')}>
            <TabsList className="w-max">
              <TabsTrigger value="all">All</TabsTrigger>
              <TabsTrigger value="active">Live</TabsTrigger>
              <TabsTrigger value="pending">Not verified</TabsTrigger>
              <TabsTrigger value="suspended">Suspended</TabsTrigger>
              <TabsTrigger value="closed">Closed</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Shop, owner, phone or licence"
            className="pl-9"
          />
        </div>
      </div>

      {shops.isError ? (
        <ErrorState error={shops.error} onRetry={() => shops.refetch()} />
      ) : shops.isPending ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-20 w-full rounded-xl" />
          ))}
        </div>
      ) : shops.data.length === 0 ? (
        <Card>
          <EmptyState icon={Store} title="No shops here" description="Try another tab or search." />
        </Card>
      ) : (
        <Card className="gap-0 divide-y p-0">
          {shops.data.map((s) => (
            <Link
              key={s.shopId}
              to={`/admin/shops/${s.shopId}`}
              className="flex items-center gap-4 px-5 py-4 transition-colors hover:bg-muted/50"
            >
              <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                <Store className="size-5" />
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-medium">{s.name}</p>
                  <Pill t={SHOP_TONE[s.status as Status] ?? 'gray'}>{s.status}</Pill>
                  {s.status === 'pending' && (
                    <span className="text-xs text-muted-foreground">
                      {s.verificationStatus
                        ? `Last request: ${VERIFICATION_STATUS_LABEL[s.verificationStatus as VerificationStatus].toLowerCase()}`
                        : 'Hasn’t applied yet'}
                    </span>
                  )}
                </div>
                <p className="flex flex-wrap gap-x-4 gap-y-0.5 text-sm text-muted-foreground">
                  <span className="flex items-center gap-1">
                    <UserRound className="size-3.5" /> {s.ownerName}
                  </span>
                  <span className="flex items-center gap-1">
                    <MapPin className="size-3.5" /> {s.areaName}, {s.district}
                  </span>
                </p>
                {s.statusNote && (s.status === 'suspended' || s.status === 'closed') && (
                  <p className="text-xs text-destructive">“{s.statusNote}”</p>
                )}
              </div>
              <div className="hidden shrink-0 text-right text-sm sm:block">
                <Money value={s.outstanding} className="font-medium" />
                <p className="text-xs text-muted-foreground">
                  {s.customers} customers · since {formatDate(s.createdAt)}
                </p>
              </div>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
            </Link>
          ))}
        </Card>
      )}
    </div>
  );
}
