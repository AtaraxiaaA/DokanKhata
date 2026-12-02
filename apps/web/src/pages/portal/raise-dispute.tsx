// report a bill: pick the shop and the bill, say what's wrong. the shop decides; while it's
// open the bill is on hold (trg_disputes_ai marks it disputed)
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { ArrowLeft, Loader2, Send } from 'lucide-react';
import { toast } from 'sonner';
import { formatDate, type SaleStatus } from '@dokankhata/shared';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { errorMessage } from '@/api/client';
import { usePortalHome, usePortalSales, useRaiseDispute } from '@/api/queries/portal';
import { Field } from '@/components/app/field';
import { Money } from '@/components/app/money';
import { PageHeader } from '@/components/app/page-header';
import { SaleStatusBadge } from '@/components/app/status-badge';
import { cn } from '@/lib/utils';

const REASONS = [
  'I did not buy this',
  'The price is higher than what was said',
  'This bill was written twice',
  'I returned some of these items',
];

export default function RaiseDisputePage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const home = usePortalHome();
  const raise = useRaiseDispute();
  const [account, setAccount] = useState(params.get('account') ?? '');
  const [saleId, setSaleId] = useState<number | null>(Number(params.get('saleId')) || null);
  const [reason, setReason] = useState('');
  const sales = usePortalSales(account ? Number(account) : undefined);

  const submit = async () => {
    if (!saleId) return;
    try {
      await raise.mutateAsync({ saleId, reason: reason.trim() });
      toast.success('Sent to the shop', { description: 'The bill is on hold until they decide.' });
      navigate(`/me/bills/${saleId}`, { replace: true });
    } catch (e) {
      toast.error('Could not send it', { description: errorMessage(e) });
    }
  };

  return (
    <div className="max-w-2xl">
      <Link
        to="/me/disputes"
        className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> Disputes
      </Link>
      <PageHeader
        title="Report a bill"
        description="Tell the shop what's wrong. They'll check and answer here."
      />

      <div className="space-y-6">
        <Field label="1 · Shop">
          {home.isPending ? (
            <Skeleton className="h-9 w-full" />
          ) : (
            <Select
              value={account}
              onValueChange={(v) => {
                setAccount(v);
                setSaleId(null);
              }}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Pick a shop" />
              </SelectTrigger>
              <SelectContent>
                {(home.data?.accounts ?? []).map((a) => (
                  <SelectItem key={a.shopCustomerId} value={String(a.shopCustomerId)}>
                    {a.shopName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>

        {account && (
          <div className="space-y-2">
            <p className="text-sm font-medium">2 · Which bill?</p>
            {sales.isPending ? (
              <Skeleton className="h-48 w-full rounded-xl" />
            ) : (
              <Card className="max-h-80 gap-0 divide-y overflow-y-auto p-0">
                {(sales.data ?? []).map((s) => {
                  const blocked = s.hasOpenDispute || s.status === 'written_off';
                  return (
                    <button
                      key={s.saleId}
                      type="button"
                      disabled={blocked}
                      onClick={() => setSaleId(s.saleId)}
                      className={cn(
                        'flex w-full items-center gap-3 px-4 py-3 text-left text-sm hover:bg-muted/50 disabled:cursor-not-allowed disabled:opacity-50',
                        saleId === s.saleId && 'bg-primary/5 ring-1 ring-primary ring-inset',
                      )}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="font-medium">Bill #{s.saleId}</span>{' '}
                        <span className="text-muted-foreground">· {formatDate(s.soldAt)}</span>
                        {s.hasOpenDispute && (
                          <span className="block text-xs">already being checked</span>
                        )}
                      </span>
                      <SaleStatusBadge status={s.status as SaleStatus} />
                      <Money value={s.totalAmount} className="font-medium" />
                    </button>
                  );
                })}
              </Card>
            )}
          </div>
        )}

        {saleId && (
          <Field label="3 · What's wrong?" htmlFor="d-reason" hint={`${reason.length}/255`}>
            <div className="mb-2 flex flex-wrap gap-1.5">
              {REASONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setReason(r)}
                  className="rounded-full border px-2.5 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  {r}
                </button>
              ))}
            </div>
            <Textarea
              id="d-reason"
              rows={3}
              maxLength={255}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>
        )}

        <Button
          size="lg"
          disabled={!saleId || reason.trim().length < 5 || raise.isPending}
          onClick={submit}
        >
          {raise.isPending ? <Loader2 className="animate-spin" /> : <Send />} Send to the shop
        </Button>
      </div>
    </div>
  );
}
