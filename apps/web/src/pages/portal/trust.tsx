// my trust score: the number shops see before giving me baki, what it's made of (the same
// weights as sp_calculate_trust_score), how I do at each shop (Q5), and the perfect payer
// badge (Q17). plus a card to show at a new shop
import {
  BadgeCheck,
  CalendarClock,
  Handshake,
  Info,
  Lightbulb,
  Medal,
  Store,
  TrendingDown,
} from 'lucide-react';
import { formatDate, formatDateTime } from '@dokankhata/shared';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { usePortalTrust } from '@/api/queries/portal';
import { useAuth } from '@/auth/auth';
import { Money } from '@/components/app/money';
import { PageHeader } from '@/components/app/page-header';
import { ErrorState } from '@/components/app/states';
import { TrustScoreRing, trustBand } from '@/components/app/trust-score';
import { cn } from '@/lib/utils';

type Score = NonNullable<NonNullable<ReturnType<typeof usePortalTrust>['data']>['score']>;

// the same sums as sp_calculate_trust_score, so the breakdown adds up to the real score
function breakdown(s: Score) {
  const base = s.onTimePct ?? 60;
  const parts = [
    {
      label: 'Paying late',
      detail: `${s.avgDaysLate} days late on average`,
      lost: Math.min(s.avgDaysLate, 30) * 0.8,
      max: 24,
      tip: 'Pay each bill by its due date. Even a few days early helps.',
    },
    {
      label: 'Broken promises',
      detail: `${s.brokenPromises} in the last 6 months`,
      lost: Math.min(s.brokenPromises, 5) * 4,
      max: 20,
      tip: 'Only promise a date you can keep. Kept promises cost nothing.',
    },
    {
      label: 'Owing many shops',
      detail: `you owe ${s.shopsOwed} shop${s.shopsOwed === 1 ? '' : 's'} right now`,
      lost: Math.min(Math.max(s.shopsOwed - 1, 0), 3) * 5,
      max: 15,
      tip: 'Clear small balances at shops you rarely visit.',
    },
    {
      label: 'Bills late now',
      detail: `${s.overdueSales} overdue bill${s.overdueSales === 1 ? '' : 's'}`,
      lost: Math.min(s.overdueSales, 5) * 3,
      max: 15,
      tip: 'Pay the late bills first. The score updates tonight.',
    },
    {
      label: 'Written off',
      detail: `${s.writeOffs} bill${s.writeOffs === 1 ? '' : 's'} a shop gave up on`,
      lost: Math.min(s.writeOffs, 3) * 10,
      max: 30,
      tip: 'Write-offs weigh the most. Settle with the shop if you can.',
    },
  ];
  return { base, parts };
}

