// Shop settings page — profile, credit defaults, and verification status banner.
// Manager/owner only for edits.
import { useEffect, useState } from 'react';
import { Building2, CheckCircle2, Clock, Loader2, ShieldCheck, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { SHOP_TYPES, updateShopSchema, type ShopType } from '@dokankhata/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { errorMessage } from '@/api/client';
import { useAreas } from '@/api/queries/meta';
import { useShopSettings, useUpdateShopSettings } from '@/api/queries/settings';
import { Money } from '@/components/app/money';
import { PageHeader } from '@/components/app/page-header';
import { ErrorState } from '@/components/app/states';
import { useShop } from '@/lib/use-shop';

const SHOP_TYPE_LABEL: Record<ShopType, string> = {
  grocery: 'Grocery',
  pharmacy: 'Pharmacy',
  hardware: 'Hardware',
  stationery: 'Stationery',
  tea_stall: 'Tea stall',
  cosmetics: 'Cosmetics',
  electronics: 'Electronics',
  other: 'Other',
};

function FieldError({ msg }: { msg?: string }) {
  return msg ? <p className="mt-1 text-xs text-destructive">{msg}</p> : null;
}

/* ------------------------------------------------------------------ */
/* Verification status banner                                          */
/* ------------------------------------------------------------------ */
function VerificationBanner({
  status,
  verifiedAt,
}: {
  status: string;
  verifiedAt: string | null;
}) {
  if (status === 'active' && verifiedAt) {
    return (
      <div className="mb-6 flex items-center gap-3 rounded-xl border border-success/30 bg-success/8 px-5 py-4">
        <CheckCircle2 className="size-5 shrink-0 text-success" />
        <div>
          <p className="text-sm font-medium text-success">Shop verified</p>
          <p className="text-xs text-muted-foreground">
            Verified on {new Date(verifiedAt).toLocaleDateString('en-BD', { dateStyle: 'long' })}
          </p>
        </div>
      </div>
    );
  }
  if (status === 'pending') {
    return (
      <div className="mb-6 flex items-center gap-3 rounded-xl border border-warning/30 bg-warning/8 px-5 py-4">
        <Clock className="size-5 shrink-0 text-warning" />
        <div>
          <p className="text-sm font-medium">Pending verification</p>
          <p className="text-xs text-muted-foreground">
            An admin will review your shop. Some features are limited until then.
          </p>
        </div>
      </div>
    );
  }
  if (status === 'suspended') {
    return (
      <div className="mb-6 flex items-center gap-3 rounded-xl border border-destructive/30 bg-destructive/8 px-5 py-4">
        <XCircle className="size-5 shrink-0 text-destructive" />
        <div>
          <p className="text-sm font-medium text-destructive">Shop suspended</p>
          <p className="text-xs text-muted-foreground">
            Contact support for more information.
          </p>
        </div>
      </div>
    );
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Settings form                                                        */
/* ------------------------------------------------------------------ */
type ShopData = {
  shopId: number;
  name: string;
  shopType: string;
  tradeLicenceNo: string | null;
  address: string;
  phone: string;
  areaId: number;
  areaName: string;
  thana: string;
  district: string;
  defaultCreditLimit: number;
  defaultDueDays: number;
  status: string;
  verifiedAt: string | null;
  createdAt: string;
  ownerName: string;
};

function SettingsForm({ data }: { data: ShopData }) {
  const shop = useShop();
  const areas = useAreas();
  const update = useUpdateShopSettings(shop.shopId);

  const [name, setName] = useState(data.name);
  const [shopType, setShopType] = useState<ShopType>(data.shopType as ShopType);
  const [tradeLicenceNo, setTradeLicenceNo] = useState(data.tradeLicenceNo ?? '');
  const [address, setAddress] = useState(data.address);
  const [phone, setPhone] = useState(data.phone);
  const [areaId, setAreaId] = useState(String(data.areaId));
  const [defaultCreditLimit, setDefaultCreditLimit] = useState(String(data.defaultCreditLimit));
  const [defaultDueDays, setDefaultDueDays] = useState(String(data.defaultDueDays));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState(false);

  // reset when server data refreshes
  useEffect(() => {
    setName(data.name);
    setShopType(data.shopType as ShopType);
    setTradeLicenceNo(data.tradeLicenceNo ?? '');
    setAddress(data.address);
    setPhone(data.phone);
    setAreaId(String(data.areaId));
    setDefaultCreditLimit(String(data.defaultCreditLimit));
    setDefaultDueDays(String(data.defaultDueDays));
    setDirty(false);
  }, [data]);

  const mark = () => setDirty(true);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const input = {
      name: name.trim(),
      shopType,
      tradeLicenceNo: tradeLicenceNo.trim() || undefined,
      address: address.trim(),
      phone: phone.trim(),
      areaId: Number(areaId),
      defaultCreditLimit: Number(defaultCreditLimit),
      defaultDueDays: Number(defaultDueDays),
    };
    const parsed = updateShopSchema.safeParse(input);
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
      await update.mutateAsync(parsed.data);
      toast.success('Settings saved');
      setDirty(false);
    } catch (e) {
      toast.error('Could not save settings', { description: errorMessage(e) });
    }
  };

  const readOnly = !shop.isManager;

  // group areas for select
  const areaGroups = new Map<string, { areaId: number; name: string; thana: string }[]>();
  for (const a of areas.data ?? []) {
    const key = `${a.district}, ${a.division}`;
    areaGroups.set(key, [...(areaGroups.get(key) ?? []), a]);
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      {/* ---- Profile ---- */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Shop profile</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="shop-name">Shop name</Label>
              <Input
                id="shop-name"
                value={name}
                onChange={(e) => { setName(e.target.value); mark(); }}
                disabled={readOnly}
                aria-invalid={!!errors.name}
              />
              <FieldError msg={errors.name} />
            </div>
            <div className="space-y-1">
              <Label>Shop type</Label>
              <Select
                value={shopType}
                onValueChange={(v) => { setShopType(v as ShopType); mark(); }}
                disabled={readOnly}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SHOP_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {SHOP_TYPE_LABEL[t]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="shop-phone">Phone</Label>
              <Input
                id="shop-phone"
                value={phone}
                onChange={(e) => { setPhone(e.target.value); mark(); }}
                inputMode="tel"
                className="tabular"
                disabled={readOnly}
                aria-invalid={!!errors.phone}
              />
              <FieldError msg={errors.phone} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="trade-licence">
                Trade licence no.{' '}
                <span className="font-normal text-muted-foreground text-xs">(optional)</span>
              </Label>
              <Input
                id="trade-licence"
                value={tradeLicenceNo}
                onChange={(e) => { setTradeLicenceNo(e.target.value); mark(); }}
                disabled={readOnly}
                maxLength={30}
              />
            </div>
          </div>

          <div className="space-y-1">
            <Label htmlFor="shop-address">Address</Label>
            <Input
              id="shop-address"
              value={address}
              onChange={(e) => { setAddress(e.target.value); mark(); }}
              disabled={readOnly}
              aria-invalid={!!errors.address}
            />
            <FieldError msg={errors.address} />
          </div>

          <div className="space-y-1">
            <Label>Area</Label>
            {areas.isPending ? (
              <Skeleton className="h-9 w-full" />
            ) : (
              <Select
                value={areaId}
                onValueChange={(v) => { setAreaId(v); mark(); }}
                disabled={readOnly}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Pick area" />
                </SelectTrigger>
                <SelectContent className="max-h-72">
                  {[...areaGroups.entries()].map(([group, list]) => (
                    <div key={group}>
                      <p className="px-2 py-1.5 text-xs font-semibold text-muted-foreground">
                        {group}
                      </p>
                      {list.map((a) => (
                        <SelectItem key={a.areaId} value={String(a.areaId)}>
                          {a.name}{' '}
                          <span className="text-muted-foreground text-xs">· {a.thana}</span>
                        </SelectItem>
                      ))}
                    </div>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
        </CardContent>
      </Card>

      {/* ---- Credit defaults ---- */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Credit defaults</CardTitle>
          <p className="text-xs text-muted-foreground">
            Applied to new customers. Existing accounts keep their own limits.
          </p>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="default-limit">Default credit limit (৳)</Label>
            <Input
              id="default-limit"
              value={defaultCreditLimit}
              onChange={(e) => { setDefaultCreditLimit(e.target.value.replace(/[^\d.]/g, '')); mark(); }}
              inputMode="decimal"
              className="tabular"
              disabled={readOnly}
              aria-invalid={!!errors.defaultCreditLimit}
            />
            <FieldError msg={errors.defaultCreditLimit} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="default-days">Default days to pay (1–90)</Label>
            <Input
              id="default-days"
              value={defaultDueDays}
              onChange={(e) => { setDefaultDueDays(e.target.value.replace(/\D/g, '')); mark(); }}
              inputMode="numeric"
              className="tabular"
              disabled={readOnly}
              aria-invalid={!!errors.defaultDueDays}
            />
            <FieldError msg={errors.defaultDueDays} />
          </div>
        </CardContent>
      </Card>

      {/* ---- Info (read-only) ---- */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">About this shop</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <div className="flex justify-between gap-3">
            <span className="text-muted-foreground">Owner</span>
            <span className="font-medium">{data.ownerName}</span>
          </div>
          <Separator />
          <div className="flex justify-between gap-3">
            <span className="text-muted-foreground">Currently in</span>
            <span>
              {data.areaName}, {data.thana}, {data.district}
            </span>
          </div>
          <Separator />
          <div className="flex justify-between gap-3">
            <span className="text-muted-foreground">Registered</span>
            <span>
              {new Date(data.createdAt).toLocaleDateString('en-BD', { dateStyle: 'long' })}
            </span>
          </div>
        </CardContent>
      </Card>

      {shop.isManager && (
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={!dirty || update.isPending} size="lg">
            {update.isPending && <Loader2 className="animate-spin" />}
            Save changes
          </Button>
          {!dirty && (
            <span className="text-xs text-muted-foreground">No unsaved changes</span>
          )}
        </div>
      )}

      {readOnly && (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <ShieldCheck className="size-3.5" />
          Only the owner or a manager can change settings.
        </p>
      )}
    </form>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                 */
/* ------------------------------------------------------------------ */
export default function SettingsPage() {
  const shop = useShop();
  const settings = useShopSettings(shop.shopId);

  return (
    <div className="max-w-2xl">
      <PageHeader
        title="Shop settings"
        description="Profile, contact details and default credit terms for new customers."
        eyebrow={
          <span className="flex items-center gap-1.5">
            <Building2 className="size-3.5" /> {shop.name}
          </span>
        }
      />

      {settings.data && (
        <VerificationBanner
          status={settings.data.status}
          verifiedAt={settings.data.verifiedAt}
        />
      )}

      {settings.isPending ? (
        <div className="space-y-4">
          <Skeleton className="h-64 w-full rounded-xl" />
          <Skeleton className="h-36 w-full rounded-xl" />
        </div>
      ) : settings.isError ? (
        <ErrorState error={settings.error} onRetry={() => settings.refetch()} />
      ) : (
        <SettingsForm data={settings.data as ShopData} />
      )}
    </div>
  );
}
