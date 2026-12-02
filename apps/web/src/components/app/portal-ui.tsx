// small pieces the customer portal pages share
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import {
  BellRing,
  CheckCircle2,
  Handshake,
  MessageSquareWarning,
  ReceiptText,
  Scale,
  ShieldCheck,
  Wallet,
  XCircle,
} from 'lucide-react';
import {
  daysFromToday,
  formatDate,
  formatDateTime,
  PAYMENT_METHOD_LABEL,
  type PaymentMethod,
} from '@dokankhata/shared';
import type { ActivityKind } from '@/api/queries/portal';
import { Money } from './money';
import { Pill } from './status-badge';
import { cn } from '@/lib/utils';

// "due in 3 days" / "due today" / "5 days late"
export function DueLabel({ date, className }: { date: string; className?: string }) {
  const d = daysFromToday(date);
  const text =
    d > 1
      ? `due in ${d} days`
      : d === 1
        ? 'due tomorrow'
        : d === 0
          ? 'due today'
          : `${-d} day${d === -1 ? '' : 's'} late`;
  return (
    <span
      className={cn(
        'text-xs',
        d < 0
          ? 'font-medium text-destructive'
          : d <= 2
            ? 'font-medium text-warning'
            : 'text-muted-foreground',
        className,
      )}
    >
      {text}
    </span>
  );
}

export const DISPUTE_TONE = { open: 'amber', accepted: 'green', rejected: 'red' } as const;
export const PROMISE_TONE = { pending: 'blue', kept: 'green', broken: 'red' } as const;

export function SectionTitle({
  title,
  description,
  action,
}: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex items-end justify-between gap-3">
      <div className="min-w-0">
        <h2 className="font-semibold">{title}</h2>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export interface ActivityRowData {
  kind: ActivityKind;
  happenedAt: string;
  shopCustomerId: number;
  shopName: string;
  refId: number;
  saleId: number | null;
  amount: number | null;
  detail: string | null;
  status: string | null;
}

const ADJ_LABEL: Record<string, string> = {
  return: 'Return',
  discount: 'Discount',
  correction: 'Correction',
  write_off: 'Written off',
};

// one line of the activity feed: an icon, what happened, where, and a link to it
export function ActivityRow({ a }: { a: ActivityRowData }) {
  const view = (() => {
    switch (a.kind) {
      case 'sale':
        return {
          icon: ReceiptText,
          tone: 'text-foreground bg-muted',
          title: `New bill #${a.saleId}`,
          to: `/me/bills/${a.saleId}`,
          amount: a.amount,
          sign: '+',
        };
      case 'payment':
        return {
          icon: Wallet,
          tone: 'text-success bg-success/10',
          title: `You paid by ${PAYMENT_METHOD_LABEL[a.detail as PaymentMethod] ?? a.detail}`,
          to: `/me/payments?receipt=${a.refId}`,
          amount: a.amount,
          sign: '−',
        };
      case 'adjustment':
        return {
          icon: Scale,
          tone: 'text-info bg-info/10',
          title: `${ADJ_LABEL[a.status ?? ''] ?? 'Adjustment'} on bill #${a.saleId}`,
          sub: a.detail?.split(': ').slice(1).join(': '),
          to: `/me/bills/${a.saleId}`,
          amount: a.amount,
          sign: '−',
        };
      case 'dispute_raised':
        return {
          icon: MessageSquareWarning,
          tone: 'text-warning bg-warning/10',
          title: `Dispute on bill #${a.saleId}`,
          sub: a.detail,
          to: `/me/bills/${a.saleId}`,
        };
      case 'dispute_resolved':
        return {
          icon: a.status === 'accepted' ? ShieldCheck : XCircle,
          tone:
            a.status === 'accepted'
              ? 'text-success bg-success/10'
              : 'text-destructive bg-destructive/10',
          title: `Dispute ${a.status} · bill #${a.saleId}`,
          sub: a.detail,
          to: `/me/bills/${a.saleId}`,
        };
      case 'promise_made':
        return {
          icon: Handshake,
          tone: 'text-info bg-info/10',
          title: `Promise to pay by ${formatDate(a.detail)}`,
          to: '/me/promises',
          amount: a.amount,
        };
      case 'promise_resolved':
        return {
          icon: a.status === 'kept' ? CheckCircle2 : XCircle,
          tone:
            a.status === 'kept'
              ? 'text-success bg-success/10'
              : 'text-destructive bg-destructive/10',
          title: `Promise ${a.status === 'kept' ? 'kept' : 'broken'} (due ${formatDate(a.detail)})`,
          to: '/me/promises',
          amount: a.amount,
        };
      case 'reminder':
        return {
          icon: BellRing,
          tone: 'text-muted-foreground bg-muted',
          title: 'SMS reminder',
          sub: a.detail,
          to: a.saleId ? `/me/bills/${a.saleId}` : undefined,
        };
    }
  })();
  const body = (
    <>
      <span className={cn('grid size-9 shrink-0 place-items-center rounded-full', view.tone)}>
        <view.icon className="size-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{view.title}</span>
        {'sub' in view && view.sub && (
          <span className="block truncate text-xs text-muted-foreground">{view.sub}</span>
        )}
        <span className="block truncate text-xs text-muted-foreground">
          {a.shopName} · {formatDateTime(a.happenedAt)}
        </span>
      </span>
      {'amount' in view && view.amount != null && (
        <span
          className={cn(
            'shrink-0 text-sm font-medium',
            'sign' in view && view.sign === '−' && 'text-success',
          )}
        >
          {'sign' in view && view.sign}
          <Money value={view.amount} />
        </span>
      )}
    </>
  );
  return view.to ? (
    <Link
      to={view.to}
      className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/50"
    >
      {body}
    </Link>
  ) : (
    <div className="flex items-center gap-3 px-4 py-3">{body}</div>
  );
}

export function StatusPillFor({ kind, status }: { kind: 'dispute' | 'promise'; status: string }) {
  const tone =
    kind === 'dispute'
      ? DISPUTE_TONE[status as keyof typeof DISPUTE_TONE]
      : PROMISE_TONE[status as keyof typeof PROMISE_TONE];
  return <Pill t={tone ?? 'gray'}>{status[0]!.toUpperCase() + status.slice(1)}</Pill>;
}
