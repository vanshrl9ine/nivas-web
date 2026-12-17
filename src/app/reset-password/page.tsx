"use client";

import Link from "next/link";
import { useState } from "react";
import { useSearchParams } from "next/navigation";

import { NewPasswordField } from "@/components/auth/new-password-field";
import { useFinishReset } from "@/components/auth/use-finish-reset";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { authApi } from "@/lib/api/endpoints";
import { resetErrorMessage } from "@/lib/password-reset";
import { passwordProblem } from "@/lib/validation";

export default function ResetPasswordPage() {
  // No Suspense boundary: the layout renders this page per request, so the
  // query string is known on the server and the whole page is in the first
  // HTML, not streamed in after the footer (PM-ADMIN-SEO-01).
  return <ResetView />;
}

/**
 * Where the emailed reset link lands (`/reset-password?token=…`, BE3-02).
 * The token is sent once, in the POST body; page views report only the path
 * (DEC-31) and the referrer policy keeps it off other sites. The texted-code
 * variant lives on `/forgot-password`, so a number never goes in a URL.
 */
function ResetView() {
  const token = useSearchParams().get("token") ?? "";
  const finish = useFinishReset();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const problem = passwordProblem(password);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await authApi.resetPassword({ token, newPassword: password });
      await finish();
    } catch (caught) {
      setError(resetErrorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex max-w-md flex-col justify-center px-4 py-16">
      <Card>
        <CardHeader>
          <h1 className="font-heading text-lg leading-snug font-medium">Set a new password</h1>
          <CardDescription>Choose a password you don&apos;t use anywhere else.</CardDescription>
        </CardHeader>
        <CardContent>
          {!token ? (
            <p className="text-sm">
              This page needs the link from your reset email.{" "}
              <Link href="/forgot-password" className="font-medium underline underline-offset-4">
                Ask for a new link
              </Link>
            </p>
          ) : (
            <form onSubmit={submit} className="space-y-4">
              {error && (
                <Alert variant="destructive">
                  <AlertDescription>
                    {error}{" "}
                    <Link href="/forgot-password" className="underline underline-offset-4">
                      Ask for a new link
                    </Link>
                  </AlertDescription>
                </Alert>
              )}
              <NewPasswordField id="reset-new-password" value={password} onChange={setPassword} />
              <Button type="submit" className="w-full" disabled={busy}>
                {busy ? "Saving…" : "Set new password"}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
