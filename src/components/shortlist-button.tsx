"use client";

import Link from "next/link";
import { useState } from "react";
import { usePathname } from "next/navigation";
import { Heart } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api/client";
import { shortlistApi } from "@/lib/api/endpoints";
import { useAuth } from "@/lib/auth-context";
import { useAsync } from "@/lib/use-async";
import { cn } from "@/lib/utils";
import { track, type ListingParams } from "@/lib/analytics";

/**
 * Save or unsave a listing.
 *
 * There is no "is this one saved?" endpoint, so the shortlist is read once and
 * searched. A shortlist is a few dozen homes at most, which keeps that cheap.
 */
export function ShortlistButton({
  propertyId,
  listing,
}: {
  propertyId: string;
  /** Analytics context; just the id when absent. */
  listing?: ListingParams;
}) {
  const { user } = useAuth();
  const pathname = usePathname();

  if (!user) {
    return (
      <Button asChild variant="outline" size="sm">
        <Link href={`/login?next=${encodeURIComponent(pathname)}`}>
          <Heart className="size-4" />
          Sign in to save
        </Link>
      </Button>
    );
  }
  return <SignedInShortlistButton propertyId={propertyId} listing={listing} />;
}

function SignedInShortlistButton({
  propertyId,
  listing,
}: {
  propertyId: string;
  listing?: ListingParams;
}) {
  const { data } = useAsync(() => shortlistApi.list(), [propertyId]);
  // Overrides the loaded state once the user has toggled, so the heart answers
  // immediately instead of waiting for a re-read.
  const [override, setOverride] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);

  const saved = override ?? data?.some((entry) => entry.listing.id === propertyId) ?? false;

  async function toggle() {
    setBusy(true);
    try {
      if (saved) {
        await shortlistApi.remove(propertyId);
        toast.success("Removed from your shortlist");
        track("remove_from_wishlist", listing ?? { listing_id: propertyId });
      } else {
        await shortlistApi.save(propertyId);
        toast.success("Saved to your shortlist");
        track("add_to_wishlist", listing ?? { listing_id: propertyId });
      }
      setOverride(!saved);
    } catch (caught) {
      toast.error(
        caught instanceof ApiError ? caught.userMessage : "Could not update your shortlist",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button
      variant="outline"
      size="sm"
      disabled={busy || !data}
      onClick={() => void toggle()}
      aria-pressed={saved}
    >
      <Heart className={cn("size-4", saved && "fill-red-500 text-red-500")} />
      {saved ? "Saved" : "Save"}
    </Button>
  );
}
