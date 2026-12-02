// guarantees (jamindar): people I stand surety for at a shop, and who stands for me.
// if someone I guarantee stops paying, the shop can come to me, so their lateness shows here
import { AlertTriangle, ShieldCheck, Users } from 'lucide-react';
import { formatDate } from '@dokankhata/shared';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { usePortalGuarantees } from '@/api/queries/portal';
import { Money } from '@/components/app/money';
import { PageHeader } from '@/components/app/page-header';
import { EmptyState, ErrorState } from '@/components/app/states';
import { Pill } from '@/components/app/status-badge';
import { cn } from '@/lib/utils';

export default function GuaranteesPage() {
  const q = usePortalGuarantees();
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (q.isPending) return <Skeleton className="h-64 w-full rounded-xl" />;
  const { iGuarantee, guaranteedBy } = q.data;
  const risky = iGuarantee.filter((g) => g.maxDaysOverdue > 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Guarantees"
        description="A guarantor (jamindar) promises a shop to pay if the customer doesn't. Shops add these at the counter."
      />
      {risky.length > 0 && (
        <p className="flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/8 px-4 py-3 text-sm">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" />
          <span>
            {risky.map((g) => g.fullName).join(', ')} {risky.length === 1 ? 'is' : 'are'} late
            paying a shop where you are the guarantor. Have a word with them before the shop comes
            to you.
          </span>
        </p>
      )}

      <Card className="gap-0 p-0">
        <CardHeader className="pt-6">
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="size-4 text-muted-foreground" /> People you guarantee
          </CardTitle>
          <CardDescription>
            You could be asked to pay up to the limit if they don't.
          </CardDescription>
        </CardHeader>
        <CardContent className="divide-y p-0">
          {iGuarantee.length === 0 ? (
            <EmptyState title="You don't guarantee anyone" />
          ) : (
            iGuarantee.map((g) => {
              const used =
                g.guaranteeLimit > 0 ? Math.min(100, (100 * g.balance) / g.guaranteeLimit) : 0;
              return (
                <div key={`${g.fullName}-${g.shopName}`} className="space-y-2 px-6 py-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium">{g.fullName}</p>
                    <span className="text-sm text-muted-foreground">at {g.shopName}</span>
                    {g.maxDaysOverdue > 0 ? (
                      <Pill t="red">{g.maxDaysOverdue} days late</Pill>
                    ) : (
                      <Pill t="green">paying on time</Pill>
                    )}
                    {g.status !== 'active' && <Pill t="gray">{g.status}</Pill>}
                  </div>
                  <Progress
                    value={used}
                    className={cn(g.maxDaysOverdue > 0 && '[&>div]:bg-destructive')}
                  />
                  <p className="text-xs text-muted-foreground">
                    Owes <Money value={g.balance} /> · you cover up to{' '}
                    <Money value={g.guaranteeLimit} /> · since {formatDate(g.since)}
                  </p>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      <Card className="gap-0 p-0">
        <CardHeader className="pt-6">
          <CardTitle className="flex items-center gap-2 text-base">
            <Users className="size-4 text-muted-foreground" /> Who guarantees you
          </CardTitle>
          <CardDescription>Paying on time keeps them out of trouble too.</CardDescription>
        </CardHeader>
        <CardContent className="divide-y p-0">
          {guaranteedBy.length === 0 ? (
            <EmptyState
              title="Nobody guarantees you"
              description="Some shops ask for a guarantor before a bigger limit."
            />
          ) : (
            guaranteedBy.map((g) => (
              <div
                key={`${g.fullName}-${g.shopName}`}
                className="flex items-center gap-3 px-6 py-3 text-sm"
              >
                <span className="min-w-0 flex-1">
                  <span className="font-medium">{g.fullName}</span>
                  <span className="text-muted-foreground"> at {g.shopName}</span>
                </span>
                <span className="text-muted-foreground">
                  up to <Money value={g.guaranteeLimit} />
                </span>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
