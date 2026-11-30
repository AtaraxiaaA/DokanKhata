// settings > verification. the owner sends the shop's details to the DokanKhata team,
// an admin approves it (the shop goes live) or declines it with a comment, and the owner
// fixes the flagged parts and sends it again. every request stays in the history below
import { useState } from 'react';
import {
  BadgeCheck,
  Building2,
  CheckCircle2,
  Clock,
  FileText,
  History,
  IdCard,
  Loader2,
  MapPin,
  Phone,
  Send,
  ShieldAlert,
  Undo2,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  BUSINESS_TYPE_LABEL,
  BUSINESS_TYPES,
  formatDate,
  formatDateTime,
  VERIFICATION_SECTION_LABEL,
  VERIFICATION_STATUS_LABEL,
  verificationRequestSchema,
  type BusinessType,
  type VerificationSection,
} from '@dokankhata/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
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
import { Textarea } from '@/components/ui/textarea';
import { errorMessage } from '@/api/client';
import {
  useShopVerification,
  useSubmitVerification,
  useWithdrawVerification,
} from '@/api/queries/verification';
import { AreaSelect } from '@/components/app/area-select';
import { ConfirmDialog } from '@/components/app/confirm-dialog';
import { Field, issuesToErrors } from '@/components/app/field';
import { ErrorState } from '@/components/app/states';
import { Pill } from '@/components/app/status-badge';
import { useShop } from '@/lib/use-shop';
import { hoursLabel, hoursSince, timeAgo } from '@/lib/device';
import { cn } from '@/lib/utils';

type Data = NonNullable<ReturnType<typeof useShopVerification>['data']>;
type Request = NonNullable<Data['latest']>;

const STATUS_TONE = {
  submitted: 'blue',
  approved: 'green',
  rejected: 'red',
  withdrawn: 'gray',
} as const;

const flagsOf = (r: Request | null) =>
  (r?.flaggedSections?.split(',').filter(Boolean) ?? []) as VerificationSection[];

// ------------------------------------------------------------------ status card
function StatusHero({ data, isOwner }: { data: Data; isOwner: boolean }) {
  const { shop, latest, rules } = data;
  const withdraw = useWithdrawVerification(useShop().shopId);

  if (shop.status === 'active')
    return (
      <Hero
        tone="success"
        icon={BadgeCheck}
        title="Your shop is verified"
        text={`Verified on ${formatDate(shop.verifiedAt)}${shop.verifiedByName ? ` by ${shop.verifiedByName}` : ''}. You can give baki and take payments.`}
      />
    );
  if (shop.status === 'suspended' || shop.status === 'closed')
    return (
      <Hero
        tone="destructive"
        icon={ShieldAlert}
        title={shop.status === 'closed' ? 'This shop is closed' : 'This shop is suspended'}
        text={
          <>
            {shop.statusNote && (
              <span className="block font-medium text-foreground">“{shop.statusNote}”</span>
            )}
            Call DokanKhata support on <span className="tabular">{rules.supportPhone}</span> or
            email {rules.supportEmail}.
          </>
        }
      />
    );
  if (latest?.status === 'submitted') {
    const waited = hoursSince(latest.submittedAt);
    const late = waited > rules.slaHours;
    return (
      <Hero
        tone="info"
        icon={Clock}
        title="Waiting for review"
        text={
          <>
            Sent {timeAgo(latest.submittedAt)} ({formatDateTime(latest.submittedAt)}). We review
            every request within {rules.slaHours} hours
            {late
              ? `, and yours has waited ${hoursLabel(waited)}, so it's next in line.`
              : '.'}{' '}
            This page updates by itself when there's an answer.
          </>
        }
        action={
          isOwner && (
            <ConfirmDialog
              title="Withdraw this request?"
              description="It leaves the review queue. You can fix your details and send it again straight away."
              confirmLabel="Withdraw"
              onConfirm={async () => {
                try {
                  await withdraw.mutateAsync();
                  toast.success('Request withdrawn. Make your changes and send it again.');
                } catch (e) {
                  toast.error('Could not withdraw', { description: errorMessage(e) });
                }
              }}
              trigger={
                <Button size="sm" variant="outline" disabled={withdraw.isPending}>
                  <Undo2 /> Withdraw to edit
                </Button>
              }
            />
          )
        }
      />
    );
  }
  if (latest?.status === 'rejected')
    return (
      <Hero
        tone="destructive"
        icon={XCircle}
        title="Your request was declined"
        text={
          <>
            <span className="block rounded-lg border border-destructive/20 bg-background/70 px-3 py-2 text-foreground">
              “{latest.reviewNote}”
              <span className="mt-1 block text-xs text-muted-foreground">
                {latest.reviewedByName}, {formatDateTime(latest.reviewedAt)}
              </span>
            </span>
            {flagsOf(latest).length > 0 && (
              <span className="mt-2 block">
                Fix these parts:{' '}
                {flagsOf(latest)
                  .map((f) => VERIFICATION_SECTION_LABEL[f])
                  .join(', ')}
                . They're marked in red below. Then send it again.
              </span>
            )}
          </>
        }
      />
    );
  return (
    <Hero
      tone="warning"
      icon={ShieldAlert}
      title="Get your shop verified"
      text={`Until an admin verifies your shop you can set things up, but you can't give baki or take payments. Fill in the form below; it takes about 5 minutes. We review within ${rules.slaHours} hours.`}
    />
  );
}

