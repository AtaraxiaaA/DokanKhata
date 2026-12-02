// my account: the customer record every shop shares (address, area, NID), then my login,
// password and devices (the same AccountSettings the shop and admin sides use)
import { useState } from 'react';
import { IdCard, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { customerProfileSchema, formatDate } from '@dokankhata/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { errorMessage } from '@/api/client';
import { usePortalProfile, useUpdatePortalProfile } from '@/api/queries/portal';
import { AccountSettings } from '@/components/app/account-settings';
import { AreaSelect } from '@/components/app/area-select';
import { Field, issuesToErrors } from '@/components/app/field';
import { PageHeader } from '@/components/app/page-header';
import { ErrorState } from '@/components/app/states';

type Profile = NonNullable<ReturnType<typeof usePortalProfile>['data']>;

function ProfileCard({ p }: { p: Profile }) {
  const save = useUpdatePortalProfile();
  const initial = {
    address: p.address ?? '',
    areaId: p.areaId ? String(p.areaId) : '',
    nid: p.nid ?? '',
  };
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const dirty = JSON.stringify(form) !== JSON.stringify(initial);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const input = {
      address: form.address,
      areaId: form.areaId ? Number(form.areaId) : undefined,
      nid: p.nid ? undefined : form.nid,
    };
    const parsed = customerProfileSchema.safeParse(input);
    if (!parsed.success) return setErrors(issuesToErrors(parsed.error.issues));
    setErrors({});
    try {
      await save.mutateAsync(input);
      toast.success('Saved', { description: 'Every shop you buy from sees the new details.' });
    } catch (err) {
      toast.error('Could not save', { description: errorMessage(err) });
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <IdCard className="size-4 text-muted-foreground" /> Customer profile
        </CardTitle>
        <CardDescription>
          One record that all {p.shops} of your shop{p.shops === 1 ? '' : 's'} share. On DokanKhata
          since {formatDate(p.createdAt)}.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name the shops know you by" hint="Ask a shop to change it if it's wrong.">
              <Input value={p.fullName} disabled />
            </Field>
            <Field label="Phone">
              <Input value={p.phone} disabled className="tabular" />
            </Field>
          </div>
          <Field label="Address" htmlFor="cp-address" optional error={errors.address}>
            <Input
              id="cp-address"
              value={form.address}
              onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
              maxLength={255}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Area" optional error={errors.areaId}>
              <AreaSelect
                value={form.areaId}
                onChange={(v) => setForm((f) => ({ ...f, areaId: v }))}
              />
            </Field>
            <Field
              label="NID number"
              htmlFor="cp-nid"
              optional={!p.nid}
              error={errors.nid}
              hint={
                p.nid
                  ? 'Saved. Ask a shop to change it.'
                  : 'Some shops give a higher limit with a NID.'
              }
            >
              <Input
                id="cp-nid"
                value={form.nid}
                disabled={!!p.nid}
                inputMode="numeric"
                maxLength={17}
                className="tabular"
                onChange={(e) => setForm((f) => ({ ...f, nid: e.target.value.replace(/\D/g, '') }))}
              />
            </Field>
          </div>
          <Button type="submit" disabled={!dirty || save.isPending}>
            {save.isPending && <Loader2 className="animate-spin" />} Save profile
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

export default function PortalAccountPage() {
  const profile = usePortalProfile();
  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader
        title="My account"
        description="Your details, your password and the devices you're logged in on."
      />
      {profile.isError ? (
        <ErrorState error={profile.error} onRetry={() => profile.refetch()} />
      ) : profile.isPending ? (
        <Skeleton className="h-64 w-full rounded-xl" />
      ) : (
        <ProfileCard
          key={JSON.stringify([profile.data.address, profile.data.areaId, profile.data.nid])}
          p={profile.data}
        />
      )}
      <AccountSettings />
    </div>
  );
}
