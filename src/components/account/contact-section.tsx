"use client";

import { useState } from "react";
import { BadgeCheck } from "lucide-react";
import { toast } from "sonner";

import { VerifyPhone } from "@/components/contact/verify-phone";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { track } from "@/lib/analytics";
import { ApiError } from "@/lib/api/client";
import { authApi } from "@/lib/api/endpoints";
import type { UserResponse } from "@/lib/api/types";
import { useAuth } from "@/lib/auth-context";
import { displayPhone } from "@/lib/my-enquiries";

import { AccountSection } from "./account-section";

/**
 * Email and mobile number (F-31). A new email is confirmed from a link sent
 * to it; a new number only changes once a code sent to that number is
 * entered.
 */
export function ContactSection({ user }: { user: UserResponse }) {
  const { updateUser } = useAuth();
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [emailSentTo, setEmailSentTo] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [changingPhone, setChangingPhone] = useState(false);

  async function sendLink(event: React.FormEvent) {
    event.preventDefault();
    const address = email.trim();
    setSending(true);
    setEmailError(null);
    try {
      await authApi.changeEmail(address);
      setEmailSentTo(address);
      setEmail("");
      track("profile_updated", { section: "email" });
    } catch (caught) {
      if (caught instanceof ApiError && caught.isSessionExpired) return;
      setEmailError(
        caught instanceof ApiError && caught.code === "email_in_use"
          ? "Another account already uses that email. Sign in with it, or use a different one."
          : caught instanceof ApiError
            ? (caught.fieldErrors[0]?.message ?? caught.userMessage)
            : "Could not send the link",
      );
    } finally {
      setSending(false);
    }
  }

  return (
    <AccountSection id="contact" title="Email and mobile number">
      <div className="space-y-6">
        <div className="space-y-3">
          <p className="text-sm">
            <span className="text-muted-foreground">Email: </span>
            {user.email ? (
              <>
                <span className="font-medium">{user.email}</span>{" "}
                {user.emailVerified ? (
                  <Verified />
                ) : (
                  <span className="text-xs text-muted-foreground">(not verified yet)</span>
                )}
              </>
            ) : (
              <span className="font-medium">none yet</span>
            )}
          </p>
          <form onSubmit={sendLink} className="space-y-2">
            <Label htmlFor="account-email">{user.email ? "Change email" : "Add an email"}</Label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                id="account-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                aria-invalid={emailError ? true : undefined}
                aria-describedby={emailError ? "account-email-error" : "account-email-hint"}
              />
              <Button type="submit" variant="outline" disabled={sending} className="shrink-0">
                {sending ? "Sending…" : "Send verification link"}
              </Button>
            </div>
            {emailError ? (
              <p id="account-email-error" role="alert" className="text-xs text-destructive">
                {emailError}
              </p>
            ) : (
              <p id="account-email-hint" className="text-xs text-muted-foreground">
                We send a link to the new address. It replaces the current one once you open it.
              </p>
            )}
            {emailSentTo && (
              <p role="status" className="text-sm">
                Check {emailSentTo} for a link from Nivas. It works for 24 hours.
              </p>
            )}
          </form>
        </div>

        <div className="space-y-3">
          <p className="text-sm">
            <span className="text-muted-foreground">Mobile: </span>
            {user.phone ? (
              <>
                <span className="font-medium">{displayPhone(user.phone)}</span>{" "}
                {user.phoneVerified ? (
                  <Verified />
                ) : (
                  <span className="text-xs text-muted-foreground">(not verified yet)</span>
                )}
              </>
            ) : (
              <span className="font-medium">none yet</span>
            )}
          </p>
          {changingPhone ? (
            <VerifyPhone
              idPrefix="account-phone"
              title={user.phone ? "Enter your new number" : "Add your mobile number"}
              verifyLabel="Verify and save number"
              onVerified={(updated) => {
                updateUser(updated);
                setChangingPhone(false);
                track("profile_updated", { section: "phone" });
                toast.success("Number saved");
              }}
              onCancel={() => setChangingPhone(false)}
            />
          ) : (
            <Button variant="outline" onClick={() => setChangingPhone(true)}>
              {user.phone ? "Change number" : "Add a number"}
            </Button>
          )}
        </div>
      </div>
    </AccountSection>
  );
}

function Verified() {
  return (
    <span className="inline-flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400">
      <BadgeCheck className="size-3.5" aria-hidden />
      Verified
    </span>
  );
}
