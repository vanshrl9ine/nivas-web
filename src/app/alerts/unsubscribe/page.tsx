"use client";

import Link from "next/link";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { BellOff, CheckCircle2 } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { track } from "@/lib/analytics";
import { ApiError } from "@/lib/api/client";
import { savedSearchApi } from "@/lib/api/endpoints";
import type { UnsubscribeScope } from "@/lib/api/types";
import { useAsync } from "@/lib/use-async";

export default function UnsubscribePage() {
  // useSearchParams needs a Suspense boundary on a prerendered page.
  return (
    <Suspense>
      <UnsubscribeView />
    </Suspense>
  );
}

const SCOPE_BUTTONS: Record<UnsubscribeScope, string> = {
  SEARCH: "Unsubscribe from this search",
  ALL: "Unsubscribe from all alerts",
};

/**
 * Where an alert email's "Unsubscribe" link lands (`/alerts/unsubscribe?t=`,
 * FE2-15, DEC-16). Opening it changes nothing: the page reads what the link
 * would turn off and asks; only a button press (a POST) unsubscribes. No
 * sign-in needed: the signed token is the authority.
 */
function UnsubscribeView() {
  const token = useSearchParams().get("t") ?? "";
  const preview = useAsync(
    () => (token ? savedSearchApi.unsubscribePreview(token) : Promise.resolve(null)),
    [token],
  );
  const [done, setDone] = useState<UnsubscribeScope | null>(null);
  const [busy, setBusy] = useState<UnsubscribeScope | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function unsubscribe(scope: UnsubscribeScope) {
    setBusy(scope);
    setError(null);
    try {
      await savedSearchApi.unsubscribe(token, scope);
      track("alert_unsubscribed", { scope: scope === "ALL" ? "all" : "search" });
      setDone(scope);
    } catch (caught) {
      setError(
        caught instanceof ApiError && caught.code === "invalid_token"
          ? "This link has expired. Sign in to change your alerts."
          : "We couldn't do that just now. Please try again.",
      );
    } finally {
      setBusy(null);
    }
  }

  const badLink =
    !token ||
    (preview.error && (preview.error.code === "invalid_token" || preview.error.status === 400));

  return (
    <div className="mx-auto flex max-w-md flex-col justify-center px-4 py-16">
      <Card>
        <CardHeader>
          <h1 className="flex items-center gap-2 font-heading text-lg leading-snug font-medium">
            <BellOff className="size-5" aria-hidden />
            Alert emails
          </h1>
          {!badLink && preview.data && !done && (
            <CardDescription>
              You&apos;re getting alerts for{" "}
              <span className="font-medium text-foreground">{preview.data.searchName}</span>.
            </CardDescription>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          {badLink ? (
            <BadLink />
          ) : preview.loading && !preview.data ? (
            <Skeleton className="h-24 w-full" />
          ) : preview.error ? (
            <Alert variant="destructive">
              <AlertDescription>
                We couldn&apos;t load this right now. Please try the link again in a minute.
              </AlertDescription>
            </Alert>
          ) : done ? (
            <div role="status" className="space-y-2">
              <p className="flex items-center gap-2 font-medium">
                <CheckCircle2 className="size-5 text-emerald-600" aria-hidden />
                {done === "ALL"
                  ? "You won't get any more alert emails."
                  : `You won't get more alerts for “${preview.data?.searchName}”.`}
              </p>
              <p className="text-sm text-muted-foreground">
                Changed your mind?{" "}
                <Link href="/saved-searches" className="underline underline-offset-4">
                  Manage your saved searches
                </Link>{" "}
                after signing in.
              </p>
            </div>
          ) : (
            <>
              {error && (
                <Alert variant="destructive">
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}
              <div className="flex flex-col gap-2">
                {(preview.data?.scopes ?? ["SEARCH", "ALL"]).map((scope) => (
                  <Button
                    key={scope}
                    type="button"
                    className="h-11"
                    variant={scope === "SEARCH" ? "default" : "outline"}
                    disabled={busy !== null}
                    onClick={() => void unsubscribe(scope)}
                  >
                    {busy === scope ? "Saving…" : SCOPE_BUTTONS[scope]}
                  </Button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                Want fewer emails instead? Choose a daily or weekly digest on{" "}
                <Link href="/saved-searches" className="underline underline-offset-4">
                  your saved searches
                </Link>
                .
              </p>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function BadLink() {
  return (
    <div className="space-y-2 text-sm">
      <p className="font-medium">This unsubscribe link doesn&apos;t work any more.</p>
      <p className="text-muted-foreground">
        It may be old or incomplete. Sign in and turn alerts off from{" "}
        <Link href="/saved-searches" className="underline underline-offset-4">
          your saved searches
        </Link>
        , or use the link in your latest alert email.
      </p>
    </div>
  );
}
