import Link from "next/link";
import { Check, ShieldCheck } from "lucide-react";

import { GuideFaq } from "@/components/city/guide/guide-faq";
import { Breadcrumbs, crumbsForJsonLd, type Crumb } from "@/components/listing/breadcrumbs";
import { JsonLd } from "@/components/seo/json-ld";
import { paidPlansEnabled } from "@/lib/paid-plans";
import { breadcrumbs, faqPage, graph } from "@/lib/seo/jsonld";
import { pageMetadata } from "@/lib/seo/metadata";

import {
  DESCRIPTION,
  FAQ,
  FREE_LIVE_LISTINGS,
  GOOD_LISTING,
  LIVE_DAYS,
  MASKING,
  PATH,
  ROLES,
  STEPS,
  TITLE,
} from "./content";
import { PostCta } from "./post-cta";

export const metadata = pageMetadata({ title: TITLE, description: DESCRIPTION, path: PATH });

const CRUMBS: Crumb[] = [{ name: "Home", href: "/" }, { name: "Post property free" }];

/**
 * "Post property free" (FE1-19, F-34): the page that sells listing on Nivas
 * to owners and agents. Static: everything on it is product fact, and the
 * paid-plans section follows the public flag fixed at build time.
 */
export default function PostPropertyPage() {
  const plans = paidPlansEnabled();
  return (
    <div className="mx-auto max-w-5xl space-y-12 px-4 py-8">
      <JsonLd data={graph(breadcrumbs(crumbsForJsonLd(CRUMBS)), faqPage([...FAQ]))} />

      <header className="space-y-5">
        <Breadcrumbs items={CRUMBS} />
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Post your property free</h1>
        <p className="max-w-2xl text-lg text-muted-foreground">
          Rent out or sell your home on Nivas. {FREE_LIVE_LISTINGS === 1 ? "One live listing is" : `${FREE_LIVE_LISTINGS} live listings are`}{" "}
          free for every owner and agent, it stays live for {LIVE_DAYS} days at a time, and your phone number is never
          shown publicly.
        </p>
        <PostCta />
      </header>

      <section aria-labelledby="free" className="rounded-lg border bg-muted/40 p-6" data-section="free">
        <h2 id="free" className="text-xl font-semibold">
          What&apos;s free
        </h2>
        <ul className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
          {[
            FREE_LIVE_LISTINGS === 1 ? "One live listing at a time" : `${FREE_LIVE_LISTINGS} live listings at a time`,
            `${LIVE_DAYS} days in search, then refresh it for ${LIVE_DAYS} more`,
            "Unlimited enquiries and phone leads",
            "Your number hidden behind a verified reveal",
          ].map((item) => (
            <li key={item} className="flex items-start gap-2">
              <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
              {item}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="steps" className="space-y-4">
        <h2 id="steps" className="text-xl font-semibold">
          Three steps
        </h2>
        <ol className="grid gap-4 sm:grid-cols-3">
          {STEPS.map((step, index) => (
            <li key={step.title} className="rounded-md border p-4">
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
      </section>

      <section aria-labelledby="good-listing" className="space-y-3">
        <h2 id="good-listing" className="text-xl font-semibold">
          What a good listing needs
        </h2>
        <ul className="space-y-2 text-sm">
          {GOOD_LISTING.map((item) => (
            <li key={item} className="flex items-start gap-2">
              <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
              {item}
            </li>
          ))}
        </ul>
        <p className="text-sm text-muted-foreground">
          The full rules are in our{" "}
          <Link href="/listing-policy" className="underline underline-offset-4">
            listing policy
          </Link>
          .
        </p>
      </section>

      <section aria-labelledby="owner-agent" className="space-y-4">
        <h2 id="owner-agent" className="text-xl font-semibold">
          Owner or agent
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {ROLES.map((item) => (
            <div key={item.role} className="rounded-md border p-4">
              <p className="font-medium">{item.title}</p>
              <p className="mt-1 text-sm text-muted-foreground">{item.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="masking" className="space-y-3" data-section="masking">
        <h2 id="masking" className="flex items-center gap-2 text-xl font-semibold">
          <ShieldCheck className="size-5 text-primary" aria-hidden />
          How we protect your number
        </h2>
        <ul className="space-y-2 text-sm">
          {MASKING.map((item) => (
            <li key={item} className="flex items-start gap-2">
              <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
              {item}
            </li>
          ))}
        </ul>
        <p className="text-sm text-muted-foreground">
          More on staying safe:{" "}
          <Link href="/safety" className="underline underline-offset-4">
            safety tips
          </Link>
          .
        </p>
      </section>

      {plans && (
        <section aria-labelledby="plans" className="space-y-3 rounded-lg border p-6" data-section="plans">
          <h2 id="plans" className="text-xl font-semibold">
            Need more?
          </h2>
          <p className="text-sm text-muted-foreground">
            Plans add more live listings, a verified badge and ways to put your home in front of more people. Free
            listing stays free.
          </p>
          <Link href="/dashboard/plans" className="text-sm font-medium underline underline-offset-4">
            See plans
          </Link>
        </section>
      )}

      <GuideFaq name="posting a property" pageType="post_property" entries={[...FAQ]} />

      <section className="space-y-4 rounded-lg bg-muted/40 p-6 text-center">
        <h2 className="text-xl font-semibold">Ready to list your home?</h2>
        <PostCta align="center" />
      </section>
    </div>
  );
}