function Hero({
  tone,
  icon: Icon,
  title,
  text,
  action,
}: {
  tone: 'success' | 'warning' | 'destructive' | 'info';
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  text: React.ReactNode;
  action?: React.ReactNode;
}) {
  const cls = {
    success: 'border-success/30 bg-success/8 [&_svg.hero]:text-success',
    warning: 'border-warning/40 bg-warning/10 [&_svg.hero]:text-warning',
    destructive: 'border-destructive/30 bg-destructive/8 [&_svg.hero]:text-destructive',
    info: 'border-info/30 bg-info/8 [&_svg.hero]:text-info',
  }[tone];
  return (
    <div
      className={cn('flex flex-col gap-4 rounded-xl border p-5 sm:flex-row sm:items-start', cls)}
    >
      <Icon className="hero size-6 shrink-0" />
      <div className="min-w-0 flex-1 space-y-1">
        <p className="font-semibold">{title}</p>
        <div className="text-sm text-muted-foreground">{text}</div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

// ------------------------------------------------------------------ the form
type Form = {
  legalName: string;
  businessType: BusinessType;
  tradeLicenceNo: string;
  licenceAuthority: string;
  licenceExpiry: string;
  tinNo: string;
  establishedYear: string;
  ownerNameOnNid: string;
  ownerNid: string;
  ownerDob: string;
  ownerAddress: string;
  shopAddress: string;
  areaId: string;
  landmark: string;
  noteToAdmin: string;
  declaration: boolean;
};

// start from the last request if there is one, otherwise from the shop's profile
function startingForm(data: Data): Form {
  const r = data.latest;
  return {
    legalName: r?.legalName ?? data.shop.name,
    businessType: (r?.businessType as BusinessType) ?? 'sole_proprietorship',
    tradeLicenceNo: r?.tradeLicenceNo ?? data.shop.tradeLicenceNo ?? '',
    licenceAuthority: r?.licenceAuthority ?? '',
    licenceExpiry: r?.licenceExpiry ?? '',
    tinNo: r?.tinNo ?? '',
    establishedYear: r?.establishedYear ? String(r.establishedYear) : '',
    ownerNameOnNid: r?.ownerNameOnNid ?? data.shop.ownerName,
    ownerNid: r?.ownerNid ?? '',
    ownerDob: r?.ownerDob ?? '',
    ownerAddress: r?.ownerAddress ?? '',
    shopAddress: r?.shopAddress ?? data.shop.address,
    areaId: String(r?.areaId ?? data.shop.areaId),
    landmark: r?.landmark ?? '',
    noteToAdmin: '',
    declaration: false,
  };
}

const AUTHORITIES = [
  'Dhaka North City Corporation',
  'Dhaka South City Corporation',
  'Chattogram City Corporation',
  'Sylhet City Corporation',
  'Rajshahi City Corporation',
  'Khulna City Corporation',
  'Narayanganj City Corporation',
  'Gazipur City Corporation',
  'Pourashava (municipality)',
  'Union Parishad',
];

function Section({
  icon: Icon,
  title,
  description,
  flagged,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  flagged?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Card className={cn(flagged && 'border-destructive/50 ring-1 ring-destructive/30')}>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          <Icon className="size-4 text-muted-foreground" /> {title}
          {flagged && <Pill t="red">Admin asked you to fix this</Pill>}
        </CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">{children}</CardContent>
    </Card>
  );
}

function VerificationForm({ data }: { data: Data }) {
  const shop = useShop();
  const submit = useSubmitVerification(shop.shopId);
  const [form, setForm] = useState<Form>(() => startingForm(data));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const flags = data.latest?.status === 'rejected' ? flagsOf(data.latest) : [];
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));
  const needLicence = data.rules.requireTradeLicence;

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const input = { ...form, areaId: Number(form.areaId) };
    const parsed = verificationRequestSchema.safeParse(input);
    const errs = parsed.success ? {} : issuesToErrors(parsed.error.issues);
    if (needLicence && !form.tradeLicenceNo.trim())
      errs.tradeLicenceNo = 'A trade licence is required';
    if (!parsed.success || Object.keys(errs).length) {
      setErrors(errs);
      toast.error('Check the form', { description: Object.values(errs)[0] });
      return;
    }
    setErrors({});
    try {
      await submit.mutateAsync({ ...input, declaration: true });
      toast.success('Sent for review', {
        description: `We'll review it within ${data.rules.slaHours} hours.`,
      });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      toast.error('Could not send it', { description: errorMessage(err) });
    }
  };

  const text = (k: keyof Form, props: React.ComponentProps<typeof Input> = {}) => (
    <Input
      id={`v-${k}`}
      value={form[k] as string}
      onChange={(e) => set(k, e.target.value as never)}
      aria-invalid={!!errors[k]}
      {...props}
    />
  );

  return (
    <form onSubmit={send} className="space-y-6">
      <Section
        icon={Building2}
        title="Business & licence"
        description="As written on your trade licence from the city corporation, pourashava or union parishad."
        flagged={flags.includes('business')}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Business name on licence" htmlFor="v-legalName" error={errors.legalName}>
            {text('legalName')}
          </Field>
          <Field label="Type of business" error={errors.businessType}>
            <Select
              value={form.businessType}
              onValueChange={(v) => set('businessType', v as BusinessType)}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {BUSINESS_TYPES.map((t) => (
                  <SelectItem key={t} value={t}>
                    {BUSINESS_TYPE_LABEL[t]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Trade licence no."
            htmlFor="v-tradeLicenceNo"
            optional={!needLicence}
            error={errors.tradeLicenceNo}
            hint="e.g. DNCC/TL/2026/012345"
          >
            {text('tradeLicenceNo', { className: 'tabular', maxLength: 30 })}
          </Field>
          <Field label="Licence expires on" htmlFor="v-licenceExpiry" error={errors.licenceExpiry}>
            {text('licenceExpiry', { type: 'date', disabled: !form.tradeLicenceNo.trim() })}
          </Field>
        </div>
        <Field label="Issued by" error={errors.licenceAuthority}>
          <Select
            value={form.licenceAuthority}
            onValueChange={(v) => set('licenceAuthority', v)}
            disabled={!form.tradeLicenceNo.trim()}
          >
            <SelectTrigger className="w-full" aria-invalid={!!errors.licenceAuthority}>
              <SelectValue placeholder="Pick the office that issued it" />
            </SelectTrigger>
            <SelectContent>
              {AUTHORITIES.map((a) => (
                <SelectItem key={a} value={a}>
                  {a}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="e-TIN"
            htmlFor="v-tinNo"
            optional
            error={errors.tinNo}
            hint="12 digits, if you have one"
          >
            {text('tinNo', { inputMode: 'numeric', className: 'tabular', maxLength: 12 })}
          </Field>
          <Field
            label="Year the shop opened"
            htmlFor="v-establishedYear"
            optional
            error={errors.establishedYear}
          >
            {text('establishedYear', { inputMode: 'numeric', className: 'tabular', maxLength: 4 })}
          </Field>
        </div>
      </Section>

      <Section
        icon={IdCard}
        title="Owner identity"
        description="Exactly as on the owner's national ID card (NID). We only use it to confirm who runs the shop."
        flagged={flags.includes('owner')}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name on NID" htmlFor="v-ownerNameOnNid" error={errors.ownerNameOnNid}>
            {text('ownerNameOnNid')}
          </Field>
          <Field
            label="NID number"
            htmlFor="v-ownerNid"
            error={errors.ownerNid}
            hint="10, 13 or 17 digits"
          >
            {text('ownerNid', { inputMode: 'numeric', className: 'tabular', maxLength: 17 })}
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Date of birth" htmlFor="v-ownerDob" error={errors.ownerDob}>
            {text('ownerDob', { type: 'date' })}
          </Field>
          <Field label="Present address" htmlFor="v-ownerAddress" error={errors.ownerAddress}>
            {text('ownerAddress')}
          </Field>
        </div>
      </Section>

      <Section
        icon={MapPin}
        title="Shop location"
        description="Where customers find the shop. A landmark helps if we visit."
        flagged={flags.includes('location')}
      >
        <Field label="Shop address" htmlFor="v-shopAddress" error={errors.shopAddress}>
          {text('shopAddress')}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Area" error={errors.areaId}>
            <AreaSelect
              value={form.areaId}
              onChange={(v) => set('areaId', v)}
              invalid={!!errors.areaId}
            />
          </Field>
          <Field label="Nearby landmark" htmlFor="v-landmark" optional error={errors.landmark}>
            {text('landmark', { placeholder: 'e.g. opposite the bus stand' })}
          </Field>
        </div>
      </Section>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Send className="size-4 text-muted-foreground" /> Send for review
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <Field
            label="Anything the reviewer should know?"
            htmlFor="v-noteToAdmin"
            optional
            error={errors.noteToAdmin}
          >
            <Textarea
              id="v-noteToAdmin"
              value={form.noteToAdmin}
              onChange={(e) => set('noteToAdmin', e.target.value)}
              maxLength={500}
              rows={3}
              placeholder={
                data.latest?.status === 'rejected'
                  ? 'Say what you changed since last time'
                  : 'e.g. licence renewal is in progress'
              }
            />
          </Field>
          <div className="flex items-start gap-3">
            <Checkbox
              id="v-declaration"
              checked={form.declaration}
              onCheckedChange={(v) => set('declaration', v === true)}
              aria-invalid={!!errors.declaration}
              className="mt-0.5"
            />
            <div>
              <Label htmlFor="v-declaration" className="leading-snug font-normal">
                I am the owner of this shop and the details above are true. I understand DokanKhata
                can suspend the shop if they are not.
              </Label>
              {errors.declaration && (
                <p className="mt-1 text-xs text-destructive">{errors.declaration}</p>
              )}
            </div>
          </div>
          <Button type="submit" size="lg" disabled={submit.isPending}>
            {submit.isPending ? <Loader2 className="animate-spin" /> : <Send />}
            {data.latest?.status === 'rejected' ? 'Send it again' : 'Send for verification'}
          </Button>
        </CardContent>
      </Card>
    </form>
  );
}

// ------------------------------------------------------------------ what was sent + history
function Summary({ r }: { r: Request }) {
  const rows: [string, React.ReactNode][] = [
    ['Business', `${r.legalName} · ${BUSINESS_TYPE_LABEL[r.businessType as BusinessType]}`],
    [
      'Trade licence',
      r.tradeLicenceNo
        ? `${r.tradeLicenceNo} · ${r.licenceAuthority} · expires ${formatDate(r.licenceExpiry)}`
        : 'None given',
    ],
    ['Owner', `${r.ownerNameOnNid} · NID ${r.ownerNid} · born ${formatDate(r.ownerDob)}`],
    [
      'Shop location',
      `${r.shopAddress} (${r.areaName}, ${r.thana})${r.landmark ? ` · ${r.landmark}` : ''}`,
    ],
  ];
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <FileText className="size-4 text-muted-foreground" /> What you sent
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2.5 text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="grid gap-1 sm:grid-cols-[9rem_minmax(0,1fr)]">
            <span className="text-muted-foreground">{k}</span>
            <span className="break-words">{v}</span>
          </div>
        ))}
        {r.noteToAdmin && (
          <div className="grid gap-1 sm:grid-cols-[9rem_minmax(0,1fr)]">
            <span className="text-muted-foreground">Your note</span>
            <span className="italic">“{r.noteToAdmin}”</span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function HistoryList({ history }: { history: Request[] }) {
  if (!history.length) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <History className="size-4 text-muted-foreground" /> History
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ol className="relative space-y-5 border-l pl-5">
          {history.map((h) => (
            <li key={h.verificationId} className="relative">
              <span
                className={cn(
                  'absolute top-1 -left-[1.6rem] grid size-3 place-items-center rounded-full ring-4 ring-card',
                  {
                    submitted: 'bg-info',
                    approved: 'bg-success',
                    rejected: 'bg-destructive',
                    withdrawn: 'bg-muted-foreground',
                  }[h.status],
                )}
              />
              <div className="flex flex-wrap items-center gap-2">
                <Pill t={STATUS_TONE[h.status]}>{VERIFICATION_STATUS_LABEL[h.status]}</Pill>
                <span className="text-xs text-muted-foreground">
                  sent {formatDateTime(h.submittedAt)} by {h.submittedByName}
                </span>
              </div>
              {h.reviewedAt && (
                <p className="mt-1 text-sm">
                  {h.status === 'approved' ? (
                    <CheckCircle2 className="mr-1 inline size-3.5 text-success" />
                  ) : null}
                  {h.reviewedByName} {h.status === 'approved' ? 'approved it' : 'declined it'} on{' '}
                  {formatDateTime(h.reviewedAt)}
                  {h.reviewNote && (
                    <span className="block text-muted-foreground">“{h.reviewNote}”</span>
                  )}
                </p>
              )}
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}

// ------------------------------------------------------------------ tab
export function VerificationTab() {
  const shop = useShop();
  const v = useShopVerification(shop.shopId);
  const isOwner = shop.role === 'owner';

  if (v.isError) return <ErrorState error={v.error} onRetry={() => v.refetch()} />;
  if (v.isPending)
    return (
      <div className="space-y-4">
        <Skeleton className="h-24 w-full rounded-xl" />
        <Skeleton className="h-72 w-full rounded-xl" />
      </div>
    );

  const data = v.data;
  const canApply = data.shop.status === 'pending' && data.latest?.status !== 'submitted';

  return (
    <div className="space-y-6">
      <StatusHero data={data} isOwner={isOwner} />

      {canApply && isOwner && (
        // key: when a new request comes back (declined/withdrawn), start from its answers
        <VerificationForm key={data.latest?.verificationId ?? 'new'} data={data} />
      )}
      {canApply && !isOwner && (
        <p className="rounded-xl border bg-muted/40 px-5 py-4 text-sm text-muted-foreground">
          Only the shop owner ({data.shop.ownerName}) can send the verification request, because it
          needs their NID.
        </p>
      )}

      {data.latest && data.latest.status === 'submitted' && <Summary r={data.latest} />}

      <HistoryList history={data.history} />

      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Phone className="size-3.5" /> Questions? Call{' '}
        <span className="tabular">{data.rules.supportPhone}</span> or email{' '}
        {data.rules.supportEmail}.
      </p>
    </div>
  );
}
