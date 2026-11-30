// one shop from the admin side: numbers, owner, staff, verification and status history,
// plus suspend / reactivate / close
import { Link, useParams } from 'react-router';
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  Banknote,
  History,
  PowerOff,
  ReceiptText,
  RotateCcw,
  ShieldAlert,
  Store,
  UserRound,
  Users,
} from 'lucide-react';
import { can, formatDate, formatDateTime, VERIFICATION_STATUS_LABEL } from '@dokankhata/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useAdminShop } from '@/api/queries/admin';
import { useAuth } from '@/auth/auth';
import { Money } from '@/components/app/money';
import { PageHeader } from '@/components/app/page-header';
import { ShopStatusDialog } from '@/components/app/shop-status-dialog';
import { StatCard } from '@/components/app/stat-card';
import { ErrorState } from '@/components/app/states';
import { Pill } from '@/components/app/status-badge';
import { timeAgo } from '@/lib/device';
import { SHOP_TONE } from './shops';
import { VERIFICATION_TONE } from './verifications';

export default function AdminShopDetailPage() {
  const { shopId } = useParams();
  const q = useAdminShop(Number(shopId));
  const { user } = useAuth();

  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (q.isPending)
    return (
      <div className="space-y-4">
        <Skeleton className="h-12 w-72" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-28 rounded-xl" />
          ))}
        </div>
      </div>
    );

  const { shop, stats, staff, verifications, statusHistory } = q.data;
  const manage = can(user?.adminRole, 'manage_shops');
  const pendingRequest = verifications.find((v) => v.status === 'submitted');

  return (
    <div className="space-y-8">
      <div>
        <Link
          to="/admin/shops"
          className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" /> All shops
        </Link>
        <PageHeader
          title={
            <span className="flex flex-wrap items-center gap-2">
              {shop.name}
              <Pill t={SHOP_TONE[shop.status]}>{shop.status}</Pill>
            </span>
          }
          description={`${shop.shopType.replace('_', ' ')} · ${shop.areaName}, ${shop.thana}, ${shop.district} · since ${formatDate(shop.createdAt)}`}
          actions={
            manage && (
              <>
                {pendingRequest && (
                  <Button asChild size="sm">
                    <Link to={`/admin/verifications/${pendingRequest.verificationId}`}>
                      Review request
                    </Link>
                  </Button>
                )}
                {(shop.status === 'active' || shop.status === 'pending') && (
                  <ShopStatusDialog
                    shopId={shop.shopId}
                    shopName={shop.name}
                    action="suspend"
                    trigger={
                      <Button size="sm" variant="outline">
                        <Ban /> Suspend
                      </Button>
                    }
                  />
                )}
                {shop.status === 'suspended' && (
                  <ShopStatusDialog
                    shopId={shop.shopId}
                    shopName={shop.name}
                    action="reactivate"
                    trigger={
                      <Button size="sm" variant="outline">
                        <RotateCcw /> Reactivate
                      </Button>
                    }
                  />
                )}
                {shop.status !== 'closed' && (
                  <ShopStatusDialog
                    shopId={shop.shopId}
                    shopName={shop.name}
                    action="close"
                    trigger={
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-destructive hover:text-destructive"
                      >
                        <PowerOff /> Close
                      </Button>
                    }
                  />
                )}
              </>
            )
          }
        />
        {shop.statusNote && (shop.status === 'suspended' || shop.status === 'closed') && (
          <p className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/8 px-4 py-3 text-sm">
            <ShieldAlert className="mt-0.5 size-4 shrink-0 text-destructive" /> {shop.statusNote}
          </p>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Customers"
          icon={Users}
          value={<span className="tabular">{stats.customers}</span>}
          hint={`${stats.customersOwing} owe money`}
        />
        <StatCard
          label="Owed to the shop"
          icon={Banknote}
          value={<Money value={stats.totalOutstanding} />}
          hint={
            <>
              <Money value={stats.overdueAmount} /> overdue
            </>
          }
        />
        <StatCard
          label="Credit, last 30 days"
          icon={ReceiptText}
          value={<Money value={stats.credit30} />}
          hint={`${stats.sales30} sales`}
        />
        <StatCard
          label="Open disputes"
          icon={AlertTriangle}
          value={<span className="tabular">{stats.openDisputes}</span>}
          hint={
            <>
              collected <Money value={stats.collected30} /> in 30 days
            </>
          }
        />
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Store className="size-4 text-muted-foreground" /> Shop
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p>
              <span className="text-muted-foreground">Trade licence:</span>{' '}
              {shop.tradeLicenceNo ?? '—'}
            </p>
            <p>
              <span className="text-muted-foreground">Phone:</span>{' '}
              <span className="tabular">{shop.phone}</span>
              {shop.email && ` · ${shop.email}`}
            </p>
            <p>
              <span className="text-muted-foreground">Address:</span> {shop.address}
            </p>
            <p>
              <span className="text-muted-foreground">Credit defaults:</span>{' '}
              <Money value={shop.defaultCreditLimit} />, {shop.defaultDueDays} days
            </p>
            <p>
              <span className="text-muted-foreground">Verified:</span>{' '}
              {shop.verifiedAt ? `${formatDate(shop.verifiedAt)} by ${shop.verifiedBy}` : 'not yet'}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <UserRound className="size-4 text-muted-foreground" /> Owner
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p className="font-medium">
              {shop.ownerName} {shop.ownerStatus !== 'active' && <Pill t="red">suspended</Pill>}
            </p>
            <p className="tabular text-muted-foreground">{shop.ownerPhone}</p>
            {shop.ownerEmail && <p className="text-muted-foreground">{shop.ownerEmail}</p>}
            <p className="text-xs text-muted-foreground">
              Last login {timeAgo(shop.ownerLastLoginAt)}
            </p>
            <Button asChild variant="outline" size="sm">
              <Link to={`/admin/users?q=${shop.ownerPhone}`}>Open in Users</Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Staff ({staff.filter((s) => !s.leftOn).length} working)
          </CardTitle>
        </CardHeader>
        <CardContent className="divide-y p-0">
          {staff.length === 0 && (
            <p className="px-6 pb-4 text-sm text-muted-foreground">No staff yet.</p>
          )}
          {staff.map((s) => (
            <div key={s.userId} className="flex items-center gap-3 px-6 py-3 text-sm">
              <span className="min-w-0 flex-1 truncate font-medium">{s.fullName}</span>
              <span className="tabular hidden text-muted-foreground sm:inline">{s.phone}</span>
              <Pill t={s.staffRole === 'manager' ? 'blue' : 'gray'}>{s.staffRole}</Pill>
              {s.leftOn ? (
                <Pill t="gray">left {formatDate(s.leftOn)}</Pill>
              ) : (
                s.canGiveCredit && <Pill t="green">gives credit</Pill>
              )}
            </div>
          ))}
        </CardContent>
      </Card>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Verification requests</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {verifications.length === 0 && (
              <p className="text-sm text-muted-foreground">The owner hasn't applied yet.</p>
            )}
            {verifications.map((v) => (
              <Link
                key={v.verificationId}
                to={`/admin/verifications/${v.verificationId}`}
                className="block rounded-lg border px-4 py-3 text-sm hover:bg-muted/50"
              >
                <span className="flex flex-wrap items-center gap-2">
                  <Pill t={VERIFICATION_TONE[v.status]}>{VERIFICATION_STATUS_LABEL[v.status]}</Pill>
                  <span className="text-muted-foreground">
                    sent {formatDateTime(v.submittedAt)}
                  </span>
                </span>
                {v.reviewNote && (
                  <span className="mt-1 block text-muted-foreground">
                    {v.reviewedByName}: “{v.reviewNote}”
                  </span>
                )}
              </Link>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <History className="size-4 text-muted-foreground" /> Status changes
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {statusHistory.length === 0 && (
              <p className="text-muted-foreground">No changes since it was registered.</p>
            )}
            {statusHistory.map((h) => (
              <div key={h.logId}>
                <p>
                  <Pill t={SHOP_TONE[h.oldStatus as keyof typeof SHOP_TONE] ?? 'gray'}>
                    {h.oldStatus}
                  </Pill>{' '}
                  →{' '}
                  <Pill t={SHOP_TONE[h.newStatus as keyof typeof SHOP_TONE] ?? 'gray'}>
                    {h.newStatus}
                  </Pill>
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {h.changedBy} · {formatDateTime(h.changedAt)}
                  {h.note && ` · “${h.note}”`}
                </p>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
