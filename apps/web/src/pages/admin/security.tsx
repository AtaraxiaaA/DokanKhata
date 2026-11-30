// login activity: every login attempt (login_events), numbers getting a lot of wrong
// passwords, and who is logged in right now (user_sessions) with a way to end a session
import { useMemo, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { Lock, Search, ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';
import {
  can,
  formatDateTime,
  LOGIN_FAILURE_LABEL,
  USER_ROLES,
  type LoginFailureReason,
} from '@dokankhata/shared';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { errorMessage } from '@/api/client';
import { useActiveSessions, useEndSession, useLoginEvents } from '@/api/queries/admin';
import { useAuth } from '@/auth/auth';
import { DataTable } from '@/components/app/data-table';
import { PageHeader } from '@/components/app/page-header';
import { Pager } from '@/components/app/pager';
import { EmptyState, ErrorState } from '@/components/app/states';
import { Pill } from '@/components/app/status-badge';
import { useDebounced } from '@/hooks/use-debounced';
import { describeDevice, timeAgo } from '@/lib/device';

type Role = (typeof USER_ROLES)[number];
type LoginRow = NonNullable<ReturnType<typeof useLoginEvents>['data']>['rows'][number];
type SessionRow = NonNullable<ReturnType<typeof useActiveSessions>['data']>[number];

const loginColumns: ColumnDef<LoginRow>[] = [
  {
    accessorKey: 'createdAt',
    header: 'When',
    cell: ({ row }) => (
      <span className="whitespace-nowrap text-muted-foreground">
        {formatDateTime(row.original.createdAt)}
      </span>
    ),
  },
  {
    accessorKey: 'success',
    header: 'Result',
    cell: ({ row }) =>
      row.original.success ? (
        <Pill t="green">Signed in</Pill>
      ) : (
        <Pill t="red">
          {LOGIN_FAILURE_LABEL[row.original.failureReason as LoginFailureReason] ?? 'Failed'}
        </Pill>
      ),
  },
  {
    accessorKey: 'identifier',
    header: 'Who',
    cell: ({ row }) => (
      <div className="min-w-0">
        <p className="truncate font-medium">{row.original.fullName ?? 'Unknown'}</p>
        <p className="tabular truncate text-xs text-muted-foreground">
          {row.original.identifier}
          {row.original.role && ` · ${row.original.role}`}
        </p>
      </div>
    ),
  },
  {
    accessorKey: 'ipAddress',
    header: 'From',
    cell: ({ row }) => (
      <div className="text-sm">
        <p>{describeDevice(row.original.userAgent)}</p>
        <p className="tabular text-xs text-muted-foreground">
          {row.original.ipAddress ?? 'local network'}
        </p>
      </div>
    ),
  },
];

function LoginHistory() {
  const [result, setResult] = useState<'all' | '0' | '1'>('all');
  const [role, setRole] = useState<Role | 'all'>('all');
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const q = useDebounced(search.trim(), 250);
  const logins = useLoginEvents({
    success: result === 'all' ? undefined : result,
    role: role === 'all' ? undefined : role,
    q,
    offset,
  });
  const suspicious = logins.data?.suspicious ?? [];

  return (
    <div className="space-y-4">
      {suspicious.length > 0 && (
        <Card className="gap-0 p-0">
          <div className="flex items-center gap-2 border-b px-5 py-3">
            <ShieldAlert className="size-4 text-warning" />
            <p className="text-sm font-semibold">Most wrong tries in the last 24 hours</p>
          </div>
          <div className="divide-y">
            {suspicious.map((s) => (
              <div key={s.identifier} className="flex items-center gap-3 px-5 py-2.5 text-sm">
                <span className="tabular min-w-0 flex-1 truncate font-medium">{s.identifier}</span>
                <span className="text-muted-foreground">
                  {s.failed} failed · last {timeAgo(s.lastTry)}
                </span>
                {s.lockedUntil ? (
                  <Pill t="red">
                    <Lock className="size-3" /> locked until {formatDateTime(s.lockedUntil)}
                  </Pill>
                ) : (
                  <Pill t="gray">not locked</Pill>
                )}
              </div>
            ))}
          </div>
        </Card>
      )}

      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setOffset(0);
            }}
            placeholder="Phone, email, name or IP"
            className="pl-9"
          />
        </div>
        <Select
          value={result}
          onValueChange={(v) => {
            setResult(v as typeof result);
            setOffset(0);
          }}
        >
          <SelectTrigger className="w-full sm:w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Any result</SelectItem>
            <SelectItem value="1">Signed in</SelectItem>
            <SelectItem value="0">Failed</SelectItem>
          </SelectContent>
        </Select>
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
      </div>

      {logins.isError ? (
        <ErrorState error={logins.error} onRetry={() => logins.refetch()} />
      ) : (
        <DataTable
          columns={loginColumns}
          data={logins.data?.rows}
          loading={logins.isPending}
          empty={<EmptyState title="No login attempts match" />}
        />
      )}
      <Pager offset={offset} pageSize={50} total={logins.data?.total ?? 0} onChange={setOffset} />
    </div>
  );
}

