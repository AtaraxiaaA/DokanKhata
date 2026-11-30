// the DokanKhata admin team: who they are, what their role lets them do, add a new admin,
// change roles. the database keeps at least one active super admin (trg_users_bu, trg_admin_profiles_bu)
import { useState } from 'react';
import { Check, Loader2, Minus, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import {
  ADMIN_PERMISSION_LABEL,
  ADMIN_PERMISSIONS,
  ADMIN_ROLE_LABEL,
  ADMIN_ROLES,
  can,
  newAdminSchema,
  ROLE_PERMISSIONS,
  type AdminRole,
} from '@dokankhata/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { errorMessage } from '@/api/client';
import { useAddAdmin, useAdmins, useSetUserStatus, useUpdateAdmin } from '@/api/queries/admin';
import { useAuth } from '@/auth/auth';
import { ConfirmDialog } from '@/components/app/confirm-dialog';
import { Field, issuesToErrors } from '@/components/app/field';
import { PageHeader } from '@/components/app/page-header';
import { ErrorState } from '@/components/app/states';
import { Pill } from '@/components/app/status-badge';
import { TempPasswordDialog } from '@/components/app/temp-password-dialog';
import { initials } from '@/components/app/user-menu';
import { timeAgo } from '@/lib/device';

const ROLE_TONE = { super_admin: 'amber', reviewer: 'blue', support: 'green' } as const;
const ROLE_BLURB: Record<AdminRole, string> = {
  super_admin: 'Everything, including the team and platform settings',
  reviewer: 'Checks shop verifications and runs shops',
  support: 'Helps users with logins and posts announcements',
};

function AddAdminDialog() {
  const add = useAddAdmin();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    fullName: '',
    phone: '',
    email: '',
    adminRole: 'reviewer' as AdminRole,
    jobTitle: '',
    password: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [temp, setTemp] = useState<{ password: string; name: string } | null>(null);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = newAdminSchema.safeParse(form);
    if (!parsed.success) return setErrors(issuesToErrors(parsed.error.issues));
    setErrors({});
    try {
      const r = await add.mutateAsync({ ...form, password: form.password || undefined });
      toast.success(`${form.fullName} is now an admin`);
      setOpen(false);
      if (r.tempPassword) setTemp({ password: r.tempPassword, name: form.fullName });
      setForm({
        fullName: '',
        phone: '',
        email: '',
        adminRole: 'reviewer',
        jobTitle: '',
        password: '',
      });
    } catch (err) {
      toast.error('Could not add them', { description: errorMessage(err) });
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button>
            <UserPlus /> Add admin
          </Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add someone to the admin team</DialogTitle>
            <DialogDescription>
              This makes a new admin login. Use a phone number that isn't on DokanKhata yet.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={save} className="space-y-4">
            <Field label="Full name" htmlFor="a-name" error={errors.fullName}>
              <Input id="a-name" value={form.fullName} onChange={set('fullName')} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Phone (login)" htmlFor="a-phone" error={errors.phone}>
                <Input
                  id="a-phone"
                  value={form.phone}
                  onChange={set('phone')}
                  inputMode="tel"
                  className="tabular"
                />
              </Field>
              <Field label="Work email" htmlFor="a-email" error={errors.email}>
                <Input id="a-email" type="email" value={form.email} onChange={set('email')} />
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Role" hint={ROLE_BLURB[form.adminRole]}>
                <Select
                  value={form.adminRole}
                  onValueChange={(v) => setForm((f) => ({ ...f, adminRole: v as AdminRole }))}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ADMIN_ROLES.map((r) => (
                      <SelectItem key={r} value={r}>
                        {ADMIN_ROLE_LABEL[r]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Job title" htmlFor="a-title" optional error={errors.jobTitle}>
                <Input
                  id="a-title"
                  value={form.jobTitle}
                  onChange={set('jobTitle')}
                  placeholder="e.g. Verification officer"
                />
              </Field>
            </div>
            <Field
              label="Password"
              htmlFor="a-pw"
              optional
              error={errors.password}
              hint="Leave empty and we'll make a temporary one for you to pass on."
            >
              <Input
                id="a-pw"
                type="password"
                value={form.password}
                onChange={set('password')}
                autoComplete="new-password"
              />
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={add.isPending}>
                {add.isPending && <Loader2 className="animate-spin" />} Add admin
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <TempPasswordDialog
        password={temp?.password ?? null}
        name={temp?.name ?? ''}
        onClose={() => setTemp(null)}
      />
    </>
  );
}

export default function AdminTeamPage() {
  const { user: me } = useAuth();
  const admins = useAdmins();
  const update = useUpdateAdmin();
  const setStatus = useSetUserStatus();
  const manage = can(me?.adminRole, 'manage_admins');

  const changeRole = async (userId: number, name: string, adminRole: AdminRole) => {
    try {
      await update.mutateAsync({ userId, adminRole });
      toast.success(`${name} is now ${ADMIN_ROLE_LABEL[adminRole].toLowerCase()}`);
    } catch (e) {
      toast.error('Could not change the role', { description: errorMessage(e) });
    }
  };

  return (
    <div className="space-y-8">
      <PageHeader
        title="Admin team"
        description="The people who run DokanKhata. Each role can only do its own part; everyone can look at everything."
        actions={manage && <AddAdminDialog />}
      />

      {admins.isError ? (
        <ErrorState error={admins.error} onRetry={() => admins.refetch()} />
      ) : admins.isPending ? (
        <Skeleton className="h-64 w-full rounded-xl" />
      ) : (
        <Card className="gap-0 divide-y p-0">
          {admins.data.map((a) => {
            const self = a.userId === me?.userId;
            return (
              <div
                key={a.userId}
                className="flex flex-col gap-3 px-5 py-4 md:flex-row md:items-center"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
                    {initials(a.fullName)}
                  </span>
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 font-medium">
                      {a.fullName}
                      {self && <Pill t="gray">You</Pill>}
                      {a.status !== 'active' && <Pill t="red">suspended</Pill>}
                    </p>
                    <p className="truncate text-sm text-muted-foreground">
                      {a.jobTitle ?? 'Admin'} · <span className="tabular">{a.phone}</span>
                      {a.email && ` · ${a.email}`}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Last login {timeAgo(a.lastLoginAt)} · {a.activeSessions} active session
                      {a.activeSessions === 1 ? '' : 's'} · {a.reviews30} reviews in 30 days
                      {a.addedByName && ` · added by ${a.addedByName}`}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  {manage && !self && a.status === 'active' ? (
                    <Select
                      value={a.adminRole ?? undefined}
                      onValueChange={(v) => changeRole(a.userId, a.fullName, v as AdminRole)}
                    >
                      <SelectTrigger className="w-40" size="sm">
                        <SelectValue placeholder="No role" />
                      </SelectTrigger>
                      <SelectContent>
                        {ADMIN_ROLES.map((r) => (
                          <SelectItem key={r} value={r}>
                            {ADMIN_ROLE_LABEL[r]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Pill t={a.adminRole ? ROLE_TONE[a.adminRole] : 'gray'}>
                      {a.adminRole ? ADMIN_ROLE_LABEL[a.adminRole] : 'No role'}
                    </Pill>
                  )}
                  {manage &&
                    !self &&
                    (a.status === 'active' ? (
                      <ConfirmDialog
                        title={`Remove ${a.fullName}'s access?`}
                        description="Their admin login is suspended and they're logged out everywhere. Their past reviews keep their name. You can give access back later."
                        confirmLabel="Remove access"
                        destructive
                        onConfirm={async () => {
                          try {
                            await setStatus.mutateAsync({ userId: a.userId, status: 'suspended' });
                            toast.success(`${a.fullName} no longer has access`);
                          } catch (e) {
                            toast.error('Could not remove access', {
                              description: errorMessage(e),
                            });
                          }
                        }}
                        trigger={
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-muted-foreground hover:text-destructive"
                          >
                            Remove access
                          </Button>
                        }
                      />
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={async () => {
                          try {
                            await setStatus.mutateAsync({ userId: a.userId, status: 'active' });
                            toast.success(`${a.fullName} has access again`);
                          } catch (e) {
                            toast.error('Could not restore access', {
                              description: errorMessage(e),
                            });
                          }
                        }}
                      >
                        Give access back
                      </Button>
                    ))}
                </div>
              </div>
            );
          })}
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">What each role can do</CardTitle>
          <CardDescription>
            Checked by the API on every request, and by the database for reviews.
          </CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[32rem] text-sm">
            <thead>
              <tr className="border-b text-left text-muted-foreground">
                <th className="py-2 pr-4 font-medium">Permission</th>
                {ADMIN_ROLES.map((r) => (
                  <th key={r} className="px-2 py-2 text-center font-medium">
                    {ADMIN_ROLE_LABEL[r]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              <tr>
                <td className="py-2 pr-4">See every page and report</td>
                {ADMIN_ROLES.map((r) => (
                  <td key={r} className="px-2 py-2 text-center">
                    <Check className="mx-auto size-4 text-success" />
                  </td>
                ))}
              </tr>
              {ADMIN_PERMISSIONS.map((p) => (
                <tr key={p}>
                  <td className="py-2 pr-4">{ADMIN_PERMISSION_LABEL[p]}</td>
                  {ADMIN_ROLES.map((r) => (
                    <td key={r} className="px-2 py-2 text-center">
                      {ROLE_PERMISSIONS[r].includes(p) ? (
                        <Check className="mx-auto size-4 text-success" />
                      ) : (
                        <Minus className="mx-auto size-4 text-muted-foreground/50" />
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
