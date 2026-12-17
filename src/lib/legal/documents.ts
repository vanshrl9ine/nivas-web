import { COMPANY, type LegalConfig, type LegalField, mailbox, type MailboxName } from "./company";

/**
 * A paragraph, a bulleted list, or a paragraph with one of our mailboxes. Text
 * may name a company value as `{legalName}`, `{registeredOffice}`,
 * `{grievanceOfficer}`, `{grievanceDesignation}` or `{grievancePhone}`: those
 * are runtime config (DEC-112 a), filled in per request by `fillLegalDocument()`.
 */
export type LegalBlock =
  | string
  | { list: string[] }
  | { before: string; mailbox: MailboxName; after?: string };

/** A block once the config is filled in: the mailbox is an address. */
export type FilledLegalBlock =
  | string
  | { list: string[] }
  | { before: string; email: string; after?: string };

export interface LegalSection {
  heading: string;
  body: LegalBlock[];
}

export interface LegalDocument {
  path: string;
  /** The `<h1>` and the page title. */
  title: string;
  /** Meta description, ≤ 155 characters. */
  description: string;
  /** ISO date the text last changed. */
  updated: string;
  /**
   * The visible "DRAFT – pending legal review" notice (DEC-09). One switch
   * per page: set it to false when counsel signs that page off. The release
   * check fails while any page is still a draft (`draftLegalPages()`).
   */
  draft: boolean;
  intro: string;
  sections: LegalSection[];
}

export const DRAFT_NOTICE = "DRAFT – pending legal review";

const UPDATED = "2026-12-16";

export const PRIVACY: LegalDocument = {
  path: "/privacy",
  title: "Privacy policy",
  description:
    "What Nivas collects when you search, list or contact a seller, why, who sees it, how long we keep it and how to see, correct or delete it.",
  updated: UPDATED,
  draft: true,
  intro: `${COMPANY.brand} helps people find homes to rent or buy and helps owners and agents list them. This policy explains what personal data we handle to do that, under the Digital Personal Data Protection Act, 2023 and the Information Technology Act, 2000.`,
  sections: [
    {
      heading: "What we collect",
      body: [
        {
          list: [
            "Account details: your name, email address, mobile number and password (stored only as a one-way hash).",
            "What you list: the home's details, photos, price, location and how you want to be contacted.",
            "What you send: enquiries, the details you give with them, and reports about listings.",
            "When you see a seller's number: that you asked, for which listing and when.",
            "Usage: pages viewed and searches made, through analytics cookies only if you allow them.",
          ],
        },
      ],
    },
    {
      heading: "Why we use it",
      body: [
        {
          list: [
            "To run your account and the listings you publish.",
            "To pass your enquiry to the owner or agent you contacted, and to show you their number when you ask for it.",
            "To send alerts for searches you saved, at the frequency you chose.",
            "To keep the site safe: to limit automated scraping of phone numbers, investigate reported listings and prevent fraud.",
            "To understand which features help people find homes, in aggregate.",
          ],
        },
      ],
    },
    {
      heading: "Who sees your details",
      body: [
        "A seller's phone number is never shown on a public page. It is shown only to a signed-in visitor with a verified mobile number who asks for it, and each time it is shown is recorded.",
        "When you send an enquiry, the owner or agent of that listing receives your name, email, mobile number and message. Nobody else does.",
        "We use service providers to send email and text messages, store photos and measure site usage. They process data only on our instructions. We do not sell personal data.",
      ],
    },
    {
      heading: "How long we keep it",
      body: [
        "Account data is kept while your account is open. When you delete your account we remove your name, email and phone number from it and close your live listings; records we must keep by law (such as tax invoices) are kept for the period the law requires.",
        "Enquiries and records of numbers shown are kept for up to 24 months so sellers can follow up and so we can investigate misuse.",
      ],
    },
    {
      heading: "Your rights",
      body: [
        "You can see and correct your details in your account, delete your account, turn alerts off from any alert email, and withdraw consent to analytics cookies at any time from Cookie settings at the foot of every page.",
        {
          before: "For anything else, including a copy of your data, write to",
          mailbox: "privacy",
          after:
            ". If you are not satisfied with our answer, you can contact our Grievance Officer.",
        },
      ],
    },
    {
      heading: "Security",
      body: [
        "Passwords are hashed, connections are encrypted, phone numbers are masked in public data, and access to personal data inside the company is limited to people who need it.",
      ],
    },
  ],
};