function ActiveSessions() {
  const { user: me } = useAuth();
  const [search, setSearch] = useState('');
  const q = useDebounced(search.trim(), 250);
  const sessions = useActiveSessions(q);
  const end = useEndSession();
  const manage = can(me?.adminRole, 'manage_users');

  const columns = useMemo<ColumnDef<SessionRow>[]>(
    () => [
      {
        accessorKey: 'fullName',
        header: 'Who',
        cell: ({ row }) => (
          <div>
            <p className="font-medium">
              {row.original.fullName} {row.original.current && <Pill t="green">you, here</Pill>}
            </p>
            <p className="tabular text-xs text-muted-foreground">
              {row.original.phone} · {row.original.role}
            </p>
          </div>
        ),
      },
      {
        accessorKey: 'userAgent',
        header: 'Device',
        cell: ({ row }) => (
          <div className="text-sm">
            <p>{describeDevice(row.original.userAgent)}</p>
            <p className="tabular text-xs text-muted-foreground">
              {row.original.ipAddress ?? 'local network'}
            </p>
          </div>
        ),
      },
      {
        accessorKey: 'lastSeenAt',
        header: 'Last active',
        cell: ({ row }) => (
          <span className="text-muted-foreground">{timeAgo(row.original.lastSeenAt)}</span>
        ),
      },
      {
        accessorKey: 'expiresAt',
        header: 'Expires',
        cell: ({ row }) => (
          <span className="text-muted-foreground">{formatDateTime(row.original.expiresAt)}</span>
        ),
      },
      {
        id: 'end',
        header: () => <span className="sr-only">End</span>,
        cell: ({ row }) =>
          manage && !row.original.current ? (
            <Button
              size="sm"
              variant="ghost"
              className="text-muted-foreground hover:text-destructive"
              onClick={async () => {
                try {
                  await end.mutateAsync(row.original.sessionId);
                  toast.success(`${row.original.fullName} is logged out on that device`);
                } catch (e) {
                  toast.error('Could not end the session', { description: errorMessage(e) });
                }
              }}
            >
              End
            </Button>
          ) : null,
      },
    ],
    [end, manage],
  );

  return (
    <div className="space-y-4">
      <div className="relative sm:w-80">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Name or phone"
          className="pl-9"
        />
      </div>
      {sessions.isError ? (
        <ErrorState error={sessions.error} onRetry={() => sessions.refetch()} />
      ) : (
        <DataTable
          columns={columns}
          data={sessions.data}
          loading={sessions.isPending}
          empty={<EmptyState title="Nobody is logged in" />}
        />
      )}
    </div>
  );
}

export default function SecurityPage() {
  return (
    <div>
      <PageHeader
        title="Login activity"
        description="Every login attempt on DokanKhata, and who is logged in right now. Accounts lock for a while after too many wrong passwords (Settings)."
      />
      <Tabs defaultValue="logins">
        <TabsList className="mb-4">
          <TabsTrigger value="logins">Login history</TabsTrigger>
          <TabsTrigger value="sessions">Logged in now</TabsTrigger>
        </TabsList>
        <TabsContent value="logins">
          <LoginHistory />
        </TabsContent>
        <TabsContent value="sessions">
          <ActiveSessions />
        </TabsContent>
      </Tabs>
    </div>
  );
}
