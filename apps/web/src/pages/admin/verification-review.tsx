// one verification request: what the owner sent, automatic checks, the owner's account,
// earlier requests, and the decision (approve, or decline with a comment + flagged parts)
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  Clock,
  IdCard,
  Loader2,
  MapPin,
  MessageSquareText,
  ShieldCheck,
  UserRound,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  BUSINESS_TYPE_LABEL,
  can,
  formatDate,
  formatDateTime,
  VERIFICATION_SECTION_LABEL,
  VERIFICATION_SECTIONS,
  VERIFICATION_STATUS_LABEL,
  type BusinessType,
  type VerificationSection,
} from '@dokankhata/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { errorMessage } from '@/api/client';
import { useReviewVerification, useVerification, useVerifications } from '@/api/queries/admin';
import { useAuth } from '@/auth/auth';
import { ConfirmDialog } from '@/components/app/confirm-dialog';
import { PageHeader } from '@/components/app/page-header';
import { ErrorState } from '@/components/app/states';
import { Pill } from '@/components/app/status-badge';
import { hoursLabel, timeAgo } from '@/lib/device';
import { cn } from '@/lib/utils';
import { VERIFICATION_TONE } from './verifications';

type Data = NonNullable<ReturnType<typeof useVerification>['data']>;

// reasons reviewers give most, to save typing
const QUICK_REASONS: { text: string; section: VerificationSection }[] = [
  {
    text: 'The trade licence has expired. Renew it and send the new expiry date.',
    section: 'business',
  },
  {
    text: 'The licence number does not match our records for this authority. Check it and send again.',
    section: 'business',
  },
  {
    text: 'The name on the NID does not match the licence holder. Use the licence holder’s NID or add them as owner.',
    section: 'owner',
  },
  {
    text: 'The NID number looks wrong (it must be 10, 13 or 17 digits from the card).',
    section: 'owner',
  },
  {
    text: 'We could not find the shop at this address. Add a clearer address and a landmark.',
    section: 'location',
  },
];

function Row({ k, v, warn }: { k: string; v: React.ReactNode; warn?: string }) {
  return (
    <div className="grid gap-1 py-2 sm:grid-cols-[11rem_minmax(0,1fr)]">
      <span className="text-sm text-muted-foreground">{k}</span>
      <span className="text-sm break-words">
        {v ?? <span className="text-muted-foreground">—</span>}
        {warn && <span className="mt-0.5 block text-xs text-warning">{warn}</span>}
      </span>
    </div>
  );
}

function Block({
  icon: Icon,
  title,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <Card className="gap-2">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Icon className="size-4 text-muted-foreground" /> {title}
        </CardTitle>
      </CardHeader>
      <CardContent className="divide-y">{children}</CardContent>
    </Card>
  );
}

