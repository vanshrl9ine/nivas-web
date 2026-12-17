"use client";

import Link from "next/link";
import { Phone } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import type { UserResponse } from "@/lib/api/types";
import { useAuth } from "@/lib/auth-context";

/** The seller nudge's headline (DEC-64 d). */
export const VERIFY_NUMBER_NUDGE = "Verify your number so buyers can call you";

/** Where a seller verifies their phone: the account page's contact section. */
export const VERIFY_NUMBER_HREF = "/account#contact";

/** Whether this account should be nudged: a seller whose phone isn't verified. */
export function needsNumberNudge(user: Pick<UserResponse, "phoneVerified"> | null): boolean {
  return user !== null && !user.phoneVerified;
}

/**
 * On the seller dashboard: buyers only see a number that is OTP-verified
 * (DEC-64), so until then every listing offers "Enquire" only. Nothing for a
 * seller whose number is verified.
 */
export function VerifyNumberNudge() {
  const { user } = useAuth();
  if (!needsNumberNudge(user)) return null;
  return (
    <Alert className="mb-6" data-verify-number-nudge>
      <Phone aria-hidden />
      <AlertTitle>{VERIFY_NUMBER_NUDGE}</AlertTitle>
      <AlertDescription>
        <p>
          Until you do, buyers see a message form on your listings but no number to call. It takes a
          minute with a code sent to your phone.
        </p>
        <Button asChild size="sm" className="mt-2">
          <Link href={VERIFY_NUMBER_HREF}>Verify your number</Link>
        </Button>
      </AlertDescription>
    </Alert>
  );
}
