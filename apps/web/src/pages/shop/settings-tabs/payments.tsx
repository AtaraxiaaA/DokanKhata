// settings > payments: which mobile wallets the shop takes, and its wallet numbers.
// turning one off is enforced by the database (trg_payments_bi), not just hidden here
import { useState } from 'react';
import { Banknote, Loader2, Smartphone } from 'lucide-react';
import { toast } from 'sonner';
import { updateShopSchema } from '@dokankhata/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { errorMessage } from '@/api/client';
import { useUpdateShopSettings } from '@/api/queries/settings';
import { Field, issuesToErrors } from '@/components/app/field';
import { Pill } from '@/components/app/status-badge';
import { useShop } from '@/lib/use-shop';
import type { ShopSettings } from './types';

const WALLETS = [
  { key: 'bkash', label: 'bKash', accept: 'acceptBkash', number: 'bkashNumber', digits: 11 },
  { key: 'nagad', label: 'Nagad', accept: 'acceptNagad', number: 'nagadNumber', digits: 11 },
  { key: 'rocket', label: 'Rocket', accept: 'acceptRocket', number: 'rocketNumber', digits: 12 },
] as const;

export function PaymentsTab({ data }: { data: ShopSettings }) {
  const shop = useShop();
  const update = useUpdateShopSettings(shop.shopId);
  const readOnly = !shop.isManager;
  const initial = {
    acceptBkash: data.acceptBkash,
    acceptNagad: data.acceptNagad,
    acceptRocket: data.acceptRocket,
    bkashNumber: data.bkashNumber ?? '',
    nagadNumber: data.nagadNumber ?? '',
    rocketNumber: data.rocketNumber ?? '',
  };
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const dirty = JSON.stringify(form) !== JSON.stringify(initial);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = updateShopSchema.safeParse(form);
    if (!parsed.success) return setErrors(issuesToErrors(parsed.error.issues));
    setErrors({});
    try {
      await update.mutateAsync(form);
      toast.success('Payment settings saved');
    } catch (err) {
      toast.error('Could not save', { description: errorMessage(err) });
    }
  };

  return (
    <form onSubmit={save} className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Payment methods</CardTitle>
          <CardDescription>
            Customers can only pay you with the methods you turn on, at the counter and from the
            customer app. Your wallet numbers are shown to customers when they pay.
          </CardDescription>
        </CardHeader>
        <CardContent className="divide-y p-0">
          <div className="flex items-center gap-4 px-6 py-4">
            <div className="grid size-10 shrink-0 place-items-center rounded-lg bg-success/10 text-success">
              <Banknote className="size-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-medium">Cash</p>
              <p className="text-xs text-muted-foreground">Always on.</p>
            </div>
            <Pill t="green">On</Pill>
          </div>
          {WALLETS.map((w) => {
            const on = form[w.accept];
            return (
              <div key={w.key} className="flex flex-col gap-3 px-6 py-4 sm:flex-row sm:items-start">
                <div className="flex flex-1 items-center gap-4">
                  <div className="grid size-10 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
                    <Smartphone className="size-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{w.label}</p>
                    <p className="text-xs text-muted-foreground">
                      {on ? 'Customers can pay with ' + w.label : 'Not taken'}
                    </p>
                  </div>
                  <Switch
                    checked={on}
                    onCheckedChange={(v) => setForm((f) => ({ ...f, [w.accept]: v }))}
                    disabled={readOnly}
                    aria-label={`Take ${w.label}`}
                  />
                </div>
                {on && (
                  <Field
                    label={`${w.label} number`}
                    htmlFor={`wallet-${w.key}`}
                    optional
                    error={errors[w.number]}
                    className="sm:w-56"
                  >
                    <Input
                      id={`wallet-${w.key}`}
                      value={form[w.number]}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, [w.number]: e.target.value.replace(/\D/g, '') }))
                      }
                      placeholder={w.digits === 12 ? '01XXXXXXXXXX' : '01XXXXXXXXX'}
                      inputMode="numeric"
                      maxLength={w.digits}
                      className="tabular"
                      disabled={readOnly}
                      aria-invalid={!!errors[w.number]}
                    />
                  </Field>
                )}
              </div>
            );
          })}
        </CardContent>
      </Card>
      {!readOnly && (
        <Button type="submit" size="lg" disabled={!dirty || update.isPending}>
          {update.isPending && <Loader2 className="animate-spin" />} Save payment settings
        </Button>
      )}
    </form>
  );
}
