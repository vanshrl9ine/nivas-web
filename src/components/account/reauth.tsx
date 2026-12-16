"use client";

import { VerifyPhone } from "@/components/contact/verify-phone";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { UserResponse } from "@/lib/api/types";

/**
 * "Confirm it's you" before a sensitive change (F-31): the current password,
 * or for an account without one, a code to its own number (the API accepts a
 * code verified in the last 10 minutes). The password field goes inside the
 * change's form; the phone step has its own form, so it goes outside it.
 */
export function hasPassword(user: UserResponse): boolean {
  return user.hasPassword !== false;
}

export function CurrentPasswordField({
  idPrefix,
  value,
  onChange,
  error,
}: {
  idPrefix: string;
  value: string;
  onChange: (value: string) => void;
  error?: string | null;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={`${idPrefix}-current`}>Current password</Label>
      <Input
        id={`${idPrefix}-current`}
        type="password"
        required
        autoComplete="current-password"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${idPrefix}-current-error` : undefined}
      />
      {error && (
        <p id={`${idPrefix}-current-error`} className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

export function PhoneReauth({
  user,
  idPrefix,
  confirmed,
  onConfirmed,
}: {
  user: UserResponse;
  idPrefix: string;
  confirmed: boolean;
  onConfirmed: (user: UserResponse) => void;
}) {
  if (confirmed) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Thanks, that confirms it&apos;s you.
      </p>
    );
  }
  return (
    <VerifyPhone
      idPrefix={`${idPrefix}-phone`}
      initialPhone={user.phone}
      title="First, confirm it's you with a code to your number"
      verifyLabel="Confirm"
      onVerified={onConfirmed}
    />
  );
}
