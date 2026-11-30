// every login on the platform. click a person for their shops, sessions and logins, and to
// reset their password or log them out. suspending someone also logs them out everywhere
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import type { ColumnDef } from '@tanstack/react-table';
import { Ban, KeyRound, LogOut, RotateCcw, Search } from 'lucide-react';
import { toast } from 'sonner';
import {
  ADMIN_ROLE_LABEL,
  can,
  formatDate,
  formatDateTime,
  LOGIN_FAILURE_LABEL,
  USER_ROLES,
  type AdminRole,
  type LoginFailureReason,
} from '@dokankhata/shared';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { errorMessage } from '@/api/client';
import {
  useAdminUser,
  useAdminUsers,
  useLogoutUser,
  useResetPassword,
  useSetUserStatus,
} from '@/api/queries/admin';
import { TempPasswordDialog } from '@/components/app/temp-password-dialog';
import { describeDevice, timeAgo } from '@/lib/device';
import { useAuth } from '@/auth/auth';
import { ConfirmDialog } from '@/components/app/confirm-dialog';
import { DataTable } from '@/components/app/data-table';
import { PageHeader } from '@/components/app/page-header';
import { EmptyState, ErrorState } from '@/components/app/states';
import { Pill } from '@/components/app/status-badge';
import { initials } from '@/components/app/user-menu';
import { useDebounced } from '@/hooks/use-debounced';

type Role = (typeof USER_ROLES)[number];
type UserRow = NonNullable<ReturnType<typeof useAdminUsers>['data']>['rows'][number];

const ROLE_TONE = { owner: 'blue', staff: 'gray', customer: 'green', admin: 'amber' } as const;
const PAGE = 50;