export const TERMS: LegalDocument = {
  path: "/terms",
  title: "Terms of use",
  description:
    "The terms for using Nivas to search for homes, post listings and contact owners and agents.",
  updated: UPDATED,
  draft: true,
  intro: `These terms apply when you use ${COMPANY.brand}, operated by {legalName}. By using the site you agree to them.`,
  sections: [
    {
      heading: "What Nivas is",
      body: [
        "Nivas is a platform where owners and agents publish homes for rent or sale and seekers find and contact them. We are not a party to any rental or sale, we do not inspect properties, and we do not handle rent, deposits or sale money.",
      ],
    },
    {
      heading: "Your account",
      body: [
        "Give accurate details and keep your password private. You are responsible for what happens under your account. You must be 18 or older to create one.",
      ],
    },
    {
      heading: "Listing a home",
      body: [
        "You may list only a home you own or are authorised to let or sell. Listings must be truthful and follow the listing policy. We may remove a listing or suspend an account that breaks it.",
        "By uploading photos and text you allow us to show them on Nivas and in search engines and to share listing links.",
      ],
    },
    {
      heading: "Contacting sellers",
      body: [
        "Use the contact details you receive only to ask about that home. Collecting numbers in bulk, automated access and unsolicited marketing are not allowed and lead to suspension.",
        "Never pay a token, deposit or fee before visiting the home and checking the papers.",
      ],
    },
    {
      heading: "Liability",
      body: [
        "Listings are provided by their owners and agents. To the extent the law allows, Nivas is not liable for the accuracy of a listing or for any transaction between users.",
      ],
    },
    {
      heading: "Changes and law",
      body: [
        "We may update these terms and will show the date of the latest change on this page. These terms are governed by the laws of India.",
      ],
    },
    {
      heading: "Questions about these terms",
      body: [{ before: "Write to", mailbox: "support", after: "." }],
    },
  ],
};

export const LISTING_POLICY: LegalDocument = {
  path: "/listing-policy",
  title: "Listing policy",
  description:
    "What may be listed on Nivas, what is not allowed, how listings are checked and what happens when one is reported.",
  updated: UPDATED,
  draft: true,
  intro:
    "Listings on Nivas are published straight away and checked automatically and after reports. This policy says what every listing must meet.",
  sections: [
    {
      heading: "Every listing must",
      body: [
        {
          list: [
            "Be a real home that is available now or on the date given.",
            "Show the real price, deposit and maintenance, with no hidden charges.",
            "Use photos of that home, without phone numbers, watermarks of other sites or misleading edits.",
            "Say truthfully whether it is listed by the owner or an agent; agents must give their RERA registration where the state requires it.",
          ],
        },
      ],
    },
    {
      heading: "Not allowed",
      body: [
        {
          list: [
            "Duplicate listings of the same home.",
            "Asking for money before a visit, or any fee for viewing.",
            "Discrimination on grounds of religion, caste, gender or similar in who may rent or buy.",
            "Phone numbers, emails or links in the description or photos.",
          ],
        },
      ],
    },
    {
      heading: "Checks and reports",
      body: [
        "Automated checks hold back listings that look duplicated, mispriced or unsafe. Anyone can report a listing; a listing reported by several verified users is hidden until our team reviews it, usually within 24 hours.",
        "We may edit, hide or remove a listing that breaks this policy and suspend accounts that repeatedly do.",
      ],
    },
  ],
};

