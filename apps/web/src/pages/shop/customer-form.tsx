// add a customer (customers/new) or change their account (customers/:id/edit).
// a customer is one person across all shops, found by phone. so adding someone who already
// buys elsewhere just opens an account here, their name and trust score come with them
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { ArrowLeft, Loader2, Phone, ShieldCheck, TriangleAlert, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import {
  ACCOUNT_STATUSES,
  newCustomerSchema,
  normalizePhone,
  PHONE_REGEX,
  updateAccountSchema,
  type AccountStatus,
} from '@dokankhata/shared';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { ApiError, errorMessage } from '@/api/client';
import {
  useAddGuarantor,
  useCreateCustomer,
  useCustomerDetail,
  useCustomerLookup,
  useUpdateAccount,
} from '@/api/queries/customers';
import { useAreas } from '@/api/queries/meta';
import { useShopSettings } from '@/api/queries/settings';
import { CustomerRiskCard } from '@/components/app/customer-risk-card';
import { Money } from '@/components/app/money';
import { PageHeader } from '@/components/app/page-header';
import { EmptyState, ErrorState } from '@/components/app/states';
import { useShop } from '@/lib/use-shop';

const STATUS_LABEL: Record<AccountStatus, string> = {
  active: 'Active, can buy on baki',
  blocked: 'Blocked, no new baki',
  closed: 'Closed',
};

// first error message per field from a zod result
function fieldErrors(issues: { path: PropertyKey[]; message: string }[]) {
  const out: Record<string, string> = {};
  for (const i of issues) {
    const k = String(i.path[0] ?? '');
    if (!out[k]) out[k] = i.message;
  }
  return out;
}

function FieldError({ msg }: { msg?: string }) {
  return msg ? <p className="text-xs text-destructive">{msg}</p> : null;
}

export default function CustomerFormPage() {
  const id = useParams().shopCustomerId;
  return id ? <EditCustomer shopCustomerId={Number(id)} /> : <NewCustomer />;
}

/* ------------------------------ add ------------------------------ */

function NewCustomer() {
  const shop = useShop();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const base = `/shop/${shop.shopId}`;

  const [phoneInput, setPhoneInput] = useState(params.get('phone') ?? '');
  const phone = normalizePhone(phoneInput);
  const phoneOk = PHONE_REGEX.test(phone);
  const lookup = useCustomerLookup(shop.shopId, phone);
  const settings = useShopSettings(shop.shopId);
  const areas = useAreas();
  const create = useCreateCustomer(shop.shopId);

  const [fullName, setFullName] = useState('');
  const [nid, setNid] = useState('');
  const [areaId, setAreaId] = useState<string>('');
  const [address, setAddress] = useState('');
  const [creditLimit, setCreditLimit] = useState('');
  const [dueDays, setDueDays] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const notFound = lookup.error instanceof ApiError && lookup.error.status === 404;
  const known = lookup.data; // on DokanKhata already (maybe at another shop)
  const hereAlready = !!known?.account;
  const newPerson = phoneOk && notFound;
  const showForm = phoneOk && !lookup.isFetching && (newPerson || (known && !hereAlready));

  // group areas by district for the select, same as the register page
  const areaList = areas.data;
  const areaGroups = useMemo(() => {
    const m = new Map<string, NonNullable<typeof areaList>>();
    for (const a of areaList ?? []) {
      const k = `${a.district}, ${a.division}`;
      m.set(k, [...(m.get(k) ?? []), a]);
    }
    return [...m.entries()];
  }, [areaList]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const input = {
      phone,
      // for someone we already know the API keeps their saved name, we just send it to pass validation
      fullName: known ? known.fullName : fullName,
      nid: known ? undefined : nid.trim(),
      areaId: !known && areaId ? Number(areaId) : undefined,
      address: known ? undefined : address.trim() || undefined,
      creditLimit: creditLimit === '' ? undefined : Number(creditLimit),
      dueDays: dueDays === '' ? undefined : Number(dueDays),
    };
    const parsed = newCustomerSchema.safeParse(input);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error.issues));
      return;
    }
    setErrors({});
    try {
      const res = await create.mutateAsync(input);
      toast.success(
        res.existingPerson ? `${input.fullName} can now buy here` : `${input.fullName} added`,
      );
      navigate(`${base}/customers/${res.shopCustomerId}`);
    } catch (err) {
      toast.error('Could not add the customer', { description: errorMessage(err) });
    }
  };

  return (
    <div className="max-w-2xl">
      <Link
        to={`${base}/customers`}
        className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> Customers
      </Link>
      <PageHeader
        title="Add customer"
        description="Start with their phone number. If they already buy on baki somewhere else, we’ll find them."
      />

      <form onSubmit={submit} className="space-y-6">
        <section className="space-y-3">
          <Label htmlFor="phone">Mobile number</Label>
          <div className="relative">
            <Phone className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="phone"
              value={phoneInput}
              onChange={(e) => setPhoneInput(e.target.value)}
              placeholder="01712345678"
              inputMode="tel"
              autoFocus
              className="tabular h-11 pl-9 text-base"
            />
            {lookup.isFetching && (
              <Loader2 className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-muted-foreground" />
            )}
          </div>
          {phone.length >= 11 && !phoneOk && (
            <p className="text-xs text-destructive">
              That doesn’t look like a Bangladeshi mobile number.
            </p>
          )}
          {lookup.isError && !notFound && (
            <ErrorState error={lookup.error} onRetry={() => lookup.refetch()} />
          )}

          {hereAlready && (
            <Card className="flex-row items-center justify-between gap-3 p-4 text-sm">
              <span>
                <span className="font-medium">{known!.fullName}</span>{' '}
                <span className="text-muted-foreground">already has an account here.</span>
              </span>
              <Button asChild size="sm" variant="outline">
                <Link to={`${base}/customers/${known!.account!.shopCustomerId}`}>Open khata</Link>
              </Button>
            </Card>
          )}
          {known && !hereAlready && (
            <>
              <p className="text-sm text-muted-foreground">
                Already on DokanKhata. Their name and trust score come from their other shops.
              </p>
              <CustomerRiskCard data={known} shopId={shop.shopId} />
            </>
          )}
        </section>

        {showForm && (
          <>
            {newPerson && (
              <Card className="gap-4 p-5">
                <h2 className="font-medium">About them</h2>
                <div className="space-y-2">
                  <Label htmlFor="name">Full name</Label>
                  <Input
                    id="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    aria-invalid={!!errors.fullName}
                    autoFocus
                  />
                  <FieldError msg={errors.fullName} />
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="nid">
                      NID <span className="font-normal text-muted-foreground">(optional)</span>
                    </Label>
                    <Input
                      id="nid"
                      value={nid}
                      onChange={(e) => setNid(e.target.value.replace(/\D/g, ''))}
                      inputMode="numeric"
                      maxLength={17}
                      className="tabular"
                      aria-invalid={!!errors.nid}
                    />
                    <FieldError msg={errors.nid} />
                  </div>
                  <div className="space-y-2">
                    <Label>
                      Area <span className="font-normal text-muted-foreground">(optional)</span>
                    </Label>
                    <Select value={areaId || undefined} onValueChange={setAreaId}>
                      <SelectTrigger className="w-full">
                        <SelectValue
                          placeholder={areas.isPending ? 'Loading areas…' : 'Pick area'}
                        />
                      </SelectTrigger>
                      <SelectContent className="max-h-72">
                        {areaGroups.map(([group, list]) => (
                          <SelectGroup key={group}>
                            <SelectLabel>{group}</SelectLabel>
                            {list.map((a) => (
                              <SelectItem key={a.areaId} value={String(a.areaId)}>
                                {a.name} <span className="text-muted-foreground">· {a.thana}</span>
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="address">
                    Address <span className="font-normal text-muted-foreground">(optional)</span>
                  </Label>
                  <Textarea
                    id="address"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    rows={2}
                  />
                </div>
              </Card>
            )}

            <Card className="gap-4 p-5">
              <div>
                <h2 className="font-medium">Baki at this shop</h2>
                <p className="text-xs text-muted-foreground">
                  Leave empty to use the shop’s defaults
                  {settings.data && (
                    <>
                      {' '}
                      (<Money value={settings.data.defaultCreditLimit} />,{' '}
                      {settings.data.defaultDueDays} days)
                    </>
                  )}
                  .
                </p>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="limit">Credit limit (৳)</Label>
                  <Input
                    id="limit"
                    value={creditLimit}
                    onChange={(e) => setCreditLimit(e.target.value.replace(/[^\d.]/g, ''))}
                    placeholder={settings.data ? String(settings.data.defaultCreditLimit) : ''}
                    inputMode="decimal"
                    className="tabular"
                    aria-invalid={!!errors.creditLimit}
                  />
                  <FieldError msg={errors.creditLimit} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="due">Days to pay</Label>
                  <Input
                    id="due"
                    value={dueDays}
                    onChange={(e) => setDueDays(e.target.value.replace(/\D/g, ''))}
                    placeholder={settings.data ? String(settings.data.defaultDueDays) : ''}
                    inputMode="numeric"
                    className="tabular"
                    aria-invalid={!!errors.dueDays}
                  />
                  <FieldError msg={errors.dueDays} />
                </div>
              </div>
            </Card>

            <div className="flex flex-wrap gap-2">
              <Button type="submit" size="lg" disabled={create.isPending}>
                {create.isPending ? <Loader2 className="animate-spin" /> : <UserPlus />}
                {known ? 'Open account here' : 'Add customer'}
              </Button>
              <Button asChild type="button" size="lg" variant="ghost">
                <Link to={`${base}/customers`}>Cancel</Link>
              </Button>
            </div>
          </>
        )}
      </form>
    </div>
  );
}

/* ------------------------------ edit ------------------------------ */

function EditCustomer({ shopCustomerId }: { shopCustomerId: number }) {
  const shop = useShop();
  const detail = useCustomerDetail(shop.shopId, shopCustomerId);

  if (!shop.isManager)
    return (
      <EmptyState
        icon={ShieldCheck}
        title="Only the owner or a manager can change accounts"
        description="Ask them to change the limit or block someone."
      />
    );
  if (detail.isError) return <ErrorState error={detail.error} onRetry={() => detail.refetch()} />;
  if (!detail.data)
    return (
      <div className="max-w-2xl space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    );
  // key so the form starts fresh if you jump to another customer
  return <EditForm key={shopCustomerId} shopCustomerId={shopCustomerId} data={detail.data} />;
}

type Detail = NonNullable<ReturnType<typeof useCustomerDetail>['data']>;

// split out so the inputs can start from the loaded account
function EditForm({ shopCustomerId, data }: { shopCustomerId: number; data: Detail }) {
  const shop = useShop();
  const navigate = useNavigate();
  const base = `/shop/${shop.shopId}`;
  const update = useUpdateAccount(shop.shopId, shopCustomerId);
  const a = data.account;

  const [creditLimit, setCreditLimit] = useState(String(a.creditLimit));
  const [dueDays, setDueDays] = useState(String(a.dueDays));
  const [status, setStatus] = useState<AccountStatus>(a.status);
  const [blockedReason, setBlockedReason] = useState(a.blockedReason ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    // only send what changed, so the audit log stays clean
    const input: Record<string, unknown> = {};
    if (Number(creditLimit) !== a.creditLimit) input.creditLimit = creditLimit;
    if (Number(dueDays) !== a.dueDays) input.dueDays = dueDays;
    if (
      status !== a.status ||
      (status === 'blocked' && blockedReason !== (a.blockedReason ?? ''))
    ) {
      input.status = status;
      input.blockedReason = blockedReason.trim() || undefined;
    }
    const parsed = updateAccountSchema.safeParse(input);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error.issues));
      return;
    }
    setErrors({});
    if (Object.keys(input).length === 0) {
      navigate(`${base}/customers/${shopCustomerId}`);
      return;
    }
    try {
      await update.mutateAsync(parsed.data);
      toast.success('Account updated');
      navigate(`${base}/customers/${shopCustomerId}`);
    } catch (err) {
      toast.error('Could not save', { description: errorMessage(err) });
    }
  };

  return (
    <div className="max-w-2xl">
      <Link
        to={`${base}/customers/${shopCustomerId}`}
        className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> {a.fullName}
      </Link>
      <PageHeader
        title={`Edit ${a.fullName}`}
        description="Changes to the limit or status are written to the audit log with your name."
      />

      <form onSubmit={submit} className="space-y-6">
        <Card className="gap-4 p-5">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="font-medium">Baki at this shop</h2>
            <span className="text-xs text-muted-foreground">
              owes <Money value={a.balance} exact />
            </span>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="limit">Credit limit (৳)</Label>
              <Input
                id="limit"
                value={creditLimit}
                onChange={(e) => setCreditLimit(e.target.value.replace(/[^\d.]/g, ''))}
                inputMode="decimal"
                className="tabular"
                aria-invalid={!!errors.creditLimit}
              />
              <FieldError msg={errors.creditLimit} />
              {Number(creditLimit) < a.balance && (
                <p className="text-xs text-warning">
                  Lower than what they owe now, so no new baki until they pay some back.
                </p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="due">Days to pay</Label>
              <Input
                id="due"
                value={dueDays}
                onChange={(e) => setDueDays(e.target.value.replace(/\D/g, ''))}
                inputMode="numeric"
                className="tabular"
                aria-invalid={!!errors.dueDays}
              />
              {errors.dueDays ? (
                <FieldError msg={errors.dueDays} />
              ) : (
                <p className="text-xs text-muted-foreground">
                  Only for new bills. Old due dates stay.
                </p>
              )}
            </div>
          </div>
        </Card>

        <Card className="gap-4 p-5">
          <h2 className="font-medium">Account status</h2>
          <Select value={status} onValueChange={(v) => setStatus(v as AccountStatus)}>
            <SelectTrigger className="w-full sm:w-72">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ACCOUNT_STATUSES.map((s) => (
                <SelectItem key={s} value={s}>
                  {STATUS_LABEL[s]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {status === 'blocked' && (
            <div className="space-y-2">
              <Label htmlFor="reason">Why?</Label>
              <Input
                id="reason"
                value={blockedReason}
                onChange={(e) => setBlockedReason(e.target.value)}
                placeholder="e.g. 3 broken promises, hasn't paid since Eid"
                maxLength={150}
                aria-invalid={!!errors.blockedReason}
              />
              <FieldError msg={errors.blockedReason} />
            </div>
          )}
        </Card>

        <div className="flex flex-wrap gap-2">
          <Button type="submit" size="lg" disabled={update.isPending}>
            {update.isPending && <Loader2 className="animate-spin" />} Save changes
          </Button>
          <Button asChild type="button" size="lg" variant="ghost">
            <Link to={`${base}/customers/${shopCustomerId}`}>Cancel</Link>
          </Button>
        </div>
      </form>

      <Guarantors
        shopCustomerId={shopCustomerId}
        customerId={a.customerId}
        list={data.guarantors}
      />
    </div>
  );
}

// jamindar: someone who promises to pay if this customer doesn't.
// the DB checks they're a customer here and not the same person
function Guarantors({
  shopCustomerId,
  customerId,
  list,
}: {
  shopCustomerId: number;
  customerId: number;
  list: { customerId: number; fullName: string; phone: string; guaranteeLimit: number }[];
}) {
  const shop = useShop();
  const [phoneInput, setPhoneInput] = useState('');
  const [limit, setLimit] = useState('');
  const phone = normalizePhone(phoneInput);
  const lookup = useCustomerLookup(shop.shopId, phone);
  const add = useAddGuarantor(shop.shopId, shopCustomerId);

  const g = lookup.data;
  const notFound = lookup.error instanceof ApiError && lookup.error.status === 404;
  const problem = !g
    ? null
    : g.customerId === customerId
      ? 'A customer can’t be their own guarantor.'
      : !g.account
        ? `${g.fullName} isn’t a customer at this shop. Add them first.`
        : list.some((x) => x.customerId === g.customerId)
          ? `${g.fullName} already guarantees this account.`
          : null;
  const late = g?.account && g.account.maxDaysOverdue > 0;

  const submit = async () => {
    if (!g || problem || !(Number(limit) > 0)) return;
    try {
      await add.mutateAsync({ guarantorCustomerId: g.customerId, guaranteeLimit: Number(limit) });
      toast.success(`${g.fullName} added as guarantor`);
      setPhoneInput('');
      setLimit('');
    } catch (err) {
      toast.error('Could not add the guarantor', { description: errorMessage(err) });
    }
  };

  return (
    <Card className="mt-8 gap-0 p-0">
      <div className="border-b px-5 py-4">
        <h2 className="font-medium">Guarantors (jamindar)</h2>
        <p className="text-xs text-muted-foreground">
          Someone from this shop who agrees to pay if this customer doesn’t.
        </p>
      </div>
      {list.length > 0 && (
        <ul className="divide-y border-b text-sm">
          {list.map((x) => (
            <li key={x.customerId} className="flex justify-between gap-3 px-5 py-3">
              <span>
                <span className="font-medium">{x.fullName}</span>
                <span className="tabular block text-xs text-muted-foreground">{x.phone}</span>
              </span>
              <span className="text-right text-xs text-muted-foreground">
                up to
                <Money value={x.guaranteeLimit} className="block text-sm text-foreground" />
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="space-y-3 p-5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_160px_auto] sm:items-end">
          <div className="space-y-2">
            <Label htmlFor="g-phone">Their phone</Label>
            <Input
              id="g-phone"
              value={phoneInput}
              onChange={(e) => setPhoneInput(e.target.value)}
              placeholder="01712345678"
              inputMode="tel"
              className="tabular"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="g-limit">Up to (৳)</Label>
            <Input
              id="g-limit"
              value={limit}
              onChange={(e) => setLimit(e.target.value.replace(/[^\d.]/g, ''))}
              inputMode="decimal"
              className="tabular"
            />
          </div>
          <Button
            type="button"
            variant="outline"
            disabled={!g || !!problem || !(Number(limit) > 0) || add.isPending}
            onClick={submit}
          >
            {add.isPending ? <Loader2 className="animate-spin" /> : <ShieldCheck />} Add
          </Button>
        </div>
        {lookup.isFetching && <p className="text-xs text-muted-foreground">Looking up…</p>}
        {notFound && <p className="text-xs text-destructive">Nobody with this number.</p>}
        {g && !problem && (
          <p className="text-sm">
            <span className="font-medium">{g.fullName}</span>{' '}
            <span className="text-muted-foreground">
              owes <Money value={g.account!.balance} /> here
            </span>
          </p>
        )}
        {problem && <p className="text-xs text-destructive">{problem}</p>}
        {!problem && late && (
          <p className="flex items-center gap-1.5 text-xs text-warning">
            <TriangleAlert className="size-3.5" /> They are {g!.account!.maxDaysOverdue} days late
            on their own baki. A late guarantor is a weak guarantee.
          </p>
        )}
      </div>
    </Card>
  );
}