function Decision({ data }: { data: Data }) {
  const review = useReviewVerification();
  const navigate = useNavigate();
  const waiting = useVerifications('submitted');
  const [note, setNote] = useState('');
  const [flags, setFlags] = useState<VerificationSection[]>([]);
  const id = data.request.verificationId;

  // after a decision go straight to the next one waiting, or back to the queue
  const next = () => {
    const other = waiting.data?.rows.find((r) => r.verificationId !== id);
    navigate(other ? `/admin/verifications/${other.verificationId}` : '/admin/verifications');
  };

  const decide = async (decision: 'approve' | 'reject') => {
    try {
      await review.mutateAsync({
        verificationId: id,
        decision,
        note: note.trim() || undefined,
        flaggedSections: decision === 'reject' ? flags : [],
      });
      toast.success(
        decision === 'approve'
          ? `${data.shop.name} is verified and live`
          : `Declined. ${data.owner.fullName} will see your comment.`,
      );
      setNote('');
      setFlags([]);
      next();
    } catch (e) {
      toast.error('Could not save the decision', { description: errorMessage(e) });
    }
  };

  const failed = data.checks.filter((c) => !c.ok).length;

  return (
    <Card className="border-primary/30">
      <CardHeader>
        <CardTitle className="text-base">Your decision</CardTitle>
        <CardDescription>
          {failed
            ? `${failed} check${failed > 1 ? 's' : ''} need a look before you approve.`
            : 'Every automatic check passed.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="review-note">Comment for the shop owner</Label>
          <Textarea
            id="review-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={4}
            maxLength={1000}
            placeholder="Needed when declining: say exactly what to fix. Optional when approving."
          />
          <div className="flex flex-wrap gap-1.5">
            {QUICK_REASONS.map((r) => (
              <button
                key={r.text}
                type="button"
                onClick={() => {
                  setNote(r.text);
                  setFlags((f) => (f.includes(r.section) ? f : [...f, r.section]));
                }}
                className="rounded-full border px-2.5 py-1 text-left text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                {r.text.split('.')[0]}
              </button>
            ))}
          </div>
        </div>
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Parts to fix (if declining)</legend>
          {VERIFICATION_SECTIONS.map((s) => (
            <label key={s} className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={flags.includes(s)}
                onCheckedChange={(v) => setFlags((f) => (v ? [...f, s] : f.filter((x) => x !== s)))}
              />
              {VERIFICATION_SECTION_LABEL[s]}
            </label>
          ))}
        </fieldset>
        <div className="flex flex-col gap-2 sm:flex-row">
          <ConfirmDialog
            title={`Approve ${data.shop.name}?`}
            description="The shop goes live straight away and can start recording baki and payments. Its trade licence number is saved on the shop."
            confirmLabel="Approve"
            onConfirm={() => decide('approve')}
            trigger={
              <Button className="flex-1" disabled={review.isPending}>
                {review.isPending ? <Loader2 className="animate-spin" /> : <CheckCircle2 />} Approve
              </Button>
            }
          />
          <Button
            variant="outline"
            className="flex-1 border-destructive/40 text-destructive hover:bg-destructive/10"
            disabled={review.isPending || note.trim().length < 10}
            title={
              note.trim().length < 10 ? 'Write a comment first (at least 10 characters)' : undefined
            }
            onClick={() => decide('reject')}
          >
            <XCircle /> Decline
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

export default function VerificationReviewPage() {
  const { verificationId } = useParams();
  const v = useVerification(Number(verificationId));
  const { user } = useAuth();

  if (v.isError) return <ErrorState error={v.error} onRetry={() => v.refetch()} />;
  if (v.isPending)
    return (
      <div className="space-y-4">
        <Skeleton className="h-12 w-72" />
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <Skeleton className="h-96 rounded-xl" />
          <Skeleton className="h-96 rounded-xl" />
        </div>
      </div>
    );

  const { request: r, queue, shop, owner, history, checks, slaHours } = v.data;
  const waiting = r.status === 'submitted';
  const late = waiting && queue.hoursWaiting > slaHours;
  const flagged = (r.flaggedSections?.split(',') ?? []) as VerificationSection[];
  const canReview = can(user?.adminRole, 'review_verifications');

  return (
    <div>
      <Link
        to="/admin/verifications"
        className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> Verifications
      </Link>
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-2">
            {shop.name}
            <Pill t={VERIFICATION_TONE[r.status]}>{VERIFICATION_STATUS_LABEL[r.status]}</Pill>
          </span>
        }
        description={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>
              Request #{r.verificationId} · sent {formatDateTime(r.submittedAt)} by{' '}
              {r.submittedByName}
            </span>
            {waiting && (
              <span
                className={cn('flex items-center gap-1', late && 'font-medium text-destructive')}
              >
                <Clock className="size-3.5" /> waiting {hoursLabel(queue.hoursWaiting)}
                {late && ` (target ${slaHours} h)`}
              </span>
            )}
          </span>
        }
        actions={
          <Button asChild variant="outline" size="sm">
            <Link to={`/admin/shops/${shop.shopId}`}>Shop page</Link>
          </Button>
        }
      />

      {!waiting && r.reviewedAt && (
        <div
          className={cn(
            'mb-6 rounded-xl border px-5 py-4 text-sm',
            r.status === 'approved'
              ? 'border-success/30 bg-success/8'
              : 'border-destructive/30 bg-destructive/8',
          )}
        >
          <p className="font-medium">
            {r.status === 'approved' ? 'Approved' : 'Declined'} by {r.reviewedByName} on{' '}
            {formatDateTime(r.reviewedAt)}
          </p>
          {r.reviewNote && <p className="mt-1 text-muted-foreground">“{r.reviewNote}”</p>}
          {flagged.length > 0 && (
            <p className="mt-1 text-muted-foreground">
              Flagged: {flagged.map((f) => VERIFICATION_SECTION_LABEL[f]).join(', ')}
            </p>
          )}
        </div>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-6">
          <Block icon={Building2} title="Business & licence">
            <Row
              k="Name on licence"
              v={r.legalName}
              warn={
                r.legalName.toLowerCase() !== shop.name.toLowerCase()
                  ? `Shop is registered as “${shop.name}”`
                  : undefined
              }
            />
            <Row k="Business type" v={BUSINESS_TYPE_LABEL[r.businessType as BusinessType]} />
            <Row
              k="Trade licence"
              v={r.tradeLicenceNo && <span className="tabular">{r.tradeLicenceNo}</span>}
            />
            <Row k="Issued by" v={r.licenceAuthority} />
            <Row k="Expires" v={r.licenceExpiry && formatDate(r.licenceExpiry)} />
            <Row k="e-TIN" v={r.tinNo && <span className="tabular">{r.tinNo}</span>} />
            <Row k="Opened in" v={r.establishedYear} />
          </Block>
          <Block icon={IdCard} title="Owner identity">
            <Row k="Name on NID" v={r.ownerNameOnNid} />
            <Row k="NID" v={<span className="tabular">{r.ownerNid}</span>} />
            <Row k="Date of birth" v={formatDate(r.ownerDob)} />
            <Row k="Present address" v={r.ownerAddress} />
          </Block>
          <Block icon={MapPin} title="Shop location">
            <Row
              k="Address"
              v={r.shopAddress}
              warn={r.shopAddress !== shop.address ? `Profile says “${shop.address}”` : undefined}
            />
            <Row k="Area" v={`${r.areaName}, ${r.thana}, ${r.district}`} />
            <Row k="Landmark" v={r.landmark} />
          </Block>
          {r.noteToAdmin && (
            <Block icon={MessageSquareText} title="Note from the owner">
              <p className="py-2 text-sm italic">“{r.noteToAdmin}”</p>
            </Block>
          )}
          {history.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Earlier requests from this shop</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {history.map((h) => (
                  <Link
                    key={h.verificationId}
                    to={`/admin/verifications/${h.verificationId}`}
                    className="block rounded-lg border px-4 py-3 text-sm hover:bg-muted/50"
                  >
                    <span className="flex flex-wrap items-center gap-2">
                      <Pill t={VERIFICATION_TONE[h.status]}>
                        {VERIFICATION_STATUS_LABEL[h.status]}
                      </Pill>
                      <span className="text-muted-foreground">
                        #{h.verificationId} · {formatDateTime(h.submittedAt)}
                      </span>
                    </span>
                    {h.reviewNote && (
                      <span className="mt-1 block text-muted-foreground">
                        {h.reviewedByName}: “{h.reviewNote}”
                      </span>
                    )}
                  </Link>
                ))}
              </CardContent>
            </Card>
          )}
        </div>

        <div className="min-w-0 space-y-6">
          {waiting && canReview && <Decision data={v.data} />}
          {waiting && !canReview && (
            <p className="rounded-xl border bg-muted/40 px-5 py-4 text-sm text-muted-foreground">
              Your admin role can look at requests but not decide them. A super admin or reviewer
              will handle this one.
            </p>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <ShieldCheck className="size-4 text-muted-foreground" /> Automatic checks
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {checks.map((c) => (
                <p key={c.key} className="flex items-start gap-2 text-sm">
                  {c.ok ? (
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" />
                  ) : (
                    <XCircle className="mt-0.5 size-4 shrink-0 text-warning" />
                  )}
                  <span className={cn(!c.ok && 'font-medium')}>{c.label}</span>
                </p>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <UserRound className="size-4 text-muted-foreground" /> Owner account
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-1 text-sm">
              <p className="font-medium">{owner.fullName}</p>
              <p className="tabular text-muted-foreground">{owner.phone}</p>
              {owner.email && <p className="text-muted-foreground">{owner.email}</p>}
              <p className="pt-2 text-xs text-muted-foreground">
                Joined {formatDate(owner.createdAt)} · last login {timeAgo(owner.lastLoginAt)} ·{' '}
                {owner.shopsOwned} shop{owner.shopsOwned === 1 ? '' : 's'}
              </p>
              {owner.status !== 'active' && <Pill t="red">Account suspended</Pill>}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
