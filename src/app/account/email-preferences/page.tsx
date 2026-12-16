"use client";

import Link from "next/link";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CheckCircle2 } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { track } from "@/lib/analytics";
import { ApiError } from "@/lib/api/client";
import { notificationApi } from "@/lib/api/endpoints";

export default function EmailPreferencesPage() {
  return (
    <Suspense>
      <EmailPreferencesView />
    </Suspense>
  );
}

/**
 * The "stop these emails" link in a lifecycle email (F-32, DEC-16): opening
 * it changes nothing; the button POSTs the signed token, which names the
 * category. No sign-in needed.
 */
function EmailPreferencesView() {
  const token = useSearchParams().get("t") ?? "";
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState<string | null>(null);

  async function unsubscribe() {
    setState("busy");
    setError(null);
    try {
      await notificationApi.unsubscribeCategory(token);
      setState("done");
      track("profile_updated", { section: "email_unsubscribe" });
    } catch (caught) {
      setState("idle");
      setError(
        caught instanceof ApiError && caught.code === "invalid_token"
          ? "This link has expired. Sign in to change your email settings."
          : "We couldn't do that just now. Please try again.",
      );
    }
  }

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <Card>
        <CardHeader>
          <CardTitle>
            <h1 className="text-xl">Stop these emails</h1>
          </CardTitle>
          <CardDescription>
            Turns off this kind of email only. Payment receipts and security messages always arrive.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {!token ? (
            <Alert variant="destructive">
              <AlertDescription>
                This link is incomplete. Sign in to change your email settings.
              </AlertDescription>
            </Alert>
          ) : state === "done" ? (
            <p role="status" className="flex items-center gap-2 text-sm font-medium">
              <CheckCircle2 className="size-5 text-emerald-600" aria-hidden />
              Done. You won&apos;t get these emails any more.
            </p>
          ) : (
            <Button
              className="w-full"
              onClick={() => void unsubscribe()}
              disabled={state === "busy"}
            >
              {state === "busy" ? "Saving…" : "Turn off these emails"}
            </Button>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <p className="text-sm">
            <Link href="/account#notifications" className="underline underline-offset-4">
              Change all your notification settings
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