export const REFUNDS: LegalDocument = {
  path: "/refunds",
  title: "Refunds and cancellations",
  description:
    "When a paid plan or promotion on Nivas can be cancelled, and how and when refunds are made.",
  updated: UPDATED,
  draft: true,
  intro:
    "Listing a home on Nivas is free. This page applies to paid plans and promotions, when they are offered.",
  sections: [
    {
      heading: "Before it starts",
      body: [
        "A plan or promotion starts when your payment is confirmed. If it cannot be delivered, for example because the last slot was taken while you paid, you get a full refund automatically.",
      ],
    },
    {
      heading: "After it starts",
      body: [
        "Plans and promotions run for the period bought and are not refundable once started, except where the law requires or where Nivas fails to deliver what was bought.",
        "If we remove a promoted listing for breaking the listing policy, the promotion ends without a refund.",
      ],
    },
    {
      heading: "How refunds are paid",
      body: [
        "Refunds go back to the way you paid, normally within 5–7 working days of approval; your bank may take longer to show it.",
        {
          before: "To ask about a payment or refund, write to",
          mailbox: "support",
          after: " with your order number.",
        },
      ],
    },
  ],
};

export const COOKIES: LegalDocument = {
  path: "/cookies",
  title: "Cookie policy",
  description:
    "The cookies and storage Nivas uses, which are needed for the site to work, and how to allow or refuse analytics.",
  updated: UPDATED,
  draft: true,
  intro:
    "Nivas uses a small number of cookies and browser storage items. Analytics cookies are set only if you allow them.",
  sections: [
    {
      heading: "Needed for the site to work",
      body: [
        {
          list: [
            "Your sign-in session, so you stay signed in.",
            "Your cookie choice, so we don't ask again on every page.",
            "Short-lived items that let a flow continue, such as returning to a listing after you sign in.",
          ],
        },
      ],
    },
    {
      heading: "Analytics (only with your consent)",
      body: [
        "Google Analytics cookies help us see which pages and features are used. They never receive your name, email, phone number, search text or the details of an enquiry.",
        "You can change your choice at any time from Cookie settings at the foot of every page.",
      ],
    },
    {
      heading: "No advertising cookies",
      body: ["Nivas does not use advertising or cross-site tracking cookies."],
    },
  ],
};

export const GRIEVANCE: LegalDocument = {
  path: "/grievance",
  title: "Grievance redressal",
  description:
    "How to raise a complaint about Nivas or a listing, who our Grievance Officer is, and how quickly we respond.",
  updated: UPDATED,
  draft: true,
  intro:
    "If you have a complaint about content on Nivas, a listing, or how we handle your data, our Grievance Officer will deal with it under the Information Technology (Intermediary Guidelines and Digital Media Ethics Code) Rules, 2021.",
  sections: [
    {
      heading: "Grievance Officer",
      body: [
        "{grievanceOfficer}, {grievanceDesignation}",
        "{legalName}",
        "{registeredOffice}",
        "Phone: {grievancePhone}",
        { before: "Email:", mailbox: "grievance" },
      ],
    },
    {
      heading: "How we respond",
      body: [
        `We acknowledge every complaint within ${COMPANY.acknowledgeHours} hours and resolve it within ${COMPANY.resolveDays} days of receiving it.`,
        "Complaints about content that is unlawful or harmful, or that shows a person without consent, are acted on faster, as the rules require.",
      ],
    },
    {
      heading: "What to include",
      body: [
        {
          list: [
            "The link to the listing or page concerned.",
            "What is wrong, and any evidence.",
            "How to reach you.",
          ],
        },
        "For a problem with one listing you can also use Report this listing on its page.",
      ],
    },
  ],
};

