"use client";

import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { track } from "@/lib/analytics";
import { ApiError } from "@/lib/api/client";
import { authApi } from "@/lib/api/endpoints";
import type { UserResponse } from "@/lib/api/types";
import { useAuth } from "@/lib/auth-context";

import { AccountSection } from "./account-section";
import { CurrentPasswordField, hasPassword, PhoneReauth } from "./reauth";

const MIN_PASSWORD = 10;

/** Set or change the password, and sign out everywhere (F-31). */
export function SecuritySection({ user }: { user: UserResponse }) {
  const { updateUser, logout } = useAuth();
  const withPassword = hasPassword(user);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [phoneConfirmed, setPhoneConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<{ current?: string; next?: string }>({});
  const [signingOut, setSigningOut] = useState(false);

  async function savePassword(event: React.FormEvent) {
    event.preventDefault();
    if (next.length < MIN_PASSWORD) {
      setErrors({ next: `Use at least ${MIN_PASSWORD} characters.` });
      return;
    }
    setSaving(true);
    setErrors({});
    try {
      await authApi.changePassword({
        newPassword: next,
        ...(withPassword ? { currentPassword: current } : {}),
      });
      track("password_changed", {});
      toast.success(
        withPassword
          ? "Password changed. Other devices have been signed out."
          : "Password set. You can now sign in with your email and password too.",
      );
      setCurrent("");
      setNext("");
      if (!withPassword) updateUser({ ...user, hasPassword: true });
    } catch (caught) {
      if (caught instanceof ApiError && caught.isSessionExpired) return;
      if (caught instanceof ApiError && caught.code === "reauth_required") {
        if (withPassword) setErrors({ current: "That isn't your current password." });
        else {
          setPhoneConfirmed(false);
          setErrors({ next: "Confirm it's you with a code first, then save again." });
        }
      } else if (caught instanceof ApiError && caught.code === "weak_password") {
        setErrors({ next: caught.userMessage });
      } else {
        toast.error(
          caught instanceof ApiError ? caught.userMessage : "Could not save the password",
        );
      }
    } finally {
      setSaving(false);
    }
  }

  async function signOutEverywhere() {
    setSigningOut(true);
    try {
      await authApi.logoutEverywhere();
      toast.success("Signed out on every device");
      await logout();
    } catch (caught) {
      if (!(caught instanceof ApiError && caught.isSessionExpired)) {
        toast.error(caught instanceof ApiError ? caught.userMessage : "Could not sign out");
      }
      setSigningOut(false);
    }
  }

  const ready = withPassword ? current.length > 0 : phoneConfirmed;

  return (
    <AccountSection
      id="security"
      title="Password and sign-in"
      description={
        withPassword
          ? "Changing your password signs you out on your other devices."
          : "You sign in with a code to your phone. Add a password to sign in with your email too."
      }
    >
      <div className="space-y-6">
        {!withPassword && user.phone && (
          <PhoneReauth
            user={user}
            idPrefix="password-reauth"
            confirmed={phoneConfirmed}
            onConfirmed={(updated) => {
              updateUser(updated);
              setPhoneConfirmed(true);
            }}
          />
        )}
        <form onSubmit={savePassword} className="space-y-4">
          {withPassword && (
            <CurrentPasswordField
              idPrefix="password"
              value={current}
              onChange={setCurrent}
              error={errors.current}
            />
          )}
          <div className="space-y-2">
            <Label htmlFor="password-new">{withPassword ? "New password" : "Password"}</Label>
            <Input
              id="password-new"
              type="password"
              required
              minLength={MIN_PASSWORD}
              autoComplete="new-password"
              value={next}
              onChange={(event) => setNext(event.target.value)}
              aria-invalid={errors.next ? true : undefined}
              aria-describedby="password-new-help"
            />
            <p
              id="password-new-help"
              className={errors.next ? "text-xs text-destructive" : "text-xs text-muted-foreground"}
            >
              {errors.next ??
                `At least ${MIN_PASSWORD} characters. A short phrase is easy to remember.`}
            </p>
          </div>
          <Button type="submit" disabled={saving || !ready}>
            {saving ? "Saving…" : withPassword ? "Change password" : "Set password"}
          </Button>
        </form>

        <Separator />

        <div className="space-y-2">
          <p className="text-sm">
            Lost a phone, or signed in on a shared computer? Sign out everywhere, this device
            included.
          </p>
          <Button variant="outline" onClick={() => void signOutEverywhere()} disabled={signingOut}>
            {signingOut ? "Signing out…" : "Sign out of all devices"}
          </Button>
        </div>
      </div>
    </AccountSection>
  );
}
