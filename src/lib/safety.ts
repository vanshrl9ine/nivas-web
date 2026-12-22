/**
 * The safety page (F-29). Plain advice, not a legal document, so it needs no
 * approval and is never marked as a draft; it shares the legal pages' layout.
 */
import type { LegalDocument } from "@/lib/legal/documents";

export const SAFETY: LegalDocument = {
  path: "/safety",
  title: "Safety tips for renting and buying",
  description:
    "How to avoid token-advance scams, what to check before you pay, and how owners can let safely. Practical safety advice from Nivas.",
  updated: "2026-12-16",
  intro:
    "Most people you meet through Nivas are genuine. A few are not, and the commonest trick is asking for money before you have seen the home. These checks take minutes and protect you from almost every scam we hear about.",
  sections: [
    {
      heading: "If you are renting or buying",
      body: [
        {
          list: [
            "Never pay a token, booking amount or deposit before you have visited the home and read the agreement.",
            "Meet the owner or agent in person, at the home. Be wary of anyone who says they are abroad, posted elsewhere or in the armed forces and will courier the keys.",
            "Ask to see proof of ownership, such as the sale deed or a recent property tax receipt, and check that the name matches the person you are dealing with.",
            "For a home under construction, check the project's RERA registration on your state's RERA website before you pay anything.",
            "Pay by bank transfer or cheque to the owner's own account, and get a receipt. Avoid cash and payments to third parties.",
            "Nivas never asks you to pay a seller through us, and never asks for a code sent to your phone.",
          ],
        },
      ],
    },
    {
      heading: "If you are an owner letting or selling",
      body: [
        {
          list: [
            "Get your tenant's police verification done; most cities let you apply online.",
            "Use a written rent agreement and register it as your state requires.",
            "Never share a one-time code (OTP) sent to your phone, whoever asks and whatever reason they give.",
            "Keep your exact address private until you have spoken to the person. Your listing can show only the locality until someone views your number.",
          ],
        },
      ],
    },
    {
      heading: "If something feels wrong",
      body: [
        'Stop and do not pay. Use "Report this listing" on the listing page and tell us what happened; we review reports quickly and take down listings that break our rules.',
        "If you have lost money, report it to the National Cyber Crime Reporting Portal (cybercrime.gov.in) or call 1930, and tell your bank straight away.",
      ],
    },
  ],
};
