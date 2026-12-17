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

type PhoneMode = "verify" | "change";

/**
 * The buttons under the mobile number (PM-SELLER-03): an unverified number on
 * file gets a one-click "Verify this number" first, so the dashboard's
 * "Verify your number" nudge never lands on a "new number" form.
 */
export function phoneButtons(
  user: Pick<UserResponse, "phone" | "phoneVerified">,
): { mode: PhoneMode; label: string; primary: boolean }[] {
  if (!user.phone) return [{ mode: "change", label: "Add a number", primary: false }];
  if (user.phoneVerified) return [{ mode: "change", label: "Change number", primary: false }];
  return [
    { mode: "verify", label: "Verify this number", primary: true },
    { mode: "change", label: "Change number", primary: false },
  ];
}

/** The verify form for each mode: verifying starts from the number on file. */
export function phoneForm(
  user: Pick<UserResponse, "phone">,
  mode: PhoneMode,
): { title: string; verifyLabel: string; initialPhone: string | null; done: string } {
  if (mode === "verify" && user.phone) {
    return {
      title: "Verify your number",
      verifyLabel: "Verify number",
      initialPhone: user.phone,
      done: "Number verified",
    };
  }
  return {
    title: user.phone ? "Enter your new number" : "Add your mobile number",
    verifyLabel: "Verify and save number",
    initialPhone: null,
    done: "Number saved",
  };
}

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
  const [phoneMode, setPhoneMode] = useState<PhoneMode | null>(null);
  const form = phoneMode ? phoneForm(user, phoneMode) : null;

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
          {form ? (
            <VerifyPhone
              key={phoneMode}
              idPrefix="account-phone"
              title={form.title}
              verifyLabel={form.verifyLabel}
              initialPhone={form.initialPhone}
              onVerified={(updated) => {
                updateUser(updated);
                setPhoneMode(null);
                track("profile_updated", { section: "phone" });
                toast.success(form.done);
              }}
              onCancel={() => setPhoneMode(null)}
            />
          ) : (
            <div className="flex flex-wrap gap-2">
              {phoneButtons(user).map((button) => (
                <Button
                  key={button.mode}
                  variant={button.primary ? "default" : "outline"}
                  onClick={() => setPhoneMode(button.mode)}
                >
                  {button.label}
                </Button>
              ))}
            </div>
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
