"use client";

import { ContactSection } from "@/components/account/contact-section";
import { BillingDetailsForm } from "@/components/account/billing-details";
import { DeleteAccountSection } from "@/components/account/delete-account";
import { NotificationPreferencesTable } from "@/components/account/notification-preferences";
import { ProfileSection } from "@/components/account/profile-section";
import { SecuritySection } from "@/components/account/security-section";
import { AccountSection } from "@/components/account/account-section";
import { RequireAuth } from "@/components/require-auth";
import { useAuth } from "@/lib/auth-context";

/** The account page; `privacyEmail` is read on the server (DEC-112 a). */
export function AccountPage({ privacyEmail }: { privacyEmail: string }) {
  return (
    <RequireAuth>
      <AccountView privacyEmail={privacyEmail} />
    </RequireAuth>
  );
}

function AccountView({ privacyEmail }: { privacyEmail: string }) {
  const { user, isOwner } = useAuth();
  if (!user) return null;

  const sections = [
    { id: "profile", label: "Profile" },
    { id: "contact", label: "Email and mobile" },
    { id: "security", label: "Password" },
    ...(isOwner ? [{ id: "billing", label: "Billing details" }] : []),
    { id: "notifications", label: "Notifications" },
    { id: "data", label: "Your data" },
    { id: "delete", label: "Delete account" },
  ];

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="text-2xl font-semibold">Account</h1>
      <nav aria-label="Account sections" className="mt-3 mb-6">
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {sections.map((section) => (
            <li key={section.id}>
              <a
                href={`#${section.id}`}
                className="text-muted-foreground underline-offset-4 hover:underline"
              >
                {section.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <div className="space-y-6">
        {/* Keyed by account so a different sign-in starts from its own values. */}
        <ProfileSection key={user.id} user={user} />
        <ContactSection user={user} />
        <SecuritySection user={user} />
        {isOwner && (
          <AccountSection
            id="billing"
            title="Billing details"
            description="The name, GSTIN and address on your tax invoices."
          >
            <BillingDetailsForm />
          </AccountSection>
        )}
        <AccountSection
          id="notifications"
          title="Notifications"
          description="Choose what we send and where. Payment and security messages are always on."
        >
          <NotificationPreferencesTable phoneVerified={Boolean(user.phone && user.phoneVerified)} />
        </AccountSection>
        <AccountSection id="data" title="Your data">
          <p className="text-sm">
            To get a copy of the personal data we hold about you, email{" "}
            <a
              href={`mailto:${privacyEmail}`}
              className="font-medium underline underline-offset-4"
            >
              {privacyEmail}
            </a>{" "}
            from the address on this account. We reply within 30 days.
          </p>
        </AccountSection>
        <DeleteAccountSection user={user} />
      </div>
    </div>
  );
}
