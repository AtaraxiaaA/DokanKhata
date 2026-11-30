// notices from the DokanKhata team (admin > Announcements), shown at the top of every page.
// dismissing one hides it on this browser only
import { useState } from 'react';
import { CheckCircle2, Info, Megaphone, TriangleAlert, X } from 'lucide-react';
import { useAnnouncements } from '@/api/queries/account';
import { DEMO_MODE } from '@/api/demo';
import { cn } from '@/lib/utils';

const KEY = 'dk_dismissed_announcements';

function readDismissed(): number[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]') as number[];
  } catch {
    return [];
  }
}

const TONE = {
  info: { cls: 'border-info/30 bg-info/8', icon: Info, iconCls: 'text-info' },
  warning: { cls: 'border-warning/40 bg-warning/10', icon: TriangleAlert, iconCls: 'text-warning' },
  success: { cls: 'border-success/30 bg-success/8', icon: CheckCircle2, iconCls: 'text-success' },
} as const;

export function AnnouncementBanner({ className }: { className?: string }) {
  const list = useAnnouncements(!DEMO_MODE);
  const [dismissed, setDismissed] = useState<number[]>(readDismissed);
  const shown = (list.data ?? []).filter((a) => !dismissed.includes(a.announcementId));
  if (!shown.length) return null;

  const dismiss = (id: number) => {
    const next = [...dismissed, id];
    setDismissed(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next.slice(-50)));
    } catch {
      /* storage blocked, it just comes back next time */
    }
  };

  return (
    <div className={cn('space-y-2', className)}>
      {shown.map((a) => {
        const t = TONE[a.tone] ?? TONE.info;
        const Icon = a.tone === 'info' ? Megaphone : t.icon;
        return (
          <div
            key={a.announcementId}
            role="status"
            className={cn('flex items-start gap-3 rounded-xl border px-4 py-3', t.cls)}
          >
            <Icon className={cn('mt-0.5 size-4 shrink-0', t.iconCls)} />
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-medium">{a.title}</p>
              <p className="text-muted-foreground">{a.body}</p>
            </div>
            <button
              type="button"
              onClick={() => dismiss(a.announcementId)}
              className="rounded-md p-1 text-muted-foreground hover:bg-background/60 hover:text-foreground"
              aria-label="Dismiss"
            >
              <X className="size-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
