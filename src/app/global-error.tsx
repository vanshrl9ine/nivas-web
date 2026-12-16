"use client";

import Link from "next/link";
import { Building2 } from "lucide-react";

import { ErrorPageBody } from "@/components/errors/error-page-body";
import { Button } from "@/components/ui/button";
import { TOP_CITIES } from "@/lib/launch-cities";
import "./globals.css";

/**
 * The last-resort error page (FE2-02): replaces the root layout when the layout
 * itself fails, so it brings its own document, styles and a plain header
 * (the real header needs the auth provider, which may be what failed).
 * Metadata exports don't apply here, hence React's `<title>`.
 */
export default function GlobalError({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col">
        <title>Something went wrong — Nivas</title>
        <meta name="robots" content="noindex" />
        <header className="border-b">
          <div className="mx-auto flex h-14 max-w-6xl items-center px-4">
            <Link href="/" className="flex items-center gap-2 text-lg font-semibold">
              <Building2 className="size-5" aria-hidden />
              <span>Nivas</span>
            </Link>
          </div>
        </header>
        <main className="flex-1">
          <ErrorPageBody
            eyebrow="Error 500"
            heading="Something went wrong on our side"
            message={
              <p>
                We couldn&apos;t load Nivas just now. Please try again in a moment.
                {error.digest && (
                  <span className="mt-2 block text-xs">Reference: {error.digest}</span>
                )}
              </p>
            }
            actions={<Button onClick={() => unstable_retry()}>Try again</Button>}
            cities={TOP_CITIES}
          />
        </main>
      </body>
    </html>
  );
}
