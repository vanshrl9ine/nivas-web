/**
 * Old import path, kept so today's listing page compiles unchanged.
 *
 * New code imports `ContactCard` from `@/components/contact/contact-card`,
 * which takes the public listing and seller instead. This file goes when the
 * server-rendered detail page (FE1-04) switches to it.
 */
export { LegacyContactCard as ContactCard } from "@/components/contact/legacy-contact-card";