export default function TrustPage() {
  const { user } = useAuth();
  const q = usePortalTrust();

  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (q.isPending)
    return (
      <div className="space-y-4">
        <Skeleton className="h-48 w-full rounded-xl" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    );

  const { score: s, byShop, perfectPayer, firstSale } = q.data;
  const band = trustBand(s?.score);
  const b = s ? breakdown(s) : null;
  const tips = b ? b.parts.filter((p) => p.lost > 0).sort((x, y) => y.lost - x.lost) : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Trust score"
        description="Shops see this score before giving you baki. It's worked out every night from your history at every shop."
      />

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[20rem_minmax(0,1fr)]">
        <div className="space-y-4">
          <Card className="items-center gap-3 p-6 text-center">
            <TrustScoreRing score={s?.score} size={140} stroke={11} />
            <p className={cn('text-lg font-semibold', band.className)}>{band.label}</p>
            {s ? (
              <p className="text-xs text-muted-foreground">
                Updated {formatDateTime(s.calculatedAt)}
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">
                You'll get a score after your first night with a shop.
              </p>
            )}
            {perfectPayer && (
              <p className="flex items-center gap-2 rounded-full bg-success/12 px-3 py-1 text-sm font-medium text-success">
                <Medal className="size-4" /> Perfect payer
              </p>
            )}
          </Card>

          {/* to show at the counter of a new shop */}
          <Card className="gap-2 border-dashed p-5">
            <p className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
              <BadgeCheck className="size-3.5" /> Show this at a new shop
            </p>
            <p className="text-lg font-semibold">{user?.fullName}</p>
            <p className="tabular text-2xl font-semibold tracking-wider">{user?.phone}</p>
            <p className="text-sm">
              Trust score{' '}
              <span className={cn('font-semibold', band.className)}>{s?.score ?? '–'}</span>
              {firstSale && (
                <span className="text-muted-foreground">
                  {' '}
                  · on DokanKhata since {formatDate(firstSale)}
                </span>
              )}
            </p>
            <p className="text-xs text-muted-foreground">
              The shop can look you up by this number and see the same score.
            </p>
          </Card>
        </div>

        <div className="min-w-0 space-y-6">
          {s && b && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">How your {s.score} is worked out</CardTitle>
                <CardDescription>
                  Start from how often you paid on time in the last 12 months, then take off points.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between rounded-lg bg-success/8 px-4 py-3 text-sm">
                  <span>
                    <span className="font-medium">Paid on time</span>
                    <span className="block text-xs text-muted-foreground">
                      {s.onTimePct === null
                        ? 'no paid bills yet, so you start at 60'
                        : `${s.onTimePct}% of ${s.settledSales} paid bills`}
                    </span>
                  </span>
                  <span className="tabular text-lg font-semibold text-success">
                    {Math.round(b.base)}
                  </span>
                </div>
                {b.parts.map((p) => (
                  <div key={p.label} className="space-y-1.5">
                    <div className="flex items-center justify-between text-sm">
                      <span>
                        <span className="font-medium">{p.label}</span>
                        <span className="block text-xs text-muted-foreground">{p.detail}</span>
                      </span>
                      <span
                        className={cn(
                          'tabular font-semibold',
                          p.lost > 0 ? 'text-destructive' : 'text-muted-foreground',
                        )}
                      >
                        {p.lost > 0 ? `−${Math.round(p.lost * 10) / 10}` : '0'}
                      </span>
                    </div>
                    <Progress
                      value={(100 * p.lost) / p.max}
                      className="h-1.5 [&>div]:bg-destructive"
                    />
                  </div>
                ))}
                <p className="flex items-start gap-2 text-xs text-muted-foreground">
                  <Info className="mt-0.5 size-3.5 shrink-0" /> The result is rounded and kept
                  between 0 and 100. Right now you owe <Money value={s.totalOutstanding} /> in
                  total.
                </p>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Lightbulb className="size-4 text-muted-foreground" /> How to raise it
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              {tips.length === 0 ? (
                <p className="text-muted-foreground">
                  Nothing is pulling your score down. Keep paying on time.
                </p>
              ) : (
                tips.map((t) => (
                  <p key={t.label} className="flex items-start gap-2">
                    <TrendingDown className="mt-0.5 size-4 shrink-0 text-destructive" />
                    <span>
                      <span className="font-medium">{t.label}:</span> {t.tip}
                    </span>
                  </p>
                ))
              )}
              <p className="flex items-start gap-2 text-muted-foreground">
                <Handshake className="mt-0.5 size-4 shrink-0" /> Can't pay everything? Make a
                promise you can keep.
              </p>
              <p className="flex items-start gap-2 text-muted-foreground">
                <CalendarClock className="mt-0.5 size-4 shrink-0" /> Six months of buying with
                nothing ever late earns the perfect payer badge.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Store className="size-4 text-muted-foreground" /> At each shop
              </CardTitle>
              <CardDescription>Paid bills in the last 12 months</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {byShop.length === 0 && (
                <p className="text-sm text-muted-foreground">No paid bills yet.</p>
              )}
              {byShop.map((r) => (
                <div key={r.shopId} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span className="min-w-0 truncate font-medium">{r.shopName}</span>
                    <span className="tabular shrink-0 text-muted-foreground">
                      {r.onTime}/{r.settled} on time
                      {r.avgDaysLate ? ` · ${r.avgDaysLate} days late avg` : ''}
                    </span>
                  </div>
                  <Progress value={r.onTimePct ?? 0} />
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
