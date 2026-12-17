"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { track } from "@/lib/analytics";
import { ApiError } from "@/lib/api/client";
import { authApi } from "@/lib/api/endpoints";
import type { UserResponse } from "@/lib/api/types";
import { indianMobileE164, MOBILE_PLACEHOLDER, verifyPhoneMessage } from "@/lib/contact-reveal";

/**
 * Verify the signed-in account's mobile number in place (§3.7
 * `/auth/me/phone/request` and `/verify`), so "Show phone number" can go on
 * without leaving the listing. The number is never sent to analytics.
 */
export function VerifyPhone({
  initialPhone,
  onVerified,
  onCancel,
  idPrefix = "verify",
  title = "Verify your mobile number to see the seller's number",
  verifyLabel = "Verify and show number",
}: {
  initialPhone?: string | null;
  onVerified: (user: UserResponse) => void;
  onCancel?: () => void;
  /** Keeps ids unique when the card and the bar both render a form. */
  idPrefix?: string;
  /** The line above the form, and the verify button's words (the account page reuses this). */
  title?: string;
  verifyLabel?: string;
}) {
  const [phone, setPhone] = useState(() => (initialPhone ?? "").replace(/^\+91/, ""));
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function sendCode(event: React.FormEvent) {
    event.preventDefault();
    const e164 = indianMobileE164(phone);
    if (!e164) {
      setError("Enter a 10-digit mobile number.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await authApi.requestPhoneVerification(e164);
      setSentTo(e164);
      track("otp_requested", { purpose: "verify_phone" });
    } catch (caught) {
      setError(verifyPhoneMessage(caught));
      if (caught instanceof ApiError && caught.code === "sms_unavailable") {
        track("otp_requested", { purpose: "verify_phone", reason: "sms_unavailable" });
      }
    } finally {
      setBusy(false);
    }
  }

  async function verify(event: React.FormEvent) {
    event.preventDefault();
    if (!sentTo) return;
    setBusy(true);
    setError(null);
    try {
      const user = await authApi.verifyPhone(sentTo, code.trim());
      track("otp_verified", { purpose: "verify_phone" });
      onVerified(user);
    } catch (caught) {
      setError(verifyPhoneMessage(caught));
      track("otp_failed", {
        purpose: "verify_phone",
        reason: caught instanceof ApiError ? caught.code : "error",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3 rounded-md border p-3">
      <p className="text-sm font-medium">{title}</p>
      {sentTo === null ? (
        <form onSubmit={sendCode} className="space-y-2">
          <Label htmlFor={`${idPrefix}-phone`}>Your mobile number</Label>
          <div className="flex items-stretch">
            <span className="inline-flex items-center rounded-l-md border border-r-0 bg-muted px-3 text-sm">
              +91
            </span>
            <Input
              id={`${idPrefix}-phone`}
              inputMode="numeric"
              autoComplete="tel-national"
              placeholder={MOBILE_PLACEHOLDER}
              className="rounded-l-none"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              required
            />
          </div>
          <Button type="submit" className="h-11 w-full" disabled={busy}>
            {busy ? "Sending…" : "Send code"}
          </Button>
        </form>
      ) : (
        <form onSubmit={verify} className="space-y-2">
          <Label htmlFor={`${idPrefix}-code`}>Code sent by SMS</Label>
          <Input
            id={`${idPrefix}-code`}
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{4,8}"
            maxLength={8}
            value={code}
            onChange={(event) => setCode(event.target.value)}
            required
          />
          <Button type="submit" className="h-11 w-full" disabled={busy}>
            {busy ? "Checking…" : verifyLabel}
          </Button>
          <button
            type="button"
            className="text-xs underline underline-offset-4"
            onClick={() => {
              setSentTo(null);
              setCode("");
            }}
          >
            Use a different number
          </button>
        </form>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {onCancel && (
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          Cancel
        </Button>
      )}
    </div>
  );
}
