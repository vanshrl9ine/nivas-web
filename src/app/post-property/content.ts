/**
 * The copy of `/post-property` (FE1-19, F-34). Kept apart from the page so the
 * FAQ that is shown and the `FAQPage` JSON-LD come from the same entries and
 * tests can read both without rendering.
 *
 * The two numbers are the launch settings, not guesses: the FREE_LISTING
 * package gives one live listing (monetization seed, `listing_quota = 1`) and
 * a published listing stays live for 60 days (listing-service
 * `nivas.listing.active-period: 60d`). If either changes, change it here.
 */
import type { GuideFaqEntry } from "@/components/city/guide/guide-text";
import type { PostListingSource } from "@/lib/post-listing-source";
import { newListingHref } from "@/lib/post-listing-source";

export const PATH = "/post-property";
export const SOURCE: PostListingSource = "post_property_page";

/** Live listings the free plan includes. */
export const FREE_LIVE_LISTINGS = 1;
/** Days a published or refreshed listing stays in search. */
export const LIVE_DAYS = 60;

export const TITLE = "Post your property free — rent or sell your home";
export const DESCRIPTION =
  "List your home on Nivas for free. Owners and agents reach people looking in your city, your number stays hidden, and enquiries come straight to you.";

export type SellerRole = "OWNER" | "AGENT";

/** Register with the role picked, then straight on to the new-listing form. */
export function registerHref(role: SellerRole): string {
  return `/register?${new URLSearchParams({ role, next: newListingHref(SOURCE) })}`;
}

export const STEPS = [
  {
    title: "Create your free account",
    text: "Sign up as an owner or an agent. It takes a minute and needs no payment.",
  },
  {
    title: "Add your home",
    text: "Type, price, location and a few clear photos. It stays a private draft until you publish.",
  },
  {
    title: "Publish and get enquiries",
    text: "Your home shows in search and on your city's pages straight away. Enquiries come to your dashboard.",
  },
] as const;

/** A short version of the listing policy, for sellers. */
export const GOOD_LISTING = [
  "Real photos of this home, in daylight, without phone numbers or other sites' watermarks.",
  "The real price, deposit and maintenance, with no hidden charges.",
  "The exact locality and a pin on the map, so the right people find it.",
  "A short, honest description: what's nearby, who it suits, when it's free.",
  "No phone numbers, emails or links in the description; enquiries reach you anyway.",
] as const;

export const ROLES: readonly { role: SellerRole; title: string; text: string }[] = [
  {
    role: "OWNER",
    title: "You own the home",
    text: "Your listing is marked \"By owner\", so it shows when people ask for owner listings only. No brokerage, no middleman.",
  },
  {
    role: "AGENT",
    title: "You're an agent",
    text: "List homes on behalf of owners. Your listings are marked \"Agent\"; add a RERA number to each listing where your state requires one.",
  },
];

export const MASKING = [
  "Your phone number is never printed on the listing or in search.",
  "Someone who wants to call you first confirms their own phone with a one-time code. Only then do they see your number, and you get their details as a lead.",
  "Each person can see a limited number of phone numbers a day, which keeps out people collecting numbers in bulk.",
  "Anyone can send an enquiry instead of calling; it reaches you without them ever seeing your number.",
] as const;

export const FAQ: readonly GuideFaqEntry[] = [
  {
    key: "free_quota",
    question: "Is posting a property on Nivas really free?",
    answer: `Yes. Every owner and agent account can have ${FREE_LIVE_LISTINGS === 1 ? "one live listing" : `${FREE_LIVE_LISTINGS} live listings`} free, with no payment details asked. You can keep as many drafts as you like.`,
  },
  {
    key: "listing_duration",
    question: "How long does my listing stay live?",
    answer: `${LIVE_DAYS} days from when you publish it. We remind you before it ends, and you can refresh it to keep it live for another ${LIVE_DAYS} days. If it does end, you can repost it from your dashboard in one step.`,
  },
  {
    key: "how_leads_arrive",
    question: "How will I get enquiries?",
    answer:
      "Every enquiry and every phone reveal is a lead in your dashboard, and we tell you about it by email, text message and in the app. Each lead shows the person's name, phone number and message, so you can call or reply when it suits you.",
  },
  {
    key: "phone_privacy",
    question: "Will my phone number be public?",
    answer:
      "No. Your number is never shown on the listing. It is shown only to someone who has confirmed their own phone with a one-time code, and every such reveal is recorded as a lead you can see.",
  },
  {
    key: "owner_or_agent",
    question: "Can agents post properties too?",
    answer:
      "Yes. Choose \"Agent\" when you sign up. Your listings are marked as agent listings, and you add a RERA number to each listing where your state requires one.",
  },
  {
    key: "when_live",
    question: "When does my listing appear in search?",
    answer:
      "As soon as you publish it. Automatic checks run straight away; a listing that breaks the listing policy can be held back or removed.",
  },
];
