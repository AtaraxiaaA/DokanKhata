// everything that happened on my accounts, newest first: bills, payments, returns and
// discounts, disputes, promises, and the SMS reminders shops sent me
import { useState } from 'react';
import { Bell } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { usePortalActivity, type ActivityKind } from '@/api/queries/portal';
import { PageHeader } from '@/components/app/page-header';
import { Pager } from '@/components/app/pager';
import { ActivityRow } from '@/components/app/portal-ui';
import { EmptyState, ErrorState } from '@/components/app/states';

const FILTERS: { value: 'all' | ActivityKind; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'sale', label: 'Bills' },
  { value: 'payment', label: 'Payments' },
  { value: 'reminder', label: 'Reminders' },
  { value: 'adjustment', label: 'Returns & discounts' },
  { value: 'dispute_resolved', label: 'Dispute answers' },
  { value: 'promise_resolved', label: 'Promise results' },
];

export default function PortalActivityPage() {
  const [kind, setKind] = useState<'all' | ActivityKind>('all');
  const [offset, setOffset] = useState(0);
  const feed = usePortalActivity(kind === 'all' ? undefined : kind, offset);

  return (
    <div className="max-w-3xl">
      <PageHeader
        title="Activity"
        description="Everything that happened on your accounts, at every shop."
      />
      <div className="-mx-4 mb-4 overflow-x-auto px-4 md:mx-0 md:px-0">
        <Tabs
          value={kind}
          onValueChange={(v) => {
            setKind(v as typeof kind);
            setOffset(0);
          }}
        >
          <TabsList className="w-max">
            {FILTERS.map((f) => (
              <TabsTrigger key={f.value} value={f.value}>
                {f.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>
      {feed.isError ? (
        <ErrorState error={feed.error} onRetry={() => feed.refetch()} />
      ) : feed.isPending ? (
        <Skeleton className="h-96 w-full rounded-xl" />
      ) : feed.data.rows.length === 0 ? (
        <Card>
          <EmptyState icon={Bell} title="Nothing here yet" />
        </Card>
      ) : (
        <Card className="gap-0 divide-y p-0">
          {feed.data.rows.map((a) => (
            <ActivityRow key={`${a.kind}-${a.refId}`} a={a} />
          ))}
        </Card>
      )}
      <Pager offset={offset} pageSize={30} total={feed.data?.total ?? 0} onChange={setOffset} />
    </div>
  );
}
