// settings > shop profile: name, type, contact details, area and the credit defaults
import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { formatDate, SHOP_TYPES, updateShopSchema, type ShopType } from '@dokankhata/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { errorMessage } from '@/api/client';
import { useUpdateShopSettings } from '@/api/queries/settings';
import { AreaSelect } from '@/components/app/area-select';
import { Field, issuesToErrors } from '@/components/app/field';
import { useShop } from '@/lib/use-shop';
import type { ShopSettings } from './types';

export const SHOP_TYPE_LABEL: Record<ShopType, string> = {
  grocery: 'Grocery',
  pharmacy: 'Pharmacy',
  hardware: 'Hardware',
  stationery: 'Stationery',
  tea_stall: 'Tea stall',
  cosmetics: 'Cosmetics',
  electronics: 'Electronics',
  other: 'Other',
};

export function ProfileTab({ data }: { data: ShopSettings }) {
  const shop = useShop();
  const update = useUpdateShopSettings(shop.shopId);
  const readOnly = !shop.isManager;

  const initial = {
    name: data.name,
    shopType: data.shopType as ShopType,
    phone: data.phone,
    email: data.email ?? '',
    address: data.address,
    areaId: String(data.areaId),
    defaultCreditLimit: String(data.defaultCreditLimit),
    defaultDueDays: String(data.defaultDueDays),
  };
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const dirty = JSON.stringify(form) !== JSON.stringify(initial);
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const input = {
      name: form.name.trim(),
      shopType: form.shopType,
      phone: form.phone.trim(),
      email: form.email.trim(),
      address: form.address.trim(),
      areaId: Number(form.areaId),
      defaultCreditLimit: form.defaultCreditLimit,
      defaultDueDays: form.defaultDueDays,
    };
    const parsed = updateShopSchema.safeParse(input);
    if (!parsed.success) return setErrors(issuesToErrors(parsed.error.issues));
    setErrors({});
    try {
      await update.mutateAsync(input);
      toast.success('Settings saved');
    } catch (err) {
      toast.error('Could not save settings', { description: errorMessage(err) });
    }
  };

  return (
    <form onSubmit={submit} className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Shop profile</CardTitle>
          <CardDescription>What customers and the DokanKhata team see.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Shop name" htmlFor="shop-name" error={errors.name}>
              <Input
                id="shop-name"
                value={form.name}
                onChange={(e) => set('name', e.target.value)}
                disabled={readOnly}
                aria-invalid={!!errors.name}
              />
            </Field>
            <Field label="Shop type">
              <Select
                value={form.shopType}
                onValueChange={(v) => set('shopType', v as ShopType)}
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
            </Field>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Phone" htmlFor="shop-phone" error={errors.phone}>
              <Input
                id="shop-phone"
                value={form.phone}
                onChange={(e) => set('phone', e.target.value)}
                inputMode="tel"
                className="tabular"
                disabled={readOnly}
                aria-invalid={!!errors.phone}
              />
            </Field>
            <Field label="Email" htmlFor="shop-email" optional error={errors.email}>
              <Input
                id="shop-email"
                type="email"
                value={form.email}
                onChange={(e) => set('email', e.target.value)}
                disabled={readOnly}
                aria-invalid={!!errors.email}
              />
            </Field>
          </div>

          <Field label="Address" htmlFor="shop-address" error={errors.address}>
            <Input
              id="shop-address"
              value={form.address}
              onChange={(e) => set('address', e.target.value)}
              disabled={readOnly}
              aria-invalid={!!errors.address}
            />
          </Field>

          <Field label="Area" htmlFor="shop-area" error={errors.areaId}>
            <AreaSelect
              id="shop-area"
              value={form.areaId}
              onChange={(v) => set('areaId', v)}
              disabled={readOnly}
            />
          </Field>

          <Field
            label="Trade licence no."
            hint={
              data.tradeLicenceNo
                ? 'Set when your shop was verified. Contact support to change it.'
                : 'Added when your shop gets verified (Verification tab).'
            }
          >
            <Input value={data.tradeLicenceNo ?? 'Not verified yet'} disabled className="tabular" />
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Credit defaults</CardTitle>
          <CardDescription>
            Applied to new customers. Existing accounts keep their own limits.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field
            label="Default credit limit (৳)"
            htmlFor="default-limit"
            error={errors.defaultCreditLimit}
          >
            <Input
              id="default-limit"
              value={form.defaultCreditLimit}
              onChange={(e) => set('defaultCreditLimit', e.target.value.replace(/[^\d.]/g, ''))}
              inputMode="decimal"
              className="tabular"
              disabled={readOnly}
              aria-invalid={!!errors.defaultCreditLimit}
            />
          </Field>
          <Field
            label="Default days to pay (1–90)"
            htmlFor="default-days"
            error={errors.defaultDueDays}
          >
            <Input
              id="default-days"
              value={form.defaultDueDays}
              onChange={(e) => set('defaultDueDays', e.target.value.replace(/\D/g, ''))}
              inputMode="numeric"
              className="tabular"
              disabled={readOnly}
              aria-invalid={!!errors.defaultDueDays}
            />
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">About this shop</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <div className="flex justify-between gap-3">
            <span className="text-muted-foreground">Owner</span>
            <span className="text-right font-medium">{data.ownerName}</span>
          </div>
          <Separator />
          <div className="flex justify-between gap-3">
            <span className="text-muted-foreground">Currently in</span>
            <span className="text-right">
              {data.areaName}, {data.thana}, {data.district}
            </span>
          </div>
          <Separator />
          <div className="flex justify-between gap-3">
            <span className="text-muted-foreground">Registered</span>
            <span>{formatDate(data.createdAt)}</span>
          </div>
          {data.verifiedAt && (
            <>
              <Separator />
              <div className="flex justify-between gap-3">
                <span className="text-muted-foreground">Verified</span>
                <span>{formatDate(data.verifiedAt)}</span>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {!readOnly && (
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={!dirty || update.isPending} size="lg">
            {update.isPending && <Loader2 className="animate-spin" />}
            Save changes
          </Button>
          {!dirty && <span className="text-xs text-muted-foreground">No unsaved changes</span>}
        </div>
      )}
    </form>
  );
}
