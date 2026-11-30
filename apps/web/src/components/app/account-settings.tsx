// "my account" for every role: name and email, password, where I'm logged in,
// and my recent sign-ins. used in shop settings, the admin panel and the portal
import { useState } from 'react';
import {
  KeyRound,
  Laptop,
  Loader2,
  LogOut,
  ShieldCheck,
  Smartphone,
  UserRound,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  changePasswordSchema,
  formatDate,
  formatDateTime,
  LOGIN_FAILURE_LABEL,
  updateProfileSchema,
  type LoginFailureReason,
} from '@dokankhata/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { errorMessage } from '@/api/client';
import {
  useAccount,
  useChangePassword,
  useRevokeOtherSessions,
  useRevokeSession,
  useUpdateProfile,
} from '@/api/queries/account';
import { ConfirmDialog } from './confirm-dialog';
import { Field, issuesToErrors } from './field';
import { ErrorState } from './states';
import { Pill } from './status-badge';
import { describeDevice, isPhone, timeAgo } from '@/lib/device';

type AccountData = NonNullable<ReturnType<typeof useAccount>['data']>;

function ProfileCard({ profile }: { profile: AccountData['profile'] }) {
  const update = useUpdateProfile();
  const [fullName, setFullName] = useState(profile.fullName);
  const [email, setEmail] = useState(profile.email ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const dirty = fullName !== profile.fullName || email !== (profile.email ?? '');

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = updateProfileSchema.safeParse({ fullName, email });
    if (!parsed.success) return setErrors(issuesToErrors(parsed.error.issues));
    setErrors({});
    try {
      await update.mutateAsync({ fullName, email });
      toast.success('Profile saved');
    } catch (err) {
      toast.error('Could not save', { description: errorMessage(err) });
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <UserRound className="size-4 text-muted-foreground" /> Profile
        </CardTitle>
        <CardDescription>
          Your phone number is your login, so it can't be changed here. Member since{' '}
          {formatDate(profile.createdAt)}.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={save} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Full name" htmlFor="acc-name" error={errors.fullName}>
              <Input
                id="acc-name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                aria-invalid={!!errors.fullName}
              />
            </Field>
            <Field label="Phone (login)" htmlFor="acc-phone">
              <Input id="acc-phone" value={profile.phone} disabled className="tabular" />
            </Field>
          </div>
          <Field
            label="Email"
            htmlFor="acc-email"
            optional
            error={errors.email}
            hint="You can log in with this too."
          >
            <Input
              id="acc-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-invalid={!!errors.email}
            />
          </Field>
          <Button type="submit" disabled={!dirty || update.isPending}>
            {update.isPending && <Loader2 className="animate-spin" />} Save profile
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function PasswordCard({ changedAt }: { changedAt: string | null }) {
  const change = useChangePassword();
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = changePasswordSchema.safeParse(form);
    if (!parsed.success) return setErrors(issuesToErrors(parsed.error.issues));
    setErrors({});
    try {
      const r = await change.mutateAsync(form);
      setForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      toast.success('Password changed', {
        description: r.loggedOut
          ? `Logged out ${r.loggedOut} other device${r.loggedOut > 1 ? 's' : ''}.`
          : undefined,
      });
    } catch (err) {
      toast.error('Could not change the password', { description: errorMessage(err) });
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <KeyRound className="size-4 text-muted-foreground" /> Password
        </CardTitle>
        <CardDescription>
          {changedAt ? `Last changed ${formatDate(changedAt)}. ` : ''}Changing it logs you out on
          every other device.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={save} className="space-y-4">
          <Field label="Current password" htmlFor="pw-current" error={errors.currentPassword}>
            <Input
              id="pw-current"
              type="password"
              autoComplete="current-password"
              value={form.currentPassword}
              onChange={set('currentPassword')}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="New password"
              htmlFor="pw-new"
              error={errors.newPassword}
              hint="At least 8 characters."
            >
              <Input
                id="pw-new"
                type="password"
                autoComplete="new-password"
                value={form.newPassword}
                onChange={set('newPassword')}
              />
            </Field>
            <Field label="Type it again" htmlFor="pw-confirm" error={errors.confirmPassword}>
              <Input
                id="pw-confirm"
                type="password"
                autoComplete="new-password"
                value={form.confirmPassword}
                onChange={set('confirmPassword')}
              />
            </Field>
          </div>
          <Button
            type="submit"
            disabled={!form.currentPassword || !form.newPassword || change.isPending}
          >
            {change.isPending && <Loader2 className="animate-spin" />} Change password
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function SessionsCard({ sessions }: { sessions: AccountData['sessions'] }) {
  const revoke = useRevokeSession();
  const revokeOthers = useRevokeOtherSessions();
  const others = sessions.filter((s) => !s.current).length;

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div className="space-y-1.5">
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="size-4 text-muted-foreground" /> Where you're logged in
          </CardTitle>
          <CardDescription>
            If you don't recognise a device, end it and change your password.
          </CardDescription>
        </div>
        {others > 0 && (
          <ConfirmDialog
            title={`Log out ${others} other device${others > 1 ? 's' : ''}?`}
            description="They'll need your password to log in again. This device stays logged in."
            confirmLabel="Log them out"
            destructive
            onConfirm={async () => {
              try {
                const r = await revokeOthers.mutateAsync();
                toast.success(`Logged out ${r.loggedOut} device${r.loggedOut === 1 ? '' : 's'}`);
              } catch (err) {
                toast.error('Could not log them out', { description: errorMessage(err) });
              }
            }}
            trigger={
              <Button size="sm" variant="outline">
                <LogOut /> Log out all others
              </Button>
            }
          />
        )}
      </CardHeader>
      <CardContent className="divide-y p-0">
        {sessions.map((s) => {
          const Icon = isPhone(s.userAgent) ? Smartphone : Laptop;
          return (
            <div key={s.sessionId} className="flex items-center gap-3 px-6 py-3">
              <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
                <Icon className="size-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                  {describeDevice(s.userAgent)}
                  {s.current && <Pill t="green">This device</Pill>}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {s.ipAddress ?? 'Local network'} · active {timeAgo(s.lastSeenAt)} · since{' '}
                  {formatDate(s.createdAt)}
                </p>
              </div>
              {!s.current && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-muted-foreground hover:text-destructive"
                  disabled={revoke.isPending}
                  onClick={async () => {
                    try {
                      await revoke.mutateAsync(s.sessionId);
                      toast.success('That device is logged out');
                    } catch (err) {
                      toast.error('Could not end it', { description: errorMessage(err) });
                    }
                  }}
                >
                  End
                </Button>
              )}
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

function LoginsCard({ logins }: { logins: AccountData['logins'] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Recent sign-ins</CardTitle>
        <CardDescription>
          The last 10 times someone tried to log in to your account.
        </CardDescription>
      </CardHeader>
      <CardContent className="divide-y p-0">
        {logins.length === 0 && (
          <p className="px-6 pb-4 text-sm text-muted-foreground">Nothing yet.</p>
        )}
        {logins.map((l) => (
          <div key={l.eventId} className="flex items-center gap-3 px-6 py-2.5 text-sm">
            {l.success ? (
              <Pill t="green">Signed in</Pill>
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
      </CardContent>
    </Card>
  );
}

export function AccountSettings() {
  const account = useAccount();
  if (account.isError)
    return <ErrorState error={account.error} onRetry={() => account.refetch()} />;
  if (account.isPending)
    return (
      <div className="space-y-4">
        <Skeleton className="h-56 w-full rounded-xl" />
        <Skeleton className="h-56 w-full rounded-xl" />
      </div>
    );
  const { profile, sessions, logins } = account.data;
  return (
    <div className="space-y-6">
      {/* key: start the form again if the saved profile changes */}
      <ProfileCard key={`${profile.fullName}|${profile.email}`} profile={profile} />
      <PasswordCard changedAt={profile.passwordChangedAt} />
      <SessionsCard sessions={sessions} />
      <LoginsCard logins={logins} />
    </div>
  );
}
