// the bell in the admin top bar. it polls /admin/notifications every 30 seconds and pops
// a toast when a new verification request comes in, so admins don't have to keep refreshing
import { useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router';
import { Bell, ShieldCheck, Store } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useAdminNotifications } from '@/api/queries/admin';
import { hoursLabel } from '@/lib/device';
import { cn } from '@/lib/utils';

export function AdminBell() {
  const notes = useAdminNotifications();
  const navigate = useNavigate();
  const seen = useRef<number | null>(null);
  const data = notes.data;

  // toast only for requests that arrive while the page is open, not the ones already waiting
  useEffect(() => {
    if (!data) return;
    const newest = data.latest[0]?.verificationId ?? 0;
    if (seen.current !== null && newest > seen.current) {
      const r = data.latest[0]!;
      toast.info(`New verification request: ${r.shopName}`, {
        description: `${r.ownerName}${r.earlierRejections ? ' · sent again after a decline' : ''}`,
        action: {
          label: 'Review',
          onClick: () => navigate(`/admin/verifications/${r.verificationId}`),
        },
        duration: 10_000,
      });
    }
    seen.current = Math.max(seen.current ?? 0, newest);
  }, [data, navigate]);

  const count = data?.pendingVerifications ?? 0;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative"
          aria-label={`${count} notifications`}
        >
          <Bell />
          {count > 0 && (
            <span className="absolute -top-0.5 -right-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-white tabular">
              {count}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <p className="text-sm font-semibold">Waiting for review</p>
          <span className="text-xs text-muted-foreground">target {data?.slaHours ?? 48} h</span>
        </div>
        {count === 0 ? (
          <div className="flex flex-col items-center gap-2 px-4 py-8 text-center text-sm text-muted-foreground">
            <ShieldCheck className="size-5" /> All caught up.
          </div>
        ) : (
          <ul className="max-h-80 divide-y overflow-y-auto">
            {data!.latest.map((r) => {
              const late = r.hoursWaiting > (data?.slaHours ?? 48);
              return (
                <li key={r.verificationId}>
                  <Link
                    to={`/admin/verifications/${r.verificationId}`}
                    className="flex items-start gap-3 px-4 py-3 hover:bg-muted/60"
                  >
                    <Store className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{r.shopName}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {r.ownerName}
                        {r.earlierRejections > 0 && ' · resubmitted'}
                      </p>
                    </div>
                    <span
                      className={cn(
                        'shrink-0 text-xs',
                        late ? 'font-medium text-destructive' : 'text-muted-foreground',
                      )}
                    >
                      {hoursLabel(r.hoursWaiting)}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        <div className="border-t p-2">
          <Button asChild variant="ghost" size="sm" className="w-full">
            <Link to="/admin/verifications">Open the review queue</Link>
          </Button>
        </div>
        {(data?.failedLogins24 ?? 0) > 0 && (
          <Link
            to="/admin/security"
            className="block border-t px-4 py-2.5 text-xs text-muted-foreground hover:bg-muted/60"
          >
            {data!.failedLogins24} failed logins in the last 24 h →
          </Link>
        )}
      </PopoverContent>
    </Popover>
  );
}
