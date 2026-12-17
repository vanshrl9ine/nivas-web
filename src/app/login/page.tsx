"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConsentLine, roleFromQuery } from "@/components/auth/consent-line";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ApiError } from "@/lib/api/client";
import { authApi } from "@/lib/api/endpoints";
import type { OtpChannel, OtpRequestedResponse, Role } from "@/lib/api/types";
import { useAuth } from "@/lib/auth-context";
import { MOBILE_PLACEHOLDER } from "@/lib/contact-reveal";
import { safeInternalHref } from "@/lib/links";
import { signInErrorMessage } from "@/lib/sign-in-errors";
import { track } from "@/lib/analytics";
import { whatsappEnabled, whatsappFallback } from "@/lib/whatsapp";

export default function LoginPage() {
  // No Suspense boundary: the layout renders this page per request, so the
  // query string is known on the server and the whole page is in the first
  // HTML, not streamed in after the footer (PM-ADMIN-SEO-01).
  return <LoginView />;
}

function LoginView() {
  const router = useRouter();
  const searchParams = useSearchParams();

  // Only same-site paths are honoured, so a crafted ?next=https://evil.example
  // cannot turn the login page into an open redirect.
  const next = safeInternalHref(searchParams.get("next")) ?? "/search";

  /** A phone code can create the account; "Welcome back" would be wrong then. */
  function signedIn(created = false) {
    toast.success(created ? "Account created. Welcome to Nivas" : "Welcome back");
    router.push(next);
  }

  return (
    <div className="mx-auto flex max-w-md flex-col justify-center px-4 py-16">
      <Card>
        <CardHeader>
          <h1 className="font-heading text-lg leading-snug font-medium">Sign in</h1>
          <CardDescription>Access your listings, enquiries and saved searches.</CardDescription>
        </CardHeader>
        <CardContent>
          <Tabs defaultValue="email">
            <TabsList className="mb-4 grid w-full grid-cols-2">
              <TabsTrigger value="email">Email</TabsTrigger>
              <TabsTrigger value="phone">Mobile number</TabsTrigger>
            </TabsList>
            <TabsContent value="email">
              <PasswordForm onSignedIn={signedIn} />
            </TabsContent>
            <TabsContent value="phone">
              <OtpForm
                onSignedIn={signedIn}
                initialRole={roleFromQuery(searchParams.get("role"))}
              />
            </TabsContent>
          </Tabs>

          <p className="mt-6 text-center text-sm text-muted-foreground">
            No account?{" "}
            <Link
              href={`/register${searchParams.toString() ? `?${searchParams.toString()}` : ""}`}
              className="font-medium text-foreground underline-offset-4 hover:underline"
            >
              Create one
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

function PasswordForm({ onSignedIn }: { onSignedIn: (created?: boolean) => void }) {
  const { login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await login(email.trim(), password);
      onSignedIn();
    } catch (caught) {
      setError(signInErrorMessage(caught, "password"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <div className="space-y-2">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label htmlFor="password">Password</Label>
          <Link
            href="/forgot-password"
            className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          >
            Forgot password?
          </Link>
        </div>
        <Input
          id="password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
      </div>

      <Button type="submit" className="w-full" disabled={busy}>
        {busy ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  );
}

/**
 * Phone sign-in: request a code, then send it back.
 *
 * The same form signs in and signs up — the backend creates the account on a
 * number's first correct code — so it asks for a name and role up front, and
 * says they are only used if the number is new. It cannot say whether the
 * number is new: the request step answers identically either way, on purpose.
 */
function OtpForm({
  onSignedIn,
  initialRole,
}: {
  onSignedIn: (created?: boolean) => void;
  initialRole: Role;
}) {
  const { loginWithOtp } = useAuth();
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [fullName, setFullName] = useState("");
  const [role, setRole] = useState<Role>(initialRole);
  const [sent, setSent] = useState<OtpRequestedResponse | null>(null);
  const [resendAt, setResendAt] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // WhatsApp is offered only when it is switched on, and only when picked (F-41).
  const [channel, setChannel] = useState<OtpChannel>("SMS");
  const [whatsappOffered, setWhatsappOffered] = useState(whatsappEnabled);

  async function requestCode(via: OtpChannel = channel) {
    setError(null);
    setBusy(true);
    try {
      const response = await authApi.requestOtp(phone.trim(), via === "WHATSAPP" ? via : undefined);
      setSent(response);
      setChannel(via);
      track("otp_requested", { purpose: "sign_in" });
      setResendAt(Date.now() + response.resendAfterSeconds * 1000);
      setCode("");
    } catch (caught) {
      const fallback = whatsappFallback(caught);
      if (fallback) {
        // The backend has WhatsApp off: stop offering it and go back to SMS.
        setWhatsappOffered(false);
        setChannel(fallback.channel);
        setSent(null);
        setError(fallback.message);
      } else {
        setError(caught instanceof ApiError ? caught.userMessage : "Could not send a code");
      }
    } finally {
      setBusy(false);
    }
  }

  async function verify(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const created = await loginWithOtp({
        phone: phone.trim(),
        code: code.trim(),
        fullName: fullName.trim() || undefined,
        role,
      });
      onSignedIn(created);
    } catch (caught) {
      setError(signInErrorMessage(caught, "otp"));
      track("otp_failed", {
        reason: caught instanceof ApiError ? caught.code : "network",
      });
    } finally {
      setBusy(false);
    }
  }

  if (!sent) {
    return (
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          void requestCode("SMS");
        }}
      >
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <div className="space-y-2">
          <Label htmlFor="otp-phone">Mobile number</Label>
          <Input
            id="otp-phone"
            type="tel"
            autoComplete="tel"
            required
            // Matches the backend: 10 to 18 digits and spaces, optional leading +.
            pattern="\+?[0-9 ]{10,18}"
            title="A 10-digit Indian number, or the full number with its country code"
            placeholder={MOBILE_PLACEHOLDER}
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
          />
        </div>
        <Button type="submit" className="w-full" disabled={busy}>
          {busy ? "Sending…" : whatsappOffered ? "Send code by SMS" : "Send code"}
        </Button>
        {whatsappOffered && (
          <Button
            type="button"
            variant="outline"
            className="w-full"
            disabled={busy}
            onClick={(event) => {
              if (event.currentTarget.form?.reportValidity()) void requestCode("WHATSAPP");
            }}
          >
            Send code on WhatsApp
          </Button>
        )}
        <ConsentLine action="continuing with your mobile number" />
      </form>
    );
  }

  return (
    <form onSubmit={verify} className="space-y-4">
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <p className="text-sm text-muted-foreground">
        {channel === "WHATSAPP"
          ? `If ${sent.phone} is on WhatsApp, a 6-digit code is on its way there.`
          : `If ${sent.phone} can receive texts, a 6-digit code is on its way.`}{" "}
        It expires in {Math.round(sent.expiresInSeconds / 60)} minutes.
      </p>

      <div className="space-y-2">
        <Label htmlFor="otp-code">Code</Label>
        <Input
          id="otp-code"
          inputMode="numeric"
          autoComplete="one-time-code"
          required
          pattern="[0-9]{6}"
          maxLength={6}
          title="The 6-digit code"
          value={code}
          onChange={(event) => setCode(event.target.value)}
          autoFocus
        />
      </div>

      <fieldset className="space-y-3 rounded-md border p-3">
        <legend className="px-1 text-xs text-muted-foreground">
          Only used if this number is new to Nivas
        </legend>
        <div className="space-y-2">
          <Label htmlFor="otp-name">Your name</Label>
          <Input
            id="otp-name"
            maxLength={120}
            value={fullName}
            onChange={(event) => setFullName(event.target.value)}
          />
        </div>
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              { value: "SEEKER", label: "Find a home" },
              { value: "OWNER", label: "List my home" },
              { value: "AGENT", label: "I'm an agent / broker" },
            ] as const
          ).map((option) => (
            <Button
              key={option.value}
              type="button"
              size="sm"
              className="h-auto min-h-8 py-1.5 whitespace-normal"
              variant={role === option.value ? "default" : "outline"}
              aria-pressed={role === option.value}
              onClick={() => setRole(option.value)}
            >
              {option.label}
            </Button>
          ))}
        </div>
      </fieldset>

      <Button type="submit" className="w-full" disabled={busy}>
        {busy ? "Checking…" : "Sign in"}
      </Button>
      <ConsentLine action="signing in with this code" />

      <div className="flex items-center justify-between text-sm">
        <Button
          type="button"
          variant="link"
          size="sm"
          className="h-auto p-0"
          onClick={() => {
            setSent(null);
            setError(null);
          }}
        >
          Use a different number
        </Button>
        <ResendButton resendAt={resendAt} disabled={busy} onResend={() => void requestCode()} />
      </div>
    </form>
  );
}

/** Counts down to when the backend will accept another code request. */
function ResendButton({
  resendAt,
  disabled,
  onResend,
}: {
  resendAt: number | null;
  disabled: boolean;
  onResend: () => void;
}) {
  const [secondsLeft, setSecondsLeft] = useState(0);

  useEffect(() => {
    if (resendAt === null) return;
    const update = () => setSecondsLeft(Math.max(0, Math.ceil((resendAt - Date.now()) / 1000)));
    const interval = window.setInterval(update, 1000);
    // First tick scheduled immediately rather than run here, so the effect
    // body itself never sets state.
    const first = window.setTimeout(update, 0);
    return () => {
      window.clearInterval(interval);
      window.clearTimeout(first);
    };
  }, [resendAt]);

  return (
    <Button
      type="button"
      variant="link"
      size="sm"
      className="h-auto p-0"
      disabled={disabled || secondsLeft > 0}
      onClick={onResend}
    >
      {secondsLeft > 0 ? `Resend in ${secondsLeft}s` : "Resend code"}
    </Button>
  );
}
