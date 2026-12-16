/**
 * The account page (F-31, F-32, F-33): labels and checks that do not need
 * the network. The server has the last word on every one of them.
 */
import type {
  BillingDetails,
  NotificationCategory,
  NotificationCategoryPreference,
  NotificationPreferences,
} from "@/lib/api/types";

export const CATEGORY_LABELS: Record<NotificationCategory, { label: string; hint: string }> = {
  ALERTS: {
    label: "Saved-search alerts",
    hint: "New homes that match a search you saved.",
  },
  LISTING_UPDATES: {
    label: "Listing updates",
    hint: "Your listing is about to expire, was reported or taken down, or gets an enquiry.",
  },
  TIPS_AND_OFFERS: {
    label: "Tips and offers",
    hint: "Occasional advice for renting, buying and selling, and offers on plans.",
  },
  TRANSACTIONAL: {
    label: "Payments and receipts",
    hint: "Order confirmations, invoices and refunds. Always on.",
  },
  SECURITY: {
    label: "Security",
    hint: "Sign-ins, password and contact changes. Always on.",
  },
};

/** The channels shown as columns. WhatsApp joins them only when it is switched on (F-41). */
export const CHANNELS = [
  { key: "email", label: "Email" },
  { key: "inApp", label: "In the app" },
  { key: "sms", label: "SMS" },
] as const;

export type ChannelKey = (typeof CHANNELS)[number]["key"] | "whatsapp";

export interface ChannelColumn {
  key: ChannelKey;
  label: string;
}

/** The columns of the preference table; WhatsApp only when it is switched on (F-41). */
export function channelColumns(withWhatsapp: boolean): readonly ChannelColumn[] {
  return withWhatsapp ? [...CHANNELS, { key: "whatsapp", label: "WhatsApp" }] : CHANNELS;
}

/** A copy of the preferences with one switch changed; locked rows and absent channels stay put. */
export function withPreference(
  prefs: NotificationPreferences,
  key: NotificationCategory,
  channel: ChannelKey,
  value: boolean,
): NotificationPreferences {
  return {
    categories: prefs.categories.map(
      (row): NotificationCategoryPreference =>
        row.key !== key || row.locked || row[channel] === null ? row : { ...row, [channel]: value },
    ),
  };
}

/** 15 characters: state code, PAN, entity number, "Z", check character. */
const GSTIN_FORMAT = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

const GSTIN_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/**
 * The 15th character of a GSTIN is a check character over the first 14
 * (base-36, alternate weights 1 and 2, digits of each product summed).
 */
export function gstinCheckCharacter(first14: string): string {
  let sum = 0;
  for (let i = 0; i < 14; i += 1) {
    const product = GSTIN_CHARS.indexOf(first14[i]) * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return GSTIN_CHARS[(36 - (sum % 36)) % 36];
}

/**
 * Why a GSTIN cannot be right, or null. Blank is allowed (a buyer without
 * GST registration). Shape and check character are checked here, so a typo
 * is caught before saving; the server checks again.
 */
export function gstinProblem(gstin: string | null | undefined): string | null {
  const value = (gstin ?? "").trim().toUpperCase();
  if (!value) return null;
  if (value.length !== 15) return "A GSTIN has 15 characters.";
  if (!GSTIN_FORMAT.test(value))
    return "That doesn't look like a GSTIN. Check it against your GST certificate.";
  if (gstinCheckCharacter(value.slice(0, 14)) !== value[14])
    return "One of the characters is wrong. Check it against your GST certificate.";
  return null;
}

/** The State code a GSTIN starts with ("29" for Karnataka). */
export function gstinStateCode(gstin: string | null | undefined): string | null {
  const value = (gstin ?? "").trim();
  return /^[0-9]{2}/.test(value) ? value.slice(0, 2) : null;
}

/**
 * GST State codes (the first two digits of a GSTIN), sorted by name. The
 * invoice's place of supply, so CGST+SGST or IGST, depends on it.
 */
export const GST_STATES: readonly { code: string; name: string }[] = [
  { code: "35", name: "Andaman and Nicobar Islands" },
  { code: "37", name: "Andhra Pradesh" },
  { code: "12", name: "Arunachal Pradesh" },
  { code: "18", name: "Assam" },
  { code: "10", name: "Bihar" },
  { code: "04", name: "Chandigarh" },
  { code: "22", name: "Chhattisgarh" },
  { code: "26", name: "Dadra and Nagar Haveli and Daman and Diu" },
  { code: "07", name: "Delhi" },
  { code: "30", name: "Goa" },
  { code: "24", name: "Gujarat" },
  { code: "06", name: "Haryana" },
  { code: "02", name: "Himachal Pradesh" },
  { code: "01", name: "Jammu and Kashmir" },
  { code: "20", name: "Jharkhand" },
  { code: "29", name: "Karnataka" },
  { code: "32", name: "Kerala" },
  { code: "38", name: "Ladakh" },
  { code: "31", name: "Lakshadweep" },
  { code: "23", name: "Madhya Pradesh" },
  { code: "27", name: "Maharashtra" },
  { code: "14", name: "Manipur" },
  { code: "17", name: "Meghalaya" },
  { code: "15", name: "Mizoram" },
  { code: "13", name: "Nagaland" },
  { code: "21", name: "Odisha" },
  { code: "34", name: "Puducherry" },
  { code: "03", name: "Punjab" },
  { code: "08", name: "Rajasthan" },
  { code: "11", name: "Sikkim" },
  { code: "33", name: "Tamil Nadu" },
  { code: "36", name: "Telangana" },
  { code: "16", name: "Tripura" },
  { code: "09", name: "Uttar Pradesh" },
  { code: "05", name: "Uttarakhand" },
  { code: "19", name: "West Bengal" },
];

/** "Karnataka" for "29"; the code itself when it isn't one we know. */
export function gstStateName(code: string | null | undefined): string | null {
  if (!code) return null;
  return GST_STATES.find((state) => state.code === code)?.name ?? code;
}

export const EMPTY_BILLING: BillingDetails = {
  legalName: "",
  gstin: null,
  addressLine1: "",
  addressLine2: null,
  city: "",
  stateCode: "",
  pincode: "",
};

/** What deleting an account does, said before it is done (F-31). */
export const DELETE_CONSEQUENCES = [
  "You are signed out on every device, and you can't sign in to this account again.",
  "Your listings are taken down and their pages stop working.",
  "Your shortlist, saved searches and alerts are deleted.",
  "Enquiries you already sent stay with those sellers, as our privacy policy explains.",
  "Invoices are kept for as long as tax law requires.",
];

/** The word the person types to confirm deletion; the API expects exactly this. */
export const DELETE_WORD = "DELETE";
