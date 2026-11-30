// Staff management page — list who works here, add by phone, toggle role/credit, mark as left.
// Manager/owner only for all mutations.
import { useState } from 'react';
import {
  Check,
  Loader2,
  Phone,
  ShieldCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  newStaffSchema,
  normalizePhone,
  PHONE_REGEX,
  STAFF_ROLES,
  type StaffRole,
} from '@dokankhata/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { ApiError, errorMessage } from '@/api/client';
import { useAddStaff, useStaff, useUpdateStaff } from '@/api/queries/staff';
import { PageHeader } from '@/components/app/page-header';
import { EmptyState, ErrorState } from '@/components/app/states';
import { useShop } from '@/lib/use-shop';
import { useAuth } from '@/auth/auth';
import { Pill } from '@/components/app/status-badge';

type StaffRow = {
  userId: number;
  fullName: string;
  phone: string;
  staffRole: StaffRole;
  canGiveCredit: boolean;
  joinedOn: string;
  leftOn: string | null;
  userStatus: string;
  lastLoginAt: string | null;
};

function FieldError({ msg }: { msg?: string }) {
  return msg ? <p className="mt-1 text-xs text-destructive">{msg}</p> : null;
}

/* ------------------------------------------------------------------ */
/* Add staff dialog                                                     */
/* ------------------------------------------------------------------ */
function AddStaffDialog({ shopId }: { shopId: number }) {
  const [open, setOpen] = useState(false);
  const [phoneInput, setPhoneInput] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [staffRole, setStaffRole] = useState<StaffRole>('cashier');
  const [canGiveCredit, setCanGiveCredit] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const addStaff = useAddStaff(shopId);

  const phone = normalizePhone(phoneInput);
  const phoneOk = PHONE_REGEX.test(phone);

  const reset = () => {
    setPhoneInput('');
    setFullName('');
    setPassword('');
    setStaffRole('cashier');
    setCanGiveCredit(false);
    setErrors({});
  };

  const submit = async () => {
    const input = {
      phone,
      fullName: fullName.trim(),
      password: password || undefined,
      staffRole,
      canGiveCredit,
    };
    const parsed = newStaffSchema.safeParse(input);
    if (!parsed.success) {
      const errs: Record<string, string> = {};
      for (const i of parsed.error.issues) {
        const k = String(i.path[0] ?? '');
        if (!errs[k]) errs[k] = i.message;
      }
      setErrors(errs);
      return;
    }
    setErrors({});
    try {
      await addStaff.mutateAsync(parsed.data);
      toast.success(`${fullName || phone} added to staff`);
      reset();
      setOpen(false);
    } catch (e) {
      if (e instanceof ApiError && e.status === 422) {
        toast.error('Could not add staff', { description: e.message });
      } else {
        toast.error('Could not add staff', { description: errorMessage(e) });
      }
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (!v) reset();
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" className="gap-1.5">
          <UserPlus className="size-4" /> Add staff
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Add staff member</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          {/* Phone */}
          <div className="space-y-1">
            <Label htmlFor="staff-phone">
              Mobile number <span className="text-destructive">*</span>
            </Label>
            <div className="relative">
              <Phone className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="staff-phone"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder="01712345678"
                inputMode="tel"
                className="tabular pl-9"
                autoFocus
              />
            </div>
            {phoneInput && phone.length >= 11 && !phoneOk && (
              <p className="text-xs text-destructive">
                That doesn't look like a Bangladeshi mobile number.
              </p>
            )}
            <FieldError msg={errors.phone} />
          </div>

          {/* Full name */}
          <div className="space-y-1">
            <Label htmlFor="staff-name">
              Full name{' '}
              <span className="font-normal text-muted-foreground text-xs">
                (only needed for new logins)
              </span>
            </Label>
            <Input
              id="staff-name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Jamal Hossain"
            />
            <FieldError msg={errors.fullName} />
          </div>

          {/* Password */}
          <div className="space-y-1">
            <Label htmlFor="staff-pass">
              Password{' '}
              <span className="font-normal text-muted-foreground text-xs">
                (only needed for new logins)
              </span>
            </Label>
            <Input
              id="staff-pass"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Min 8 characters"
            />
            <FieldError msg={errors.password} />
          </div>

          {/* Role */}
          <div className="space-y-1">
            <Label>Role</Label>
            <Select value={staffRole} onValueChange={(v) => setStaffRole(v as StaffRole)}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="cashier">Cashier</SelectItem>
                <SelectItem value="manager">Manager</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Can give credit */}
          <div className="flex items-center justify-between rounded-lg border px-4 py-3">
            <div>
              <p className="text-sm font-medium">Can give credit</p>
              <p className="text-xs text-muted-foreground">
                Allow this person to record baki sales
              </p>
            </div>
            <Switch checked={canGiveCredit} onCheckedChange={setCanGiveCredit} />
          </div>

          <div className="flex gap-2 pt-1">
            <Button variant="outline" className="flex-1" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              className="flex-1"
              onClick={submit}
              disabled={addStaff.isPending || !phoneOk}
            >
              {addStaff.isPending ? <Loader2 className="animate-spin" /> : <UserPlus className="size-4" />}
              Add
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* One staff row (inline toggles for role + credit)                    */
/* ------------------------------------------------------------------ */
function StaffMemberRow({
  member,
  shopId,
  canEdit,
  currentUserId,
}: {
  member: StaffRow;
  shopId: number;
  canEdit: boolean;
  currentUserId: number;
}) {
  const update = useUpdateStaff(shopId);
  const isLeft = !!member.leftOn;
  const isSelf = member.userId === currentUserId;

  const toggle = async (patch: Parameters<typeof update.mutateAsync>[0]) => {
    try {
      await update.mutateAsync(patch);
    } catch (e) {
      toast.error('Could not update staff', { description: errorMessage(e) });
    }
  };

  return (
    <TableRow className={isLeft ? 'opacity-50' : ''}>
      {/* name */}
      <TableCell>
        <p className="font-medium leading-tight">{member.fullName}</p>
        <p className="tabular text-xs text-muted-foreground">{member.phone}</p>
      </TableCell>

      {/* role */}
      <TableCell>
        {canEdit && !isLeft ? (
          <Select
            value={member.staffRole}
            onValueChange={(v) =>
              toggle({ userId: member.userId, staffRole: v as StaffRole })
            }
            disabled={update.isPending}
          >
            <SelectTrigger className="h-8 w-32 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STAFF_ROLES.map((r) => (
                <SelectItem key={r} value={r} className="text-xs capitalize">
                  {r.charAt(0).toUpperCase() + r.slice(1)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          <Badge variant="secondary" className="text-xs capitalize">
            {member.staffRole}
          </Badge>
        )}
      </TableCell>

      {/* can give credit */}
      <TableCell className="text-center">
        {canEdit && !isLeft ? (
          <Switch
            checked={member.canGiveCredit}
            onCheckedChange={(v) =>
              toggle({ userId: member.userId, canGiveCredit: v })
            }
            disabled={update.isPending}
          />
        ) : member.canGiveCredit ? (
          <Check className="mx-auto size-4 text-success" />
        ) : (
          <X className="mx-auto size-4 text-muted-foreground" />
        )}
      </TableCell>

      {/* joined */}
      <TableCell className="text-sm text-muted-foreground">
        {member.joinedOn}
      </TableCell>

      {/* status pill */}
      <TableCell>
        {isLeft ? (
          <Pill t="gray">Left {member.leftOn}</Pill>
        ) : member.userStatus === 'suspended' ? (
          <Pill t="red">Suspended</Pill>
        ) : (
          <Pill t="green">Active</Pill>
        )}
      </TableCell>

      {/* action */}
      {canEdit && (
        <TableCell className="text-right">
          {!isLeft ? (
            <Button
              variant="ghost"
              size="sm"
              className="h-8 gap-1 text-xs text-muted-foreground hover:text-destructive"
              disabled={isSelf || update.isPending}
              title={isSelf ? "You can't remove yourself" : 'Mark as left'}
              onClick={() => toggle({ userId: member.userId, left: true })}
            >
              <UserMinus className="size-3.5" />
              Left
            </Button>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              className="h-8 gap-1 text-xs text-muted-foreground"
              disabled={update.isPending}
              onClick={() => toggle({ userId: member.userId, left: false })}
            >
              <UserPlus className="size-3.5" />
              Rejoin
            </Button>
          )}
        </TableCell>
      )}
    </TableRow>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                 */
/* ------------------------------------------------------------------ */
export default function StaffPage() {
  const shop = useShop();
  const { user } = useAuth();
  const staff = useStaff(shop.shopId);
  const [showLeft, setShowLeft] = useState(false);

  const rows = (staff.data ?? []) as StaffRow[];
  const active = rows.filter((r) => !r.leftOn);
  const left = rows.filter((r) => !!r.leftOn);
  const visible = showLeft ? rows : active;

  return (
    <div>
      <PageHeader
        title="Staff"
        description="Who works here and who may record baki sales."
        actions={
          shop.isManager ? <AddStaffDialog shopId={shop.shopId} /> : undefined
        }
      />

      {/* toolbar */}
      <div className="mb-4 flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {active.length} active · {left.length} left
        </p>
        {left.length > 0 && (
          <label className="flex cursor-pointer items-center gap-2 text-sm text-muted-foreground">
            <Switch checked={showLeft} onCheckedChange={setShowLeft} />
            Show who left
          </label>
        )}
      </div>

      {staff.isPending ? (
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-14 w-full" />
          ))}
        </div>
      ) : staff.isError ? (
        <ErrorState error={staff.error} onRetry={() => staff.refetch()} />
      ) : visible.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No staff yet"
          description="Add a phone number to give someone access to this shop."
        />
      ) : (
        <Card className="gap-0 overflow-hidden p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead className="text-center">Can give credit</TableHead>
                  <TableHead>Joined</TableHead>
                  <TableHead>Status</TableHead>
                  {shop.isManager && <TableHead />}
                </TableRow>
              </TableHeader>
              <TableBody>
                {visible.map((m) => (
                  <StaffMemberRow
                    key={m.userId}
                    member={m}
                    shopId={shop.shopId}
                    canEdit={shop.isManager}
                    currentUserId={user?.userId ?? -1}
                  />
                ))}
              </TableBody>
            </Table>
          </div>
        </Card>
      )}

      {!shop.isManager && (
        <p className="mt-4 flex items-center gap-1.5 text-xs text-muted-foreground">
          <ShieldCheck className="size-3.5" />
          Only the owner or a manager can add staff or change roles.
        </p>
      )}
    </div>
  );
}
