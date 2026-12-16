"use client";

import { useEffect } from "react";

import { ErrorPageBody } from "@/components/errors/error-page-body";
import { Button } from "@/components/ui/button";
import { TOP_CITIES } from "@/lib/launch-cities";

/**
 * The branded "something went wrong" page (FE2-02, tech-design §1.4): any
 * error below the root layout, including an upstream failure on a server page
 * (which answers 500, never a 200). The header and footer stay. The error's
 * message is never shown: in production it is a generic digest anyway.
 */
export default function ErrorPage({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  useEffect(() => {
    // The digest matches the server log line; no message or stack leaves the browser.
    if (error.digest) console.error(`Page error ${error.digest}`);
  }, [error.digest]);

  return (
    <ErrorPageBody
      eyebrow="Error 500"
      heading="Something went wrong on our side"
      message={
        <p>
          We couldn&apos;t load this page just now. Please try again in a moment.
          {error.digest && <span className="mt-2 block text-xs">Reference: {error.digest}</span>}
        </p>
      }
      actions={<Button onClick={() => unstable_retry()}>Try again</Button>}
      cities={TOP_CITIES}
    />
  );
}
