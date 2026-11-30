// the shop verification queue. oldest waiting first, with red flags from v_verification_queue
import { useState } from 'react';
import { Link } from 'react-router';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Clock,
  RotateCcw,
  Search,
  Store,
} from 'lucide-react';
import {
  formatDateTime,
  VERIFICATION_STATUS_LABEL,
  type VerificationStatus,
} from '@dokankhata/shared';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useVerifications } from '@/api/queries/admin';
import { PageHeader } from '@/components/app/page-header';
import { EmptyState, ErrorState } from '@/components/app/states';
import { Pill } from '@/components/app/status-badge';
import { useDebounced } from '@/hooks/use-debounced';
import { hoursLabel } from '@/lib/device';
import { cn } from '@/lib/utils';

export const VERIFICATION_TONE = {
  submitted: 'blue',
  approved: 'green',
  rejected: 'red',
  withdrawn: 'gray',
} as const;

export default function VerificationsPage() {
  const [tab, setTab] = useState<VerificationStatus | 'all'>('submitted');
  const [search, setSearch] = useState('');
  const q = useDebounced(search.trim(), 250);
  const list = useVerifications(tab === 'all' ? undefined : tab, q);
  const sla = list.data?.slaHours ?? 48;

  return (
    <div>
      <PageHeader
        title="Shop verifications"
        description={`Owners send their licence and NID details here. Check them, then approve the shop or decline it with a comment. Target: answer within ${sla} hours.`}
      />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
            <TabsList className="w-max">
              <TabsTrigger value="submitted">Waiting</TabsTrigger>
              <TabsTrigger value="approved">Approved</TabsTrigger>
              <TabsTrigger value="rejected">Declined</TabsTrigger>
              <TabsTrigger value="withdrawn">Withdrawn</TabsTrigger>
              <TabsTrigger value="all">All</TabsTrigger>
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

      {list.isError ? (
        <ErrorState error={list.error} onRetry={() => list.refetch()} />
      ) : list.isPending ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-24 w-full rounded-xl" />
          ))}
        </div>
      ) : list.data.rows.length === 0 ? (
        <Card>
          <EmptyState
            icon={tab === 'submitted' ? CheckCircle2 : Store}
            title={tab === 'submitted' ? 'Nothing waiting' : 'No requests here'}
            description={tab === 'submitted' ? 'You’re all caught up.' : undefined}
          />
        </Card>
      ) : (
        <Card className="gap-0 divide-y p-0">
          {list.data.rows.map((r) => {
            const waiting = r.status === 'submitted';
            const late = waiting && r.hoursWaiting > sla;
            const flags = [
              r.earlierRejections > 0 && `Declined ${r.earlierRejections}× before`,
              r.licenceOnOtherShops > 0 && 'Licence used by another shop',
              r.nidNameMismatches > 0 && 'NID seen under another name',
              !r.tradeLicenceNo && 'No trade licence',
            ].filter(Boolean) as string[];
            return (
              <Link
                key={r.verificationId}
                to={`/admin/verifications/${r.verificationId}`}
                className="flex items-center gap-4 px-5 py-4 transition-colors hover:bg-muted/50"
              >
                <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                  <Store className="size-5" />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium">{r.shopName}</p>
                    <Pill t={VERIFICATION_TONE[r.status]}>
                      {VERIFICATION_STATUS_LABEL[r.status]}
                    </Pill>
                    {r.earlierRejections > 0 && waiting && (
                      <Pill t="amber">
                        <RotateCcw className="size-3" /> Resubmitted
                      </Pill>
                    )}
                  </div>
                  <p className="truncate text-sm text-muted-foreground">
                    {r.ownerName} · <span className="tabular">{r.ownerPhone}</span> · {r.areaName},{' '}
                    {r.district}
                  </p>
                  {flags.length > 0 && (
                    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-warning">
                      <AlertTriangle className="size-3.5" />
                      {flags.join(' · ')}
                    </p>
                  )}
                </div>
                <div className="hidden shrink-0 text-right text-xs sm:block">
                  {waiting ? (
                    <p
                      className={cn(
                        'flex items-center gap-1',
                        late ? 'font-medium text-destructive' : 'text-muted-foreground',
                      )}
                    >
                      <Clock className="size-3.5" /> {hoursLabel(r.hoursWaiting)}
                      {late && ' · late'}
                    </p>
                  ) : (
                    <p className="text-muted-foreground">
                      {r.reviewedByName ?? '—'}
                      <br />
                      {formatDateTime(r.reviewedAt ?? r.submittedAt)}
                    </p>
                  )}
                </div>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
              </Link>
            );
          })}
        </Card>
      )}
    </div>
  );
}
