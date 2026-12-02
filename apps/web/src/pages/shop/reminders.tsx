import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Bell,
  CalendarClock,
  CheckCheck,
  CheckCircle2,
  Clock,
  Handshake,
  Loader2,
  MessageSquare,
  Phone,
  Search,
  Send,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  formatDate,
  REMINDER_STATUSES,
  REMINDER_TYPES,
  type ReminderStatus,
  type ReminderType,
} from '@dokankhata/shared';
import { api, ApiError, errorMessage } from '@/api/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Skeleton } from '@/components/ui/skeleton';
import { PageHeader } from '@/components/app/page-header';
import { EmptyState, ErrorState } from '@/components/app/states';
import { useShop } from '@/lib/use-shop';
import { cn } from '@/lib/utils';

interface ReminderRow {
  reminderId: number;
  shopCustomerId: number;
  saleId: number | null;
  reminderType: ReminderType;
  channel: string;
  message: string;
  scheduledFor: string;
  status: ReminderStatus;
  sentAt: string | null;
  customerName: string;
  phone: string;
}

const todayIso = () => new Date().toISOString().slice(0, 10);

const statusMeta: Record<
  ReminderStatus,
  {
    label: string;
    badgeVariant: 'default' | 'secondary' | 'destructive' | 'outline';
    icon: typeof Clock;
  }
> = {
  queued: { label: 'Queued', badgeVariant: 'secondary', icon: Clock },
  sent: { label: 'Sent', badgeVariant: 'default', icon: CheckCircle2 },
  failed: { label: 'Failed', badgeVariant: 'destructive', icon: AlertCircle },
  cancelled: { label: 'Cancelled', badgeVariant: 'outline', icon: XCircle },
};

const typeMeta: Record<
  ReminderType,
  {
    label: string;
    description: string;
    icon: typeof Bell;
  }
> = {
  before_due: {
    label: 'Before due',
    description: 'Upcoming payment due soon',
    icon: CalendarClock,
  },
  on_due: {
    label: 'On due date',
    description: 'Payment is due today',
    icon: Bell,
  },
  overdue: {
    label: 'Overdue',
    description: 'Past due date reminders',
    icon: AlertCircle,
  },
  promise: {
    label: 'Promise',
    description: 'Customer payment promise reminders',
    icon: Handshake,
  },
};

async function readJsonOrThrow<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let code = 'API_ERROR';
    let message = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (body && typeof body.code === 'string') code = body.code;
      if (body && typeof body.message === 'string') message = body.message;
      else if (body && typeof body.error === 'string') message = body.error;
    } catch {
      // ignore non-JSON error body
    }
    throw new ApiError(res.status, code, message);
  }
  return res.json() as Promise<T>;
}

