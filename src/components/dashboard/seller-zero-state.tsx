import Link from "next/link";
import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { newListingHref } from "@/lib/post-listing-source";

const STEPS = [
  {
    title: "Add your home",
    text: "Type, price, location and a few photos. It stays a private draft until you publish.",
  },
  {
    title: "Publish it — free",
    text: "Publish when you're ready. It shows in search and on your city's pages.",
  },
  {
    title: "Get enquiries",
    text: "Enquiries arrive in your dashboard. Your number is never shown publicly.",
  },
];

/**
 * What a seller with no listings sees on the dashboard (F-34), in place of
 * an empty list.
 */
export function SellerZeroState() {
  return (
    <section
      aria-labelledby="zero-state-title"
      className="rounded-lg border border-dashed px-6 py-10"
      data-seller-zero-state
    >
      <h2 id="zero-state-title" className="text-center text-xl font-semibold">
        Post your first property — free
      </h2>
      <ol className="mx-auto mt-6 grid max-w-3xl gap-4 sm:grid-cols-3">
        {STEPS.map((step, index) => (
          <li key={step.title} className="rounded-md bg-muted/50 p-4">
            <span
              aria-hidden
              className="mb-2 flex size-7 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground"
            >
              {index + 1}
            </span>
            <p className="font-medium">{step.title}</p>
            <p className="mt-1 text-sm text-muted-foreground">{step.text}</p>
          </li>
        ))}
      </ol>
      <div className="mt-6 text-center">
        <Button asChild size="lg">
          <Link href={newListingHref("dashboard_zero")}>
            <Plus className="size-4" />
            Post your property — free
          </Link>
        </Button>
      </div>
    </section>
  );
}
