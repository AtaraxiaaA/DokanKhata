// customer home: what I owe in total and where, what's late or due soon, my trust score,
// and what happened lately. new customers with no shop yet see how to get started
import { Link } from 'react-router';
import {
  AlertTriangle,
  ArrowRight,
  ChevronRight,
  Handshake,
  Lock,
  MapPin,
  ShieldAlert,
  Smartphone,
  Store,
  Wallet,
} from 'lucide-react';
import { formatDate } from '@dokankhata/shared';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { usePortalHome } from '@/api/queries/portal';
import { useAuth } from '@/auth/auth';
import { Money } from '@/components/app/money';
import { ActivityRow, DueLabel, SectionTitle } from '@/components/app/portal-ui';
import { EmptyState, ErrorState } from '@/components/app/states';
import { Pill } from '@/components/app/status-badge';
import { TrustScoreRing, trustBand } from '@/components/app/trust-score';
import { cn } from '@/lib/utils';

function Alert({
  tone,
  icon: Icon,
  children,
  to,
}: {
  tone: 'red' | 'amber' | 'blue';
  icon: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
  to: string;
}) {
  const cls = {
    red: 'border-destructive/30 bg-destructive/8 [&>svg]:text-destructive',
    amber: 'border-warning/40 bg-warning/10 [&>svg]:text-warning',
    blue: 'border-info/30 bg-info/8 [&>svg]:text-info',
  }[tone];
  return (
    <Link
      to={to}
      className={cn(
        'flex items-center gap-3 rounded-xl border px-4 py-3 text-sm hover:opacity-90',
        cls,
      )}
    >
      <Icon className="size-4 shrink-0" />
      <span className="min-w-0 flex-1">{children}</span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
    </Link>
  );
}