// side panel for one person
function UserSheet({ userId, onClose }: { userId: number | null; onClose: () => void }) {
  const { user: me } = useAuth();
  const detail = useAdminUser(userId);
  const reset = useResetPassword();
  const logout = useLogoutUser();
  const setStatus = useSetUserStatus();
  const [temp, setTemp] = useState<string | null>(null);
  const d = detail.data;
  const isAdminTarget = d?.user.role === 'admin';
  const allowed =
    can(me?.adminRole, 'manage_users') && (!isAdminTarget || can(me?.adminRole, 'manage_admins'));
  const self = d?.user.userId === me?.userId;

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      toast.success(ok);
    } catch (e) {
      toast.error('Could not do that', { description: errorMessage(e) });
    }
  };

  return (
    <Sheet open={userId !== null} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
        {!d ? (
          <div className="space-y-3 p-6">
            <Skeleton className="h-8 w-48" />
            <Skeleton className="h-40 w-full" />
          </div>
        ) : (
          <>
            <SheetHeader>
              <SheetTitle className="flex flex-wrap items-center gap-2">
                {d.user.fullName}
                <Pill t={ROLE_TONE[d.user.role as Role] ?? 'gray'}>
                  {d.user.adminRole ? ADMIN_ROLE_LABEL[d.user.adminRole as AdminRole] : d.user.role}
                </Pill>
                {d.user.status !== 'active' && <Pill t="red">suspended</Pill>}
              </SheetTitle>
              <SheetDescription>
                <span className="tabular">{d.user.phone}</span>
                {d.user.email && ` · ${d.user.email}`} · joined {formatDate(d.user.createdAt)}
              </SheetDescription>
            </SheetHeader>
            <div className="space-y-6 px-4 pb-6">
              {allowed && !self && (
                <div className="flex flex-wrap gap-2">
                  <ConfirmDialog
                    title={`Reset ${d.user.fullName}'s password?`}
                    description="They'll be logged out everywhere and get a temporary password from you."
                    confirmLabel="Reset password"
                    onConfirm={() =>
                      run(async () => {
                        const r = await reset.mutateAsync(d.user.userId);
                        setTemp(r.tempPassword);
                      }, 'Password reset')
                    }
                    trigger={
                      <Button size="sm" variant="outline">
                        <KeyRound /> Reset password
                      </Button>
                    }
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!d.sessions.length || logout.isPending}
                    onClick={() =>
                      run(
                        () => logout.mutateAsync(d.user.userId),
                        `${d.user.fullName} is logged out everywhere`,
                      )
                    }
                  >
                    <LogOut /> Log out everywhere
                  </Button>
                  {d.user.status === 'active' ? (
                    <ConfirmDialog
                      title={`Suspend ${d.user.fullName}?`}
                      description="They'll be logged out on every device and can't log in until you reactivate them."
                      confirmLabel="Suspend"
                      destructive
                      onConfirm={() =>
                        run(
                          () =>
                            setStatus.mutateAsync({ userId: d.user.userId, status: 'suspended' }),
                          'Suspended',
                        )
                      }
                      trigger={
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-destructive hover:text-destructive"
                        >
                          <Ban /> Suspend
                        </Button>
                      }
                    />
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        run(
                          () => setStatus.mutateAsync({ userId: d.user.userId, status: 'active' }),
                          'They can log in again',
                        )
                      }
                    >
                      <RotateCcw /> Reactivate
                    </Button>
                  )}
                </div>
              )}

              <section className="space-y-2">
                <h3 className="text-sm font-semibold">Shops</h3>
                {d.shops.length === 0 && <p className="text-sm text-muted-foreground">None.</p>}
                {d.shops.map((s, i) => (
                  <Link
                    key={i}
                    to={`/admin/shops/${s.shopId}`}
                    className="flex items-center justify-between rounded-lg border px-3 py-2 text-sm hover:bg-muted/50"
                  >
                    <span className="truncate">{s.name}</span>
                    <span className="flex shrink-0 gap-1.5">
                      <Pill t="gray">{s.role}</Pill>
                      {s.leftOn && <Pill t="gray">left</Pill>}
                    </span>
                  </Link>
                ))}
              </section>

              <section className="space-y-2">
                <h3 className="text-sm font-semibold">Logged in on ({d.sessions.length})</h3>
                {d.sessions.length === 0 && (
                  <p className="text-sm text-muted-foreground">No active sessions.</p>
                )}
                {d.sessions.map((s) => (
                  <p key={s.sessionId} className="text-sm">
                    {describeDevice(s.userAgent)}{' '}
                    <span className="text-muted-foreground">
                      · {s.ipAddress ?? 'local'} · active {timeAgo(s.lastSeenAt)}
                    </span>
                  </p>
                ))}
              </section>

              <section className="space-y-2">
                <h3 className="text-sm font-semibold">Recent logins</h3>
                {d.logins.length === 0 && (
                  <p className="text-sm text-muted-foreground">Never logged in.</p>
                )}
                {d.logins.map((l) => (
                  <div key={l.eventId} className="flex items-center gap-2 text-sm">
                    {l.success ? (
                      <Pill t="green">OK</Pill>
                    ) : (
                      <Pill t="red">
                        {LOGIN_FAILURE_LABEL[l.failureReason as LoginFailureReason] ?? 'Failed'}
                      </Pill>
                    )}
                    <span className="min-w-0 flex-1 truncate text-muted-foreground">
                      {describeDevice(l.userAgent)} · {l.ipAddress ?? 'local'}
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {formatDateTime(l.createdAt)}
                    </span>
                  </div>
                ))}
              </section>
            </div>
          </>
        )}
        <TempPasswordDialog
          password={temp}
          name={d?.user.fullName ?? ''}
          onClose={() => setTemp(null)}
        />
      </SheetContent>
    </Sheet>
  );
}

