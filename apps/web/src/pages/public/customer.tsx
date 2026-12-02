// customer portal door: log in, sign up, or reset a forgotten password.
// sign up works for someone a shop already added (we link their khata) and for someone new
// (we make their customer record, and any shop that adds the number later gets the same person).
// there's no SMS gateway yet, so the code is a fixed demo one and in dev we show it on the page
import { useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LogIn,
  MessageSquareText,
  Phone,
  Store,
  UserPlus,
} from 'lucide-react';
import { toast } from 'sonner';
import { normalizePhone, PHONE_REGEX } from '@dokankhata/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { errorMessage } from '@/api/client';
import { DEMO_MODE } from '@/api/demo';
import { useClaim, useClaimStart, useResetPassword, useResetStart } from '@/api/queries/auth';
import { homePathFor, useAuth } from '@/auth/auth';

type Mode = 'login' | 'signup' | 'reset';

function ErrorLine({ msg }: { msg: string | null }) {
  if (!msg) return null;
  return (
    <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
      {msg}
    </p>
  );
}

function PhoneField({
  value,
  onChange,
  hint,
}: {
  value: string;
  onChange: (v: string) => void;
  hint?: string;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor="c-phone">Mobile number</Label>
      <div className="relative">
        <Phone className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          id="c-phone"
          autoFocus
          inputMode="tel"
          autoComplete="tel"
          placeholder="01XXXXXXXXX"
          className="tabular pl-9"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      </div>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function PasswordField({
  id,
  label,
  value,
  onChange,
  autoComplete,
  hint,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete: string;
  hint?: string;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <Input
          id={id}
          type={show ? 'text' : 'password'}
          autoComplete={autoComplete}
          className="pr-10"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <button
          type="button"
          onClick={() => setShow((v) => !v)}
          className="absolute inset-y-0 right-0 grid w-10 place-items-center text-muted-foreground hover:text-foreground"
          aria-label={show ? 'Hide password' : 'Show password'}
        >
          {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      </div>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function CodeField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="space-y-2">
      <Label htmlFor="c-otp">6-digit code</Label>
      <Input
        id="c-otp"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        className="tabular text-lg tracking-[0.4em]"
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, ''))}
      />
    </div>
  );
}

function DemoCode({ code }: { code?: string }) {
  if (!code) return null;
  return (
    <p className="rounded-lg border border-dashed px-3 py-2 text-xs text-muted-foreground">
      Demo: no SMS is sent yet. The code is{' '}
      <span className="tabular font-semibold text-foreground">{code}</span>.
    </p>
  );
}

// ------------------------------------------------------------------ log in
function LoginForm({ onForgot }: { onForgot: () => void }) {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [phoneInput, setPhoneInput] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const phone = normalizePhone(phoneInput);
    if (!PHONE_REGEX.test(phone)) return setError('Enter your mobile number (01XXXXXXXXX)');
    if (!password) return setError('Enter your password');
    setBusy(true);
    try {
      const user = await login({ identifier: phone, password });
      navigate(homePathFor(user), { replace: true });
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <PhoneField value={phoneInput} onChange={setPhoneInput} />
      <PasswordField
        id="c-password"
        label="Password"
        value={password}
        onChange={setPassword}
        autoComplete="current-password"
      />
      <div className="-mt-2 text-right">
        <button
          type="button"
          onClick={onForgot}
          className="text-xs font-medium text-primary hover:underline"
        >
          Forgot password?
        </button>
      </div>
      <ErrorLine msg={error} />
      <Button type="submit" className="w-full" size="lg" disabled={busy}>
        {busy ? <Loader2 className="animate-spin" /> : <LogIn />} Log in
      </Button>
    </form>
  );
}