export default function PortalHomePage() {
  const { user } = useAuth();
  const home = usePortalHome();
  const first = user?.fullName.split(' ')[0];

  if (home.isError) return <ErrorState error={home.error} onRetry={() => home.refetch()} />;
  if (home.isPending)
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-40 w-full rounded-2xl" />
        <div className="grid gap-4 sm:grid-cols-2">
          <Skeleton className="h-36 rounded-xl" />
          <Skeleton className="h-36 rounded-xl" />
        </div>
      </div>
    );

  const h = home.data;
  const late = h.accounts.filter((a) => a.overdueAmount > 0);
  const blocked = h.accounts.filter((a) => a.status !== 'active');
  const band = trustBand(h.trust?.score);

  // signed up but no shop has added this number yet
  if (h.accounts.length === 0)
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-semibold tracking-tight">Hi {first}</h1>
        <Card className="items-center gap-4 p-8 text-center">
          <div className="grid size-14 place-items-center rounded-2xl bg-primary/10 text-primary">
            <Smartphone className="size-6" />
          </div>
          <div className="space-y-1">
            <p className="text-lg font-semibold">No shop has added you yet</p>
            <p className="max-w-md text-sm text-muted-foreground">
              Next time you buy on baki, tell the shop to add this number. Your bills, payments and
              trust score will show up here by themselves.
            </p>
          </div>
          <p className="tabular rounded-xl border bg-muted/40 px-5 py-3 text-2xl font-semibold tracking-wider">
            {user?.phone}
          </p>
          <Button asChild variant="outline">
            <Link to="/me/account">Fill in your address</Link>
          </Button>
        </Card>
      </div>
    );

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Hi {first}</h1>
        <p className="text-sm text-muted-foreground">
          Your baki at {h.accounts.length} shop{h.accounts.length === 1 ? '' : 's'}
        </p>
      </div>

      {/* total owed */}
      <Card className="gap-0 overflow-hidden border-0 bg-primary p-0 text-primary-foreground">
        <div className="flex flex-col gap-5 p-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-sm text-primary-foreground/80">You owe in total</p>
            <p className="mt-1 text-4xl font-semibold tracking-tight">
              <Money value={h.totalOwed} />
            </p>
            <p className="mt-1 text-sm text-primary-foreground/80">
              {h.shopsOwed > 0
                ? `at ${h.shopsOwed} shop${h.shopsOwed === 1 ? '' : 's'}`
                : 'All paid up. Nice.'}
              {h.overdueAmount > 0 && (
                <>
                  {' · '}
                  <span className="font-medium text-primary-foreground">
                    <Money value={h.overdueAmount} /> late
                  </span>
                </>
              )}
            </p>
          </div>
          {h.totalOwed > 0 && (
            <div className="flex gap-2">
              <Button asChild variant="secondary">
                <Link to="/me/pay">
                  <Wallet /> Pay now
                </Link>
              </Button>
              <Button
                asChild
                variant="ghost"
                className="text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground"
              >
                <Link to="/me/promises?new=1">
                  <Handshake /> Promise
                </Link>
              </Button>
            </div>
          )}
        </div>
      </Card>

      {/* things that need attention */}
      {(late.length > 0 ||
        blocked.length > 0 ||
        h.counts.openDisputes > 0 ||
        h.counts.pendingPromises > 0) && (
        <div className="space-y-2">
          {late.map((a) => (
            <Alert
              key={a.shopCustomerId}
              tone="red"
              icon={AlertTriangle}
              to={`/me/shops/${a.shopCustomerId}`}
            >
              <Money value={a.overdueAmount} className="font-semibold" /> is late at {a.shopName}
              {a.maxDaysOverdue > 0 && ` (${a.maxDaysOverdue} days)`}. Paying it helps your trust
              score.
            </Alert>
          ))}
          {blocked.map((a) => (
            <Alert
              key={`b${a.shopCustomerId}`}
              tone="red"
              icon={Lock}
              to={`/me/shops/${a.shopCustomerId}`}
            >
              {a.shopName} has {a.status === 'blocked' ? 'paused' : 'closed'} your baki
              {a.blockedReason ? `: “${a.blockedReason}”` : '.'}
            </Alert>
          ))}
          {h.counts.openDisputes > 0 && (
            <Alert tone="amber" icon={ShieldAlert} to="/me/disputes">
              {h.counts.openDisputes} dispute{h.counts.openDisputes > 1 ? 's' : ''} waiting for the
              shop
            </Alert>
          )}
          {h.counts.pendingPromises > 0 && (
            <Alert tone="blue" icon={Handshake} to="/me/promises">
              {h.counts.pendingPromises} promise{h.counts.pendingPromises > 1 ? 's' : ''} to keep
            </Alert>
          )}
        </div>
      )}

      {/* shops */}
      <section className="space-y-3">
        <SectionTitle title="My shops" />
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2">
          {h.accounts.map((a) => {
            const used = a.creditLimit > 0 ? Math.min(100, (100 * a.balance) / a.creditLimit) : 0;
            return (
              <Link key={a.shopCustomerId} to={`/me/shops/${a.shopCustomerId}`} className="group">
                <Card className="h-full gap-4 p-5 transition-colors group-hover:border-primary/40">
                  <div className="flex items-start gap-3">
                    <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                      <Store className="size-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{a.shopName}</p>
                      <p className="flex items-center gap-1 truncate text-xs text-muted-foreground">
                        <MapPin className="size-3" /> {a.areaName}, {a.thana}
                      </p>
                    </div>
                    {a.status !== 'active' && <Pill t="red">{a.status}</Pill>}
                  </div>
                  <div className="flex items-end justify-between gap-3">
                    <div>
                      <p className="text-xs text-muted-foreground">You owe</p>
                      <Money value={a.balance} className="text-2xl font-semibold" />
                    </div>
                    <div className="text-right">
                      {a.overdueAmount > 0 ? (
                        <span className="text-xs font-medium text-destructive">
                          {a.maxDaysOverdue} days late
                        </span>
                      ) : a.nextDueDate ? (
                        <DueLabel date={a.nextDueDate} />
                      ) : (
                        <span className="text-xs text-muted-foreground">nothing due</span>
                      )}
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Progress value={used} className={cn(used >= 90 && '[&>div]:bg-destructive')} />
                    <p className="flex justify-between text-xs text-muted-foreground">
                      <span>
                        Limit <Money value={a.creditLimit} />
                      </span>
                      <span>
                        <Money value={Math.max(0, a.availableCredit)} /> left
                      </span>
                    </p>
                  </div>
                </Card>
              </Link>
            );
          })}
        </div>
      </section>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        {/* bills due */}
        <section className="space-y-3">
          <SectionTitle
            title="Late and coming up"
            description="Unpaid bills due in the next 30 days"
          />
          <Card className="gap-0 divide-y p-0">
            {h.dueSoon.length === 0 ? (
              <EmptyState
                title="Nothing due soon"
                description="No unpaid bills in the next 30 days."
              />
            ) : (
              h.dueSoon.map((b) => (
                <Link
                  key={b.saleId}
                  to={`/me/bills/${b.saleId}`}
                  className="flex items-center gap-3 px-4 py-3 hover:bg-muted/50"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      Bill #{b.saleId} · {b.shopName}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      bought {formatDate(b.soldAt)} · <DueLabel date={b.dueDate} />
                    </p>
                  </div>
                  <Money value={b.balance} className="text-sm font-medium" />
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                </Link>
              ))
            )}
          </Card>
        </section>

        {/* trust */}
        <section className="space-y-3">
          <SectionTitle title="Trust score" />
          <Link to="/me/trust">
            <Card className="items-center gap-3 p-6 text-center transition-colors hover:border-primary/40">
              <TrustScoreRing score={h.trust?.score} size={96} stroke={8} />
              <p className={cn('font-semibold', band.className)}>{band.label}</p>
              <p className="text-xs text-muted-foreground">
                Shops see this before giving you baki. Pay on time to keep it high.
              </p>
            </Card>
          </Link>
        </section>
      </div>

      <section className="space-y-3">
        <SectionTitle
          title="Recent activity"
          action={
            <Button asChild variant="ghost" size="sm">
              <Link to="/me/activity">
                See all <ArrowRight />
              </Link>
            </Button>
          }
        />
        <Card className="gap-0 divide-y p-0">
          {h.recent.map((a) => (
            <ActivityRow key={`${a.kind}-${a.refId}`} a={a} />
          ))}
        </Card>
      </section>
    </div>
  );
}