export default function RemindersPage() {
  const shop = useShop();
  const qc = useQueryClient();

  const [activeStatus, setActiveStatus] = useState<ReminderStatus>('queued');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const remindersQuery = useQuery({
    queryKey: ['shops', shop.shopId, 'reminders', activeStatus],
    queryFn: async () => {
      const res = await api.shops[':shopId'].reminders.$get({
        param: { shopId: String(shop.shopId) },
        query: { status: activeStatus },
      });
      return readJsonOrThrow<ReminderRow[]>(res);
    },
  });

  const updateReminder = useMutation({
    mutationFn: async ({
      reminderId,
      status,
    }: {
      reminderId: number;
      status: Extract<ReminderStatus, 'sent' | 'cancelled'>;
    }) => {
      const res = await api.shops[':shopId'].reminders[':reminderId'].$patch({
        param: {
          shopId: String(shop.shopId),
          reminderId: String(reminderId),
        },
        json: { status },
      });
      return readJsonOrThrow<{ ok: boolean }>(res);
    },
    onSuccess: (_data, vars) => {
      toast.success(
        vars.status === 'sent' ? 'Reminder marked as sent' : 'Reminder cancelled',
      );
      qc.invalidateQueries({ queryKey: ['shops', shop.shopId, 'reminders'] });
    },
    onError: (e) => {
      toast.error('Could not update reminder', {
        description: errorMessage(e),
      });
    },
  });

  const markAllSent = useMutation({
    mutationFn: async () => {
      const res = await api.shops[':shopId'].reminders['mark-all-sent'].$post({
        param: { shopId: String(shop.shopId) },
      });
      return readJsonOrThrow<{ updated: number }>(res);
    },
    onSuccess: (result) => {
      toast.success(
        result.updated > 0
          ? `Marked ${result.updated} reminder${result.updated === 1 ? '' : 's'} as sent`
          : 'No queued reminders due today or earlier',
      );
      qc.invalidateQueries({ queryKey: ['shops', shop.shopId, 'reminders'] });
    },
    onError: (e) => {
      toast.error('Could not mark all as sent', {
        description: errorMessage(e),
      });
    },
  });

  const list = useMemo(() => remindersQuery.data ?? [], [remindersQuery.data]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter((r) =>
      [r.customerName, r.phone, r.message].some((s) => s.toLowerCase().includes(q)),
    );
  }, [list, search]);

  const dueTodayOrEarlierCount = useMemo(() => {
    if (activeStatus !== 'queued') return 0;
    const today = todayIso();
    return list.filter((r) => r.scheduledFor.slice(0, 10) <= today).length;
  }, [list, activeStatus]);

  const grouped = useMemo(() => {
    return REMINDER_TYPES.map((type) => ({
      type,
      meta: typeMeta[type],
      items: filtered.filter((r) => r.reminderType === type),
    })).filter((g) => g.items.length > 0);
  }, [filtered]);

  // Keep selected reminder synced with current list (defaults to first visible item)
  const selectedReminder = useMemo(() => {
    if (filtered.length === 0) return null;
    return filtered.find((r) => r.reminderId === selectedId) ?? filtered[0];
  }, [filtered, selectedId]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reminder queue"
        description="SMS reminders queued by the nightly event (prototype: no SMS is really sent)."
        actions={
          activeStatus === 'queued' && dueTodayOrEarlierCount > 0 ? (
            <Button
              onClick={() => markAllSent.mutate()}
              disabled={markAllSent.isPending || remindersQuery.isPending}
            >
              {markAllSent.isPending ? (
                <Loader2 className="animate-spin" />
              ) : (
                <CheckCheck className="size-4" />
              )}
              Mark all sent for today ({dueTodayOrEarlierCount})
            </Button>
          ) : undefined
        }
      />

      {/* Filter bar: status tabs + search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          value={activeStatus}
          onValueChange={(v) => {
            setActiveStatus(v as ReminderStatus);
            setSelectedId(null);
          }}
        >
          <TabsList>
            {REMINDER_STATUSES.map((st) => (
              <TabsTrigger key={st} value={st}>
                {statusMeta[st].label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        <div className="relative w-full max-w-64">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, phone, SMS…"
            className="h-9 pl-9"
          />
        </div>
      </div>

      {/* Main split layout matching new-sale.tsx */}
      {remindersQuery.isPending ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
          <Card className="space-y-2 p-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-14 w-full" />
            ))}
          </Card>
          <Card className="space-y-3 p-5">
            <Skeleton className="h-6 w-1/2" />
            <Skeleton className="h-28 w-full" />
            <Skeleton className="h-10 w-full" />
          </Card>
        </div>
      ) : remindersQuery.isError ? (
        <ErrorState error={remindersQuery.error} onRetry={() => remindersQuery.refetch()} />
      ) : filtered.length === 0 ? (
        <Card className="p-0">
          <EmptyState
            icon={MessageSquare}
            title={
              search.trim()
                ? 'No matching reminders'
                : `No ${statusMeta[activeStatus].label.toLowerCase()} reminders`
            }
            description={
              search.trim()
                ? 'Try clearing your search filter.'
                : activeStatus === 'queued'
                  ? 'The nightly scheduler populates due and promise reminders automatically.'
                  : `There are no ${statusMeta[activeStatus].label.toLowerCase()} reminders for this shop.`
            }
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
          {/* ------------ left: grouped reminder lists ------------ */}
          <div className="min-w-0 space-y-6">
            {grouped.map(({ type, meta, items }) => {
              const GroupIcon = meta.icon;
              return (
                <section key={type} className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <GroupIcon className="size-4 text-muted-foreground" />
                      <h2 className="text-sm font-medium">{meta.label}</h2>
                      <Badge variant="outline">{items.length}</Badge>
                    </div>
                    <span className="text-xs text-muted-foreground">{meta.description}</span>
                  </div>

                  <Card className="gap-0 overflow-hidden p-0">
                    <ul className="divide-y">
                      {items.map((row) => {
                        const isSelected = selectedReminder?.reminderId === row.reminderId;
                        const isBusy =
                          updateReminder.isPending &&
                          updateReminder.variables?.reminderId === row.reminderId;

                        return (
                          <li
                            key={row.reminderId}
                            className={cn(
                              'flex items-center gap-3 px-4 py-3 transition-colors hover:bg-accent/60',
                              isSelected && 'bg-accent/50',
                            )}
                          >
                            <button
                              type="button"
                              onClick={() => setSelectedId(row.reminderId)}
                              className="min-w-0 flex-1 text-left"
                            >
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="truncate text-sm font-medium">
                                  {row.customerName}
                                </span>
                                <span className="tabular text-xs text-muted-foreground">
                                  {row.phone}
                                </span>
                                <span className="tabular text-xs text-muted-foreground">
                                  · {formatDate(row.scheduledFor)}
                                </span>
                              </div>
                              <p className="font-bangla mt-1 line-clamp-1 text-xs text-muted-foreground">
                                {row.message}
                              </p>
                            </button>

                            {row.status === 'queued' && (
                              <div className="flex shrink-0 items-center gap-1.5">
                                <Button
                                  type="button"
                                  size="sm"
                                  disabled={isBusy}
                                  onClick={() =>
                                    updateReminder.mutate({
                                      reminderId: row.reminderId,
                                      status: 'sent',
                                    })
                                  }
                                >
                                  {isBusy && updateReminder.variables?.status === 'sent' ? (
                                    <Loader2 className="size-3.5 animate-spin" />
                                  ) : (
                                    <Send className="size-3.5" />
                                  )}
                                  Mark sent
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  disabled={isBusy}
                                  onClick={() =>
                                    updateReminder.mutate({
                                      reminderId: row.reminderId,
                                      status: 'cancelled',
                                    })
                                  }
                                >
                                  Cancel
                                </Button>
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </Card>
                </section>
              );
            })}
          </div>

          {/* ------------ right: sticky SMS preview card ------------ */}
          {selectedReminder && (
            <aside className="lg:sticky lg:top-20 lg:self-start">
              <Card className="gap-0 p-0">
                <div className="flex items-center justify-between border-b px-5 py-4">
                  <h2 className="flex items-center gap-2 font-medium">
                    <MessageSquare className="size-4" /> Message preview
                  </h2>
                  <Badge variant={statusMeta[selectedReminder.status].badgeVariant}>
                    {statusMeta[selectedReminder.status].label}
                  </Badge>
                </div>

                <div className="space-y-4 px-5 py-4">
                  <div className="space-y-1">
                    <p className="text-sm font-medium">{selectedReminder.customerName}</p>
                    <p className="tabular flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Phone className="size-3" />
                      {selectedReminder.phone}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <Badge variant="outline">
                      {typeMeta[selectedReminder.reminderType].label}
                    </Badge>
                    <Badge variant="outline" className="uppercase">
                      {selectedReminder.channel}
                    </Badge>
                    {selectedReminder.saleId && (
                      <span className="tabular text-muted-foreground">
                        Sale #{selectedReminder.saleId}
                      </span>
                    )}
                  </div>

                  <div className="font-bangla rounded-lg border bg-muted/40 p-3.5 text-sm leading-relaxed whitespace-pre-wrap">
                    {selectedReminder.message}
                  </div>

                  <div className="space-y-1 text-xs text-muted-foreground">
                    <p className="tabular">
                      Scheduled: {formatDate(selectedReminder.scheduledFor)}
                    </p>
                    {selectedReminder.sentAt && (
                      <p className="tabular">Sent: {formatDate(selectedReminder.sentAt)}</p>
                    )}
                  </div>

                  {selectedReminder.status === 'queued' && (
                    <div className="space-y-2 border-t pt-4">
                      <Button
                        className="h-10 w-full"
                        disabled={
                          updateReminder.isPending &&
                          updateReminder.variables?.reminderId === selectedReminder.reminderId
                        }
                        onClick={() =>
                          updateReminder.mutate({
                            reminderId: selectedReminder.reminderId,
                            status: 'sent',
                          })
                        }
                      >
                        {updateReminder.isPending &&
                        updateReminder.variables?.reminderId === selectedReminder.reminderId &&
                        updateReminder.variables?.status === 'sent' ? (
                          <Loader2 className="animate-spin" />
                        ) : (
                          <Send className="size-4" />
                        )}
                        Mark as sent
                      </Button>
                      <Button
                        variant="outline"
                        className="w-full"
                        disabled={
                          updateReminder.isPending &&
                          updateReminder.variables?.reminderId === selectedReminder.reminderId
                        }
                        onClick={() =>
                          updateReminder.mutate({
                            reminderId: selectedReminder.reminderId,
                            status: 'cancelled',
                          })
                        }
                      >
                        Cancel reminder
                      </Button>
                    </div>
                  )}
                </div>
              </Card>
            </aside>
          )}
        </div>
      )}
    </div>
  );
}