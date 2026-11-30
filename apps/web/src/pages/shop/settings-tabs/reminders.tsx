// settings > reminders & receipts. the nightly job (ev_queue_reminders) reads these,
// so changing the days here changes which SMS reminders get queued tonight
import { useState } from 'react';
import { BellRing, Loader2, MessageSquareText, Receipt } from 'lucide-react';
import { toast } from 'sonner';
import { formatTaka, updateShopSchema } from '@dokankhata/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { errorMessage } from '@/api/client';
import { useUpdateShopSettings } from '@/api/queries/settings';
import { Field, issuesToErrors } from '@/components/app/field';
import { dayFromToday } from '@/lib/device';
import { useShop } from '@/lib/use-shop';
import type { ShopSettings } from './types';

export function RemindersTab({ data }: { data: ShopSettings }) {
  const shop = useShop();
  const update = useUpdateShopSettings(shop.shopId);
  const readOnly = !shop.isManager;
  const initial = {
    remindersEnabled: data.remindersEnabled,
    reminderDaysBefore: String(data.reminderDaysBefore),
    overdueReminderDays: String(data.overdueReminderDays),
    receiptNote: data.receiptNote ?? '',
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
      toast.success('Saved', { description: 'Tonight’s reminders will use these settings.' });
    } catch (err) {
      toast.error('Could not save', { description: errorMessage(err) });
    }
  };

  // the same wording the nightly job uses, so the owner sees what customers get
  const before = Number(form.reminderDaysBefore) || 3;
  const late = Number(form.overdueReminderDays) || 7;
  const sms = [
    `${data.name}: Tk 1,200 baki is due on ${dayFromToday(before)}.`,
    `${data.name}: Tk 1,200 baki is due today.`,
    `${data.name}: Tk 1,200 baki is ${late} days late. Please pay soon.`,
  ];

  return (
    <form onSubmit={save} className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-4">
          <div className="space-y-1.5">
            <CardTitle className="flex items-center gap-2 text-base">
              <BellRing className="size-4 text-muted-foreground" /> SMS reminders
            </CardTitle>
            <CardDescription>
              Sent automatically every night to customers with baki coming due or late.
            </CardDescription>
          </div>
          <Switch
            checked={form.remindersEnabled}
            onCheckedChange={(v) => setForm((f) => ({ ...f, remindersEnabled: v }))}
            disabled={readOnly}
            aria-label="Send reminders"
          />
        </CardHeader>
        {form.remindersEnabled && (
          <CardContent className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="Remind this many days before the due date"
                htmlFor="r-before"
                error={errors.reminderDaysBefore}
                hint="1 to 7 days"
              >
                <Input
                  id="r-before"
                  value={form.reminderDaysBefore}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      reminderDaysBefore: e.target.value.replace(/\D/g, ''),
                    }))
                  }
                  inputMode="numeric"
                  className="tabular"
                  disabled={readOnly}
                  aria-invalid={!!errors.reminderDaysBefore}
                />
              </Field>
              <Field
                label="Send a late reminder after (days)"
                htmlFor="r-late"
                error={errors.overdueReminderDays}
                hint="1 to 60 days late"
              >
                <Input
                  id="r-late"
                  value={form.overdueReminderDays}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      overdueReminderDays: e.target.value.replace(/\D/g, ''),
                    }))
                  }
                  inputMode="numeric"
                  className="tabular"
                  disabled={readOnly}
                  aria-invalid={!!errors.overdueReminderDays}
                />
              </Field>
            </div>
            <div className="space-y-2">
              <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <MessageSquareText className="size-3.5" /> What customers will get
              </p>
              {sms.map((m) => (
                <p
                  key={m}
                  className="max-w-md rounded-2xl rounded-bl-sm bg-muted px-3.5 py-2 text-sm"
                >
                  {m}
                </p>
              ))}
            </div>
          </CardContent>
        )}
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Receipt className="size-4 text-muted-foreground" /> Receipt note
          </CardTitle>
          <CardDescription>A line printed at the bottom of every payment receipt.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-5 md:grid-cols-2">
          <Field
            label="Note"
            htmlFor="r-note"
            optional
            error={errors.receiptNote}
            hint={`${form.receiptNote.length}/160`}
          >
            <Textarea
              id="r-note"
              value={form.receiptNote}
              onChange={(e) => setForm((f) => ({ ...f, receiptNote: e.target.value }))}
              maxLength={160}
              rows={3}
              placeholder="ধন্যবাদ! Thank you for shopping with us."
              disabled={readOnly}
            />
          </Field>
          <div className="rounded-xl border border-dashed bg-background p-4 font-mono text-xs">
            <p className="text-center font-sans text-sm font-semibold">{data.name}</p>
            <p className="text-center text-muted-foreground">{data.phone}</p>
            <div className="my-2 border-t border-dashed" />
            <div className="flex justify-between">
              <span>Paid (cash)</span>
              <span>{formatTaka(500)}</span>
            </div>
            <div className="flex justify-between text-muted-foreground">
              <span>Still owed</span>
              <span>{formatTaka(700)}</span>
            </div>
            <div className="my-2 border-t border-dashed" />
            <p className="text-center font-sans text-muted-foreground">
              {form.receiptNote || 'Your note shows here'}
            </p>
          </div>
        </CardContent>
      </Card>

      {!readOnly && (
        <Button type="submit" size="lg" disabled={!dirty || update.isPending}>
          {update.isPending && <Loader2 className="animate-spin" />} Save
        </Button>
      )}
    </form>
  );
}