export default function UsersPage() {
  const { user: me } = useAuth();
  const [params] = useSearchParams();
  const [search, setSearch] = useState(params.get('q') ?? '');
  const [openUser, setOpenUser] = useState<number | null>(null);
  const [role, setRole] = useState<Role | 'all'>('all');
  const [status, setStatus] = useState<'active' | 'suspended' | 'all'>('all');
  const [offset, setOffset] = useState(0);
  const q = useDebounced(search.trim(), 250);

  const users = useAdminUsers({
    q,
    role: role === 'all' ? undefined : role,
    status: status === 'all' ? undefined : status,
    offset,
  });
  const setUserStatus = useSetUserStatus();

  const change = async (u: UserRow, next: 'active' | 'suspended') => {
    try {
      await setUserStatus.mutateAsync({ userId: u.userId, status: next });
      toast.success(
        next === 'suspended'
          ? `${u.fullName} is suspended and logged out`
          : `${u.fullName} can log in again`,
      );
    } catch (e) {
      toast.error('Could not change the account', { description: errorMessage(e) });
    }
  };

  const columns = useMemo<ColumnDef<UserRow>[]>(
    () => [
      {
        accessorKey: 'fullName',
        header: 'Name',
        cell: ({ row }) => (
          <div className="flex items-center gap-3">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
              {initials(row.original.fullName)}
            </span>
            <div className="min-w-0">
              <p className="truncate font-medium">{row.original.fullName}</p>
              <p className="tabular truncate text-xs text-muted-foreground">
                {row.original.phone}
                {row.original.email && ` · ${row.original.email}`}
              </p>
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'role',
        header: 'Role',
        cell: ({ row }) => (
          <Pill t={ROLE_TONE[row.original.role as Role] ?? 'gray'}>
            {row.original.adminRole
              ? ADMIN_ROLE_LABEL[row.original.adminRole as AdminRole]
              : row.original.role}
          </Pill>
        ),
      },
      {
        accessorKey: 'shops',
        header: 'Shop',
        cell: ({ row }) => (
          <span className="block max-w-48 truncate text-muted-foreground">
            {row.original.shops ?? '—'}
          </span>
        ),
      },
      {
        accessorKey: 'lastLoginAt',
        header: 'Last login',
        cell: ({ row }) => (
          <span className="text-muted-foreground">
            {row.original.lastLoginAt ? formatDateTime(row.original.lastLoginAt) : 'Never'}
          </span>
        ),
      },
      {
        accessorKey: 'createdAt',
        header: 'Joined',
        cell: ({ row }) => (
          <span className="text-muted-foreground">{formatDate(row.original.createdAt)}</span>
        ),
      },
      {
        id: 'actions',
        header: () => <span className="sr-only">Actions</span>,
        // clicks here shouldn't also open the side panel
        cell: ({ row }) => (
          <div onClick={(e) => e.stopPropagation()}>
            {(() => {
              const u = row.original;
              if (u.userId === me?.userId)
                return <span className="text-xs text-muted-foreground">You</span>;
              if (
                !can(me?.adminRole, 'manage_users') ||
                (u.role === 'admin' && !can(me?.adminRole, 'manage_admins'))
              )
                return null;
              return u.status === 'active' ? (
                <ConfirmDialog
                  title={`Suspend ${u.fullName}?`}
                  description="They'll be logged out on every device and can't log in until you reactivate them. Their records stay."
                  confirmLabel="Suspend"
                  destructive
                  onConfirm={() => change(u, 'suspended')}
                  trigger={
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-muted-foreground hover:text-destructive"
                    >
                      <Ban /> Suspend
                    </Button>
                  }
                />
              ) : (
                <Button size="sm" variant="outline" onClick={() => change(u, 'active')}>
                  <RotateCcw /> Reactivate
                </Button>
              );
            })()}
          </div>
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [me?.userId, me?.adminRole],
  );

  const total = users.data?.total ?? 0;

  return (
    <div>
      <PageHeader
        title="Users"
        description="Owners, staff, customers and admins. Click someone to see their sessions and logins, reset their password or log them out."
      />
      <UserSheet userId={openUser} onClose={() => setOpenUser(null)} />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setOffset(0);
            }}
            placeholder="Name, phone or email"
            className="pl-9"
          />
        </div>
        <Select
          value={role}
          onValueChange={(v) => {
            setRole(v as Role | 'all');
            setOffset(0);
          }}
        >
          <SelectTrigger className="w-full sm:w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All roles</SelectItem>
            {USER_ROLES.map((r) => (
              <SelectItem key={r} value={r} className="capitalize">
                {r}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={status}
          onValueChange={(v) => {
            setStatus(v as typeof status);
            setOffset(0);
          }}
        >
          <SelectTrigger className="w-full sm:w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Any status</SelectItem>
            <SelectItem value="active">Active</SelectItem>
            <SelectItem value="suspended">Suspended</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {users.isError ? (
        <ErrorState error={users.error} onRetry={() => users.refetch()} />
      ) : (
        <DataTable
          columns={columns}
          data={users.data?.rows}
          loading={users.isPending}
          onRowClick={(u) => setOpenUser(u.userId)}
          empty={
            <EmptyState title="No one matches" description="Try a different name or filter." />
          }
        />
      )}

      {total > PAGE && (
        <div className="mt-4 flex items-center justify-between text-sm text-muted-foreground">
          <span className="tabular">
            {offset + 1}–{Math.min(offset + PAGE, total)} of {total}
          </span>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={offset === 0}
              onClick={() => setOffset((o) => Math.max(0, o - PAGE))}
            >
              Previous
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={offset + PAGE >= total}
              onClick={() => setOffset((o) => o + PAGE)}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
