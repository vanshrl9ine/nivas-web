"use client";

import Link from "next/link";
import { useState } from "react";

import { NewPasswordField } from "@/components/auth/new-password-field";
import { useFinishReset } from "@/components/auth/use-finish-reset";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { authApi } from "@/lib/api/endpoints";
import { indianMobileE164, MOBILE_PLACEHOLDER } from "@/lib/contact-reveal";
import { resetErrorMessage, sentMessage } from "@/lib/password-reset";
import { passwordProblem } from "@/lib/validation";

/**
 * "Forgot password?" (FE2-09, BE3-02): by email, a link to `/reset-password`;
 * by mobile, a code entered right here with the new password. The answer is
 * the same whether or not an account matched, and the number never goes in a
 * URL.
 */
export default function ForgotPasswordPage() {
  return (
    <div className="mx-auto flex max-w-md flex-col justify-center px-4 py-16">
      <Card>
        <CardHeader>
          <h1 className="font-heading text-lg leading-snug font-medium">Forgot your password?</h1>
          <CardDescription>We&apos;ll help you set a new one.</CardDescription>
        </CardHeader>
        <CardContent>
          <Tabs defaultValue="email">
            <TabsList className="mb-4 grid w-full grid-cols-2">
              <TabsTrigger value="email">Email</TabsTrigger>
              <TabsTrigger value="phone">Mobile number</TabsTrigger>
            </TabsList>
            <TabsContent value="email">
              <EmailReset />
            </TabsContent>
            <TabsContent value="phone">
              <PhoneReset />
            </TabsContent>
          </Tabs>
          <p className="mt-6 text-center text-sm text-muted-foreground">
            Remembered it?{" "}
            <Link
              href="/login"
              className="font-medium text-foreground underline-offset-4 hover:underline"
            >
              Sign in
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

function EmailReset() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await authApi.forgotPassword({ email: email.trim() });
      setSent(true);
    } catch (caught) {
      setError(resetErrorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <p role="status" className="text-sm">
        {sentMessage("email")}
      </p>
    );
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <div className="space-y-2">
        <Label htmlFor="forgot-email">Email</Label>
        <Input
          id="forgot-email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </div>
      <Button type="submit" className="w-full" disabled={busy}>
        {busy ? "Sending…" : "Email me a reset link"}
      </Button>
    </form>
  );
}

function PhoneReset() {
  const finish = useFinishReset();
  const [phone, setPhone] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function request(event: React.FormEvent) {
    event.preventDefault();
    const e164 = indianMobileE164(phone);
    if (!e164) {
      setError("Enter a 10-digit mobile number.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await authApi.forgotPassword({ phone: e164 });
      setSentTo(e164);
    } catch (caught) {
      setError(resetErrorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  async function reset(event: React.FormEvent) {
    event.preventDefault();
    if (!sentTo) return;
    const problem = passwordProblem(password);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await authApi.resetPassword({ phone: sentTo, code: code.trim(), newPassword: password });
      await finish();
    } catch (caught) {
      setError(resetErrorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  const alert = error && (
    <Alert variant="destructive">
      <AlertDescription>{error}</AlertDescription>
    </Alert>
  );

  if (!sentTo) {
    return (
      <form onSubmit={request} className="space-y-4">
        {alert}
        <div className="space-y-2">
          <Label htmlFor="forgot-phone">Mobile number</Label>
          <div className="flex items-stretch">
            <span className="inline-flex items-center rounded-l-md border border-r-0 bg-muted px-3 text-sm">
              +91
            </span>
            <Input
              id="forgot-phone"
              inputMode="numeric"
              autoComplete="tel-national"
              required
              placeholder={MOBILE_PLACEHOLDER}
              className="rounded-l-none"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
            />
          </div>
        </div>
        <Button type="submit" className="w-full" disabled={busy}>
          {busy ? "Sending…" : "Text me a code"}
        </Button>
      </form>
    );
  }

  return (
    <form onSubmit={reset} className="space-y-4">
      <p role="status" className="text-sm text-muted-foreground">
        {sentMessage("phone")}
      </p>
      {alert}
      <div className="space-y-2">
        <Label htmlFor="forgot-code">Code</Label>
        <Input
          id="forgot-code"
          inputMode="numeric"
          autoComplete="one-time-code"
          required
          maxLength={6}
          value={code}
          onChange={(event) => setCode(event.target.value)}
        />
      </div>
      <NewPasswordField id="forgot-new-password" value={password} onChange={setPassword} />
      <Button type="submit" className="w-full" disabled={busy}>
        {busy ? "Saving…" : "Set new password"}
      </Button>
      <Button
        type="button"
        variant="link"
        size="sm"
        className="h-auto p-0"
        onClick={() => {
          setSentTo(null);
          setError(null);
        }}
      >
        Use a different number
      </Button>
    </form>
  );
}
