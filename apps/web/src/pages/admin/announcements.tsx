// notices shown at the top of the app for shops, customers, admins or everyone
import { useState } from 'react';
import { Loader2, Megaphone, Pencil, Plus } from 'lucide-react';
import { toast } from 'sonner';
import {
  announcementSchema,
  can,
  formatDateTime,
  type AnnouncementAudience,
  type AnnouncementTone,
} from '@dokankhata/shared';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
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
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { errorMessage } from '@/api/client';
import {
  useAdminAnnouncements,
  useSaveAnnouncement,
  useToggleAnnouncement,
} from '@/api/queries/admin';
import { useAuth } from '@/auth/auth';
import { Field, issuesToErrors } from '@/components/app/field';
import { PageHeader } from '@/components/app/page-header';
import { EmptyState, ErrorState } from '@/components/app/states';
import { Pill } from '@/components/app/status-badge';

type Row = NonNullable<ReturnType<typeof useAdminAnnouncements>['data']>[number];

const AUDIENCE_LABEL: Record<AnnouncementAudience, string> = {
  everyone: 'Everyone',
  shops: 'Shop owners & staff',
  customers: 'Customers',
  admins: 'Admins',
};
const TONE_PILL = { info: 'blue', warning: 'amber', success: 'green' } as const;

// '2026-12-01 14:05:00' <-> '2026-12-01T14:05' for datetime-local inputs
const toInput = (s: string | null) => (s ? s.slice(0, 16).replace(' ', 'T') : '');

function Editor({ row, open, onClose }: { row: Row | null; open: boolean; onClose: () => void }) {
  const save = useSaveAnnouncement();
  const [form, setForm] = useState({
    title: row?.title ?? '',
    body: row?.body ?? '',
    audience: (row?.audience ?? 'everyone') as AnnouncementAudience,
    tone: (row?.tone ?? 'info') as AnnouncementTone,
    startsAt: toInput(row?.startsAt ?? null),
    endsAt: toInput(row?.endsAt ?? null),
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = announcementSchema.safeParse(form);
    if (!parsed.success) return setErrors(issuesToErrors(parsed.error.issues));
    setErrors({});
    try {
      await save.mutateAsync({ ...form, id: row?.announcementId });
      toast.success(row ? 'Announcement updated' : 'Announcement posted');
      onClose();
    } catch (err) {
      toast.error('Could not save', { description: errorMessage(err) });
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{row ? 'Edit announcement' : 'New announcement'}</DialogTitle>
          <DialogDescription>
            Shows as a banner at the top of every page for the people you pick.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <Field label="Title" htmlFor="an-title" error={errors.title}>
            <Input
              id="an-title"
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              maxLength={120}
            />
          </Field>
          <Field label="Message" htmlFor="an-body" error={errors.body}>
            <Textarea
              id="an-body"
              value={form.body}
              onChange={(e) => setForm((f) => ({ ...f, body: e.target.value }))}
              rows={4}
              maxLength={1000}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Who sees it">
              <Select
                value={form.audience}
                onValueChange={(v) =>
                  setForm((f) => ({ ...f, audience: v as AnnouncementAudience }))
                }
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(AUDIENCE_LABEL).map(([k, v]) => (
                    <SelectItem key={k} value={k}>
                      {v}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Style">
              <Select
                value={form.tone}
                onValueChange={(v) => setForm((f) => ({ ...f, tone: v as AnnouncementTone }))}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="info">Info</SelectItem>
                  <SelectItem value="warning">Warning</SelectItem>
                  <SelectItem value="success">Good news</SelectItem>
                </SelectContent>
              </Select>
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Starts" htmlFor="an-start" optional hint="Empty = now">
              <Input
                id="an-start"
                type="datetime-local"
                value={form.startsAt}
                onChange={(e) => setForm((f) => ({ ...f, startsAt: e.target.value }))}
              />
            </Field>
            <Field
              label="Ends"
              htmlFor="an-end"
              optional
              error={errors.endsAt}
              hint="Empty = until you turn it off"
            >
              <Input
                id="an-end"
                type="datetime-local"
                value={form.endsAt}
                onChange={(e) => setForm((f) => ({ ...f, endsAt: e.target.value }))}
              />
            </Field>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending && <Loader2 className="animate-spin" />} {row ? 'Save' : 'Post it'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function AnnouncementsPage() {
  const { user } = useAuth();
  const list = useAdminAnnouncements();
  const toggle = useToggleAnnouncement();
  const manage = can(user?.adminRole, 'manage_announcements');
  // null = closed, 'new' = new one, a row = editing that one
  const [editing, setEditing] = useState<Row | 'new' | null>(null);

  return (
    <div>
      <PageHeader
        title="Announcements"
        description="Banners at the top of the app: outages, new features, reminders to get verified."
        actions={
          manage && (
            <Button onClick={() => setEditing('new')}>
              <Plus /> New announcement
            </Button>
          )
        }
      />
      {editing && (
        <Editor
          key={editing === 'new' ? 'new' : editing.announcementId}
          row={editing === 'new' ? null : editing}
          open
          onClose={() => setEditing(null)}
        />
      )}

      {list.isError ? (
        <ErrorState error={list.error} onRetry={() => list.refetch()} />
      ) : list.isPending ? (
        <Skeleton className="h-48 w-full rounded-xl" />
      ) : list.data.length === 0 ? (
        <Card>
          <EmptyState
            icon={Megaphone}
            title="No announcements yet"
            description="Post one to show a banner to shops or customers."
          />
        </Card>
      ) : (
        <Card className="gap-0 divide-y p-0">
          {list.data.map((a) => (
            <div
              key={a.announcementId}
              className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-start"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-medium">{a.title}</p>
                  {a.live ? (
                    <Pill t="green">Showing now</Pill>
                  ) : (
                    <Pill t="gray">{a.isActive ? 'Scheduled / ended' : 'Off'}</Pill>
                  )}
                  <Pill t={TONE_PILL[a.tone]}>{a.tone}</Pill>
                </div>
                <p className="text-sm text-muted-foreground">{a.body}</p>
                <p className="text-xs text-muted-foreground">
                  {AUDIENCE_LABEL[a.audience]} · from {formatDateTime(a.startsAt)}
                  {a.endsAt ? ` to ${formatDateTime(a.endsAt)}` : ', no end'} · by {a.createdByName}
                </p>
              </div>
              {manage && (
                <div className="flex shrink-0 items-center gap-3">
                  <Button size="sm" variant="ghost" onClick={() => setEditing(a)}>
                    <Pencil /> Edit
                  </Button>
                  <Switch
                    checked={a.isActive}
                    aria-label="Show this announcement"
                    onCheckedChange={async (v) => {
                      try {
                        await toggle.mutateAsync({ id: a.announcementId, isActive: v });
                        toast.success(v ? 'Turned on' : 'Turned off');
                      } catch (e) {
                        toast.error('Could not change it', { description: errorMessage(e) });
                      }
                    }}
                  />
                </div>
              )}
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}
