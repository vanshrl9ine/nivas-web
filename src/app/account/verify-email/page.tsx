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
import { authApi } from "@/lib/api/endpoints";
import { useAuth } from "@/lib/auth-context";

export default function VerifyEmailPage() {
  // useSearchParams needs a Suspense boundary on a prerendered page.
  return (
    <Suspense>
      <VerifyEmailView />
    </Suspense>
  );
}

/**
 * Where the "confirm your email" link lands (DEC-16): opening it changes
 * nothing, so a mail scanner that follows links can't confirm an address;
 * the button sends the token in a POST. No sign-in needed.
 */
function VerifyEmailView() {
  const token = useSearchParams().get("t") ?? "";
  const { user, updateUser } = useAuth();
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setState("busy");
    setError(null);
    try {
      await authApi.verifyEmail(token);
      setState("done");
      track("profile_updated", { section: "email_verified" });
      // Signed in here too: show the new address straight away.
      if (user) {
        authApi
          .me()
          .then(updateUser)
          .catch(() => undefined);
      }
    } catch (caught) {
      setState("idle");
      setError(
        caught instanceof ApiError && caught.code === "invalid_token"
          ? "This link has expired or was already used. Ask for a new one from your account page."
          : "We couldn't confirm it just now. Please try again.",
      );
    }
  }

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <Card>
        <CardHeader>
          <CardTitle>
            <h1 className="text-xl">Confirm your email</h1>
          </CardTitle>
          <CardDescription>
            {state === "done"
              ? "Your email is confirmed. You can now sign in with it and get emails at it."
              : "Press the button to confirm this is your address."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {!token ? (
            <Alert variant="destructive">
              <AlertDescription>
                This link is incomplete. Open the full link from the email, or ask for a new one
                from your account page.
              </AlertDescription>
            </Alert>
          ) : state === "done" ? (
            <p role="status" className="flex items-center gap-2 text-sm font-medium">
              <CheckCircle2 className="size-5 text-emerald-600" aria-hidden />
              Email confirmed
            </p>
          ) : (
            <Button className="w-full" onClick={() => void confirm()} disabled={state === "busy"}>
              {state === "busy" ? "Confirming…" : "Confirm email"}
            </Button>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <p className="text-sm">
            <Link href={user ? "/account" : "/login"} className="underline underline-offset-4">
              {user ? "Go to your account" : "Sign in"}
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
