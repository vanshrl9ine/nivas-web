"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConsentLine, roleFromQuery } from "@/components/auth/consent-line";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError } from "@/lib/api/client";
import type { Role } from "@/lib/api/types";
import { useAuth } from "@/lib/auth-context";
import { indianMobileE164, MOBILE_PLACEHOLDER } from "@/lib/contact-reveal";
import { safeInternalHref } from "@/lib/links";
import { PASSWORD_MAX_BYTES, PASSWORD_MIN_LENGTH, passwordProblem } from "@/lib/validation";

export default function RegisterPage() {
  // No Suspense boundary: the layout renders this page per request, so the
  // query string is known on the server and the whole page is in the first
  // HTML, not streamed in after the footer (PM-ADMIN-SEO-01).
  return <RegisterView />;
}

function RegisterView() {
  const { register } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  // "Post property free" links here with ?role=OWNER or ?role=AGENT, so a
  // seller does not sign up as a seeker by mistake (PM-17, FE1-19).
  const initialRole: Role = roleFromQuery(searchParams.get("role"));
  // Same-site paths only, as on the login page.
  const next = safeInternalHref(searchParams.get("next"));
  const [form, setForm] = useState({
    fullName: "",
    email: "",
    phone: "",
    password: "",
    role: initialRole,
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    // minLength/maxLength on the input count characters; the backend's upper
    // limit is in bytes, so the real check happens here.
    const problem = passwordProblem(form.password);
    if (problem) {
      setError(problem);
      return;
    }
    const phone = form.phone.trim() ? indianMobileE164(form.phone) : undefined;
    if (phone === null) {
      setError("Enter a 10-digit mobile number, or leave it empty.");
      return;
    }
    setBusy(true);
    try {
      await register({
        email: form.email.trim(),
        password: form.password,
        fullName: form.fullName.trim(),
        phone,
        role: form.role,
      });
      toast.success("Account created");
      router.push(next ?? (form.role === "SEEKER" ? "/search" : "/dashboard"));
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.userMessage : "Could not create that account");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex max-w-md flex-col justify-center px-4 py-16">
      <Card>
        <CardHeader>
          <h1 className="font-heading text-lg leading-snug font-medium">Create an account</h1>
          <CardDescription>Save searches, get alerts, and list a home for free.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="space-y-4">
            {error && (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            {/* ADMIN is not offered: the backend downgrades any such request to
                SEEKER, so showing it would be a lie. */}
            <fieldset className="space-y-2">
              <legend className="text-sm leading-none font-medium">I am</legend>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { value: "SEEKER", label: "Looking for a home" },
                    { value: "OWNER", label: "An owner" },
                    { value: "AGENT", label: "An agent / broker" },
                  ] as const
                ).map((option) => (
                  <Button
                    key={option.value}
                    type="button"
                    className="h-auto min-h-9 py-2 whitespace-normal"
                    variant={form.role === option.value ? "default" : "outline"}
                    aria-pressed={form.role === option.value}
                    onClick={() => setForm({ ...form, role: option.value })}
                  >
                    {option.label}
                  </Button>
                ))}
              </div>
              {form.role === "AGENT" && (
                <p className="text-xs text-muted-foreground">
                  Your listings will say &ldquo;Agent&rdquo;. Add your RERA number to each listing
                  where your state requires one.
                </p>
              )}
            </fieldset>

            <div className="space-y-2">
              <Label htmlFor="fullName">Full name</Label>
              <Input
                id="fullName"
                required
                maxLength={120}
                value={form.fullName}
                onChange={(event) => setForm({ ...form, fullName: event.target.value })}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                required
                value={form.email}
                onChange={(event) => setForm({ ...form, email: event.target.value })}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="phone">Mobile number (optional)</Label>
              <div className="flex items-stretch">
                <span className="inline-flex items-center rounded-l-md border border-r-0 bg-muted px-3 text-sm">
                  +91
                </span>
                <Input
                  id="phone"
                  inputMode="numeric"
                  autoComplete="tel-national"
                  placeholder={MOBILE_PLACEHOLDER}
                  className="rounded-l-none"
                  value={form.phone}
                  onChange={(event) => setForm({ ...form, phone: event.target.value })}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                autoComplete="new-password"
                required
                minLength={PASSWORD_MIN_LENGTH}
                maxLength={PASSWORD_MAX_BYTES}
                value={form.password}
                onChange={(event) => setForm({ ...form, password: event.target.value })}
              />
              <p className="text-xs text-muted-foreground">
                {PASSWORD_MIN_LENGTH} to {PASSWORD_MAX_BYTES} characters. Length beats complexity
                rules.
              </p>
            </div>

            <Button type="submit" className="w-full" disabled={busy}>
              {busy ? "Creating…" : "Create account"}
            </Button>
            <ConsentLine action="creating an account" />
          </form>

          <p className="mt-6 text-center text-sm text-muted-foreground">
            Already have an account?{" "}
            <Link
              href={`/login${searchParams.toString() ? `?${searchParams.toString()}` : ""}`}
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
