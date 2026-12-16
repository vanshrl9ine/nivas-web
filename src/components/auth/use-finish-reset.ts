"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { track } from "@/lib/analytics";
import { useAuth } from "@/lib/auth-context";

/**
 * After a successful reset: the API has revoked every session (BE3-02), so
 * drop this browser's too and send the visitor to sign in with the new one.
 */
export function useFinishReset() {
  const router = useRouter();
  const { user, logout } = useAuth();
  return async () => {
    if (user) await logout().catch(() => undefined);
    track("password_changed", {});
    toast.success("Password changed. Sign in with your new password.");
    router.push("/login");
  };
}