export const CONTACT: LegalDocument = {
  path: "/contact",
  title: "Contact us",
  description:
    "How to reach Nivas for help with your account, a listing, a payment or a complaint.",
  updated: UPDATED,
  draft: true,
  intro: "We read every message. The quickest way to reach the right person is below.",
  sections: [
    {
      heading: "Help with your account or a listing",
      body: [{ before: "Write to", mailbox: "support", after: "." }],
    },
    {
      heading: "A problem with a listing",
      body: [
        "Use Report this listing on the listing's page. Our team reviews reports within 24 hours.",
      ],
    },
    {
      heading: "Privacy and complaints",
      body: [
        { before: "For your data, write to", mailbox: "privacy", after: "." },
        {
          before: "For a formal complaint, write to our Grievance Officer at",
          mailbox: "grievance",
          after: ".",
        },
      ],
    },
    {
      heading: "Post",
      body: ["{legalName}", "{registeredOffice}"],
    },
  ],
};

export const ABOUT: LegalDocument = {
  path: "/about",
  title: "About Nivas",
  description:
    "Nivas is a free place to find homes to rent or buy across India and to list a home, directly from owners and agents.",
  updated: UPDATED,
  draft: true,
  intro:
    "Nivas helps people find a home to rent or buy, and helps owners and agents reach them, without anyone having to pay to list.",
  sections: [
    {
      heading: "What we believe",
      body: [
        {
          list: [
            "Listing a home should be free.",
            "Seekers should see real prices and real photos, and know whether they are talking to the owner or an agent.",
            "Phone numbers should not be scraped: a seller's number is shown only to a signed-in person with a verified mobile number.",
          ],
        },
      ],
    },
    {
      heading: "How Nivas makes money",
      body: [
        "Sellers can pay to promote a listing. Promoted homes are always labelled Promoted, appear only on searches they match, and never change the order of the other results.",
      ],
    },
  ],
};

/** Every legal and company page, in footer order. */
export const LEGAL_DOCUMENTS: readonly LegalDocument[] = [
  ABOUT,
  CONTACT,
  TERMS,
  PRIVACY,
  COOKIES,
  LISTING_POLICY,
  REFUNDS,
  GRIEVANCE,
];

/** A document with its text as a page shows it. */
export interface FilledLegalDocument extends Omit<LegalDocument, "sections"> {
  sections: { heading: string; body: FilledLegalBlock[] }[];
}

const FIELD_TOKEN =
  /\{(legalName|registeredOffice|grievanceOfficer|grievanceDesignation|grievancePhone)\}/g;

function fillText(text: string, config: LegalConfig): string {
  return text.replace(FIELD_TOKEN, (_, field: LegalField) => config[field]);
}

/** True when the document names a company value or a mailbox, so its page reads the config. */
export function needsLegalConfig(doc: LegalDocument): boolean {
  const texts = [doc.intro];
  for (const section of doc.sections) {
    for (const block of section.body) {
      if (typeof block === "string") texts.push(block);
      else if ("list" in block) texts.push(...block.list);
      else return true;
    }
  }
  return texts.some((text) => new RegExp(FIELD_TOKEN.source).test(text));
}

/**
 * Fills the company values and mailboxes into a document, for one request. A
 * document that needs them can't be shown without the config, so a page can
 * never publish a token or a stale value.
 */
export function fillLegalDocument(doc: LegalDocument, config?: LegalConfig): FilledLegalDocument {
  if (!config) {
    if (needsLegalConfig(doc)) throw new Error(`${doc.path} needs the legal config (legalConfig())`);
    return doc as FilledLegalDocument;
  }
  return {
    ...doc,
    intro: fillText(doc.intro, config),
    sections: doc.sections.map((section) => ({
      heading: section.heading,
      body: section.body.map((block): FilledLegalBlock => {
        if (typeof block === "string") return fillText(block, config);
        if ("list" in block) return { list: block.list.map((item) => fillText(item, config)) };
        return {
          before: fillText(block.before, config),
          email: mailbox(block.mailbox, config),
          ...(block.after === undefined ? {} : { after: fillText(block.after, config) }),
        };
      }),
    })),
  };
}

/** For the release check (DEC-09): the pages still showing the DRAFT notice. */
export function draftLegalPages(): string[] {
  return LEGAL_DOCUMENTS.filter((doc) => doc.draft).map((doc) => doc.path);
}
