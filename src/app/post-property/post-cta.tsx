"use client";

import Link from "next/link";

import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth-context";
import { newListingHref } from "@/lib/post-listing-source";

import { registerHref, SOURCE } from "./content";

/**
 * The page's call to action (FE1-19). The server HTML has the two sign-up
 * links (owner and agent, each with the role picked and the form as `next`);
 * once the session is known, a seller account goes straight to the form and
 * a home-seeker account is told why it can't list.
 */
export function PostCta({ align = "start" }: { align?: "start" | "center" }) {
  const { user, loading, isOwner } = useAuth();
  const justify = align === "center" ? "justify-center" : "justify-start";

  if (!loading && user && isOwner) {
    return (
      <div className={`flex flex-wrap gap-3 ${justify}`} data-post-cta="seller">
        <Button asChild size="lg">
          <Link href={newListingHref(SOURCE)}>Post your property — free</Link>
        </Button>
      </div>
    );
  }

  if (!loading && user) {
    return (
      <p className="text-sm text-muted-foreground" data-post-cta="seeker">
        You&apos;re signed in with an account for finding a home. To list one, sign out and create an owner or
        agent account.
      </p>
    );
  }

  return (
    <div className={`flex flex-wrap gap-3 ${justify}`} data-post-cta="anonymous">
      <Button asChild size="lg">
        <Link href={registerHref("OWNER")}>I&apos;m the owner — post free</Link>
      </Button>
      <Button asChild size="lg" variant="outline">
        <Link href={registerHref("AGENT")}>I&apos;m an agent — post free</Link>
      </Button>
    </div>
  );
}