// ------------------------------------------------------------------ sign up
function SignupForm() {
  const navigate = useNavigate();
  const start = useClaimStart();
  const claim = useClaim();
  const [phoneInput, setPhoneInput] = useState('');
  const [fullName, setFullName] = useState('');
  const [otp, setOtp] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const phone = normalizePhone(phoneInput);
  const found = start.data;

  const sendCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!PHONE_REGEX.test(phone))
      return setError('Enter a valid Bangladeshi mobile number (01XXXXXXXXX)');
    try {
      await start.mutateAsync(phone);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const finish = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (found?.isNew && fullName.trim().length < 3) return setError('Enter your full name');
    if (!/^\d{6}$/.test(otp)) return setError('The code is 6 digits');
    if (password.length < 8) return setError('Use at least 8 characters for the password');
    try {
      await claim.mutateAsync({
        phone,
        otp,
        password,
        fullName: found?.isNew ? fullName.trim() : undefined,
      });
      toast.success('You’re all set', {
        description: found?.isNew
          ? 'Give this number to your shop and your baki will show up here.'
          : 'You can now see your balance at every shop.',
      });
      navigate('/me', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  if (!found)
    return (
      <form onSubmit={sendCode} className="space-y-4" noValidate>
        <PhoneField
          value={phoneInput}
          onChange={setPhoneInput}
          hint="Use the number your shop has for you. New to baki? Any number works."
        />
        <ErrorLine msg={error} />
        <Button type="submit" className="w-full" size="lg" disabled={start.isPending}>
          {start.isPending ? <Loader2 className="animate-spin" /> : <MessageSquareText />}
          Send me a code
        </Button>
      </form>
    );

  return (
    <form onSubmit={finish} className="space-y-4" noValidate>
      {found.isNew ? (
        <div className="rounded-lg border bg-muted/40 px-3 py-2.5 text-sm">
          <p className="font-medium">Welcome to DokanKhata</p>
          <p className="text-xs text-muted-foreground">
            No shop has added {phone} yet. Sign up now, then give this number to your shop and your
            baki shows up here.
          </p>
        </div>
      ) : (
        <div className="rounded-lg border bg-muted/40 px-3 py-2.5 text-sm">
          <p className="font-medium">Hi {found.firstName}, we found your khata</p>
          <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
            {found.shops.map((s) => (
              <span key={s} className="inline-flex items-center gap-1">
                <Store className="size-3" /> {s}
              </span>
            ))}
          </p>
        </div>
      )}
      <DemoCode code={found.demoCode} />
      {found.isNew && (
        <div className="space-y-2">
          <Label htmlFor="c-name">Your full name</Label>
          <Input
            id="c-name"
            autoComplete="name"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
          />
        </div>
      )}
      <CodeField value={otp} onChange={setOtp} />
      <PasswordField
        id="c-new-password"
        label="Choose a password"
        value={password}
        onChange={setPassword}
        autoComplete="new-password"
        hint="At least 8 characters."
      />
      <ErrorLine msg={error} />
      <div className="flex gap-2">
        <Button
          type="button"
          variant="outline"
          size="lg"
          onClick={() => {
            start.reset();
            setOtp('');
            setError(null);
          }}
        >
          <ArrowLeft /> Back
        </Button>
        <Button type="submit" className="flex-1" size="lg" disabled={claim.isPending}>
          {claim.isPending ? <Loader2 className="animate-spin" /> : <UserPlus />}
          Create my account
        </Button>
      </div>
    </form>
  );
}

// ------------------------------------------------------------------ forgot password
function ResetForm({ onBack }: { onBack: () => void }) {
  const navigate = useNavigate();
  const start = useResetStart();
  const reset = useResetPassword();
  const [phoneInput, setPhoneInput] = useState('');
  const [otp, setOtp] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const phone = normalizePhone(phoneInput);

  const sendCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!PHONE_REGEX.test(phone)) return setError('Enter your mobile number (01XXXXXXXXX)');
    try {
      await start.mutateAsync(phone);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const finish = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!/^\d{6}$/.test(otp)) return setError('The code is 6 digits');
    if (password.length < 8) return setError('Use at least 8 characters for the password');
    try {
      await reset.mutateAsync({ phone, otp, password });
      toast.success('Password changed', { description: 'Other devices were logged out.' });
      navigate('/me', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> Back to log in
      </button>
      {!start.data ? (
        <form onSubmit={sendCode} className="space-y-4" noValidate>
          <PhoneField value={phoneInput} onChange={setPhoneInput} hint="We’ll send a code to it." />
          <ErrorLine msg={error} />
          <Button type="submit" className="w-full" size="lg" disabled={start.isPending}>
            {start.isPending ? <Loader2 className="animate-spin" /> : <MessageSquareText />}
            Send me a code
          </Button>
        </form>
      ) : (
        <form onSubmit={finish} className="space-y-4" noValidate>
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <CheckCircle2 className="size-4 text-success" /> Code sent to {phone}
          </p>
          <DemoCode code={start.data.demoCode} />
          <CodeField value={otp} onChange={setOtp} />
          <PasswordField
            id="c-reset-password"
            label="New password"
            value={password}
            onChange={setPassword}
            autoComplete="new-password"
            hint="At least 8 characters."
          />
          <ErrorLine msg={error} />
          <Button type="submit" className="w-full" size="lg" disabled={reset.isPending}>
            {reset.isPending ? <Loader2 className="animate-spin" /> : <KeyRound />}
            Set new password
          </Button>
        </form>
      )}
    </div>
  );
}

export default function CustomerAuthPage() {
  // the github pages demo has no server: logging in there is the role picker on /login
  if (DEMO_MODE) return <Navigate to="/login" replace />;
  return <CustomerAuth />;
}

function CustomerAuth() {
  const [params, setParams] = useSearchParams();
  const asked = params.get('mode');
  const mode: Mode = asked === 'signup' || asked === 'reset' ? asked : 'login';
  const setMode = (m: Mode) => setParams(m === 'login' ? {} : { mode: m }, { replace: true });

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <p className="text-xs font-medium tracking-wide text-primary uppercase">Customer portal</p>
        <h1 className="text-2xl font-semibold tracking-tight">
          {mode === 'signup'
            ? 'See your baki everywhere'
            : mode === 'reset'
              ? 'Reset your password'
              : 'Welcome back'}
        </h1>
        <p className="text-sm text-muted-foreground">
          {mode === 'reset'
            ? 'For customer logins. Shop owners and staff, ask your owner or DokanKhata support.'
            : 'Every shop you buy from on baki, your bills, payments and trust score, in one place.'}
        </p>
        <p className="font-bangla text-sm text-muted-foreground">
          আপনার সব দোকানের বাকির হিসাব এক জায়গায়
        </p>
      </div>

      {mode !== 'reset' && (
        <Tabs value={mode} onValueChange={(v) => setMode(v as Mode)}>
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="login">Log in</TabsTrigger>
            <TabsTrigger value="signup">Sign up</TabsTrigger>
          </TabsList>
        </Tabs>
      )}

      {mode === 'login' && <LoginForm onForgot={() => setMode('reset')} />}
      {/* key: going back to the tab starts the steps over */}
      {mode === 'signup' && <SignupForm key="signup" />}
      {mode === 'reset' && <ResetForm onBack={() => setMode('login')} />}

      <p className="text-center text-sm text-muted-foreground">
        Run a shop?{' '}
        <Link to="/login" className="font-medium text-primary hover:underline">
          Shop login
        </Link>{' '}
        ·{' '}
        <Link to="/register" className="font-medium text-primary hover:underline">
          Register a shop
        </Link>
      </p>
    </div>
  );
}
