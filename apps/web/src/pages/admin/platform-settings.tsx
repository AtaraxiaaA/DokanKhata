// platform settings (platform_settings table): sign-ups, verification rules, login
// security, new shop defaults and support contacts. only super admins can save
import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { can, formatDateTime } from '@dokankhata/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { errorMessage } from '@/api/client';
import { usePlatformSettings, useSavePlatformSettings } from '@/api/queries/admin';
import { useAuth } from '@/auth/auth';
import { PageHeader } from '@/components/app/page-header';
import { ErrorState } from '@/components/app/states';

type Setting = NonNullable<ReturnType<typeof usePlatformSettings>['data']>[number];

const GROUPS: { title: string; description: string; keys: string[] }[] = [
  {
    title: 'Shops & verification',
    description: 'Who can join and what they need to get verified.',
    keys: ['registrations_open', 'require_trade_licence', 'verification_sla_hours'],
  },
  {
    title: 'New shop defaults',
    description: 'What a newly registered shop starts with. Owners can change their own later.',
    keys: ['new_shop_credit_limit', 'new_shop_due_days'],
  },
  {
    title: 'Login security',
    description:
      'Locks an account for a while after too many wrong passwords in a row. 0 turns locking off.',
    keys: ['max_failed_logins', 'lockout_minutes', 'session_days'],
  },
  {
    title: 'Support contacts',
    description: 'Shown to shop owners on the verification page and to suspended accounts.',
    keys: ['support_phone', 'support_email'],
  },
];

function SettingsForm({ rows, canEdit }: { rows: Setting[]; canEdit: boolean }) {
  const save = useSavePlatformSettings();
  const initial = Object.fromEntries(rows.map((r) => [r.settingKey, r.settingValue]));
  const [values, setValues] = useState<Record<string, string>>(initial);
  const changed = Object.fromEntries(Object.entries(values).filter(([k, v]) => v !== initial[k]));
  const byKey = new Map(rows.map((r) => [r.settingKey, r]));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const r = await save.mutateAsync(changed);
      toast.success(`Saved ${r.updated} setting${r.updated === 1 ? '' : 's'}`);
    } catch (err) {
      toast.error('Could not save', { description: errorMessage(err) });
    }
  };

  return (
    <form onSubmit={submit} className="space-y-6">
      {GROUPS.map((g) => (
        <Card key={g.title}>
          <CardHeader>
            <CardTitle className="text-base">{g.title}</CardTitle>
            <CardDescription>{g.description}</CardDescription>
          </CardHeader>
          <CardContent className="divide-y p-0">
            {g.keys.map((k) => {
              const s = byKey.get(k);
              if (!s) return null;
              return (
                <div key={k} className="flex flex-col gap-3 px-6 py-4 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1">
                    <label htmlFor={`ps-${k}`} className="text-sm font-medium">
                      {s.label}
                    </label>
                    <p className="text-xs text-muted-foreground">{s.description}</p>
                    {s.updatedByName && (
                      <p className="text-xs text-muted-foreground/80">
                        Last changed by {s.updatedByName}, {formatDateTime(s.updatedAt)}
                      </p>
                    )}
                  </div>
                  {s.valueType === 'bool' ? (
                    <Switch
                      id={`ps-${k}`}
                      checked={values[k] === '1'}
                      onCheckedChange={(v) => setValues((x) => ({ ...x, [k]: v ? '1' : '0' }))}
                      disabled={!canEdit}
                    />
                  ) : (
                    <Input
                      id={`ps-${k}`}
                      value={values[k] ?? ''}
                      onChange={(e) =>
                        setValues((x) => ({
                          ...x,
                          [k]:
                            s.valueType === 'int'
                              ? e.target.value.replace(/\D/g, '')
                              : e.target.value,
                        }))
                      }
                      inputMode={s.valueType === 'int' ? 'numeric' : undefined}
                      className={s.valueType === 'int' ? 'tabular sm:w-32' : 'sm:w-72'}
                      disabled={!canEdit}
                    />
                  )}
                </div>
              );
            })}
          </CardContent>
        </Card>
      ))}
      {canEdit && (
        <div className="flex items-center gap-3">
          <Button type="submit" size="lg" disabled={!Object.keys(changed).length || save.isPending}>
            {save.isPending && <Loader2 className="animate-spin" />} Save changes
          </Button>
          <span className="text-xs text-muted-foreground">
            {Object.keys(changed).length
              ? `${Object.keys(changed).length} unsaved change${Object.keys(changed).length > 1 ? 's' : ''}`
              : 'No unsaved changes'}
          </span>
        </div>
      )}
    </form>
  );
}

export default function PlatformSettingsPage() {
  const { user } = useAuth();
  const settings = usePlatformSettings();
  const canEdit = can(user?.adminRole, 'manage_settings');

  return (
    <div className="max-w-4xl">
      <PageHeader
        title="Platform settings"
        description={
          canEdit
            ? 'Changes apply straight away and are written to the audit log.'
            : 'Only a super admin can change these.'
        }
      />
      {settings.isError ? (
        <ErrorState error={settings.error} onRetry={() => settings.refetch()} />
      ) : settings.isPending ? (
        <div className="space-y-4">
          <Skeleton className="h-48 w-full rounded-xl" />
          <Skeleton className="h-48 w-full rounded-xl" />
        </div>
      ) : (
        <SettingsForm
          key={settings.data.map((s) => s.settingValue).join('|')}
          rows={settings.data}
          canEdit={canEdit}
        />
      )}
    </div>
  );
}
