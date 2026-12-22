"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { identify, resetIdentity, track } from "@/lib/analytics";
import {
  SESSION_EXPIRED,
  SESSION_EXPIRED_MESSAGE,
  setSessionExpiredHandler,
  tokenStore,
} from "@/lib/api/client";
import { authApi } from "@/lib/api/endpoints";
import type { OtpVerifyRequest, RegisterRequest, UserResponse } from "@/lib/api/types";
import { clearRecentSearches } from "@/lib/recent-searches";

interface AuthState {
  user: UserResponse | null;
  /** True until the initial token check completes; guards against a login/content flash. */
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  /** Phone sign-in; creates the account on a number's first successful code. */
  /** Resolves true when this code created the account (a sign-up). */
  loginWithOtp: (body: OtpVerifyRequest) => Promise<boolean>;
  register: (body: RegisterRequest) => Promise<void>;
  logout: () => Promise<void>;
  /** Replaces the signed-in account after the API changed it (phone verified, profile saved). */
  updateUser: (user: UserResponse) => void;
  isOwner: boolean;
}

const AuthContext = createContext<AuthState | null>(null);

/**
 * Phone sign-in creates the account on a number's first correct code, and the
 * request step deliberately answers the same for new and known numbers. The
 * account's creation time is what tells a sign-up from a sign-in.
 */
const NEW_ACCOUNT_WINDOW_MS = 2 * 60 * 1000;

export function isNewAccount(user: UserResponse, now = Date.now()): boolean {
  if (!user.createdAt) return false;
  const created = Date.parse(user.createdAt);
  return Number.isFinite(created) && now - created < NEW_ACCOUNT_WINDOW_MS;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  /**
   * Rehydrate from the stored token on mount.
   *
   * The token is not decoded client-side; the API is asked who it belongs to.
   * Trusting a locally-decoded JWT would mean a user who edits localStorage can
   * change what the UI thinks their role is — harmless for the API, which
   * re-verifies everything, but it would show them buttons that only 403.
   */
  useEffect(() => {
    let cancelled = false;

    async function restore() {
      if (!tokenStore.getAccessToken()) {
        setLoading(false);
        return;
      }
      try {
        const me = await authApi.me();
        if (!cancelled) {
          setUser(me);
          identify(me);
        }
      } catch {
        tokenStore.clear();
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void restore();
    return () => {
      cancelled = true;
    };
  }, []);

  // The API client cannot import this context, so it hands back a callback.
  useEffect(() => {
    setSessionExpiredHandler(() => {
      setUser(null);
      resetIdentity();
      tokenStore.clear();
      // The next person at this computer may be someone else.
      clearRecentSearches();
      // One toast however many requests found the session dead.
      toast.error(SESSION_EXPIRED_MESSAGE, { id: SESSION_EXPIRED });
    });
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const tokens = await authApi.login(email, password);
    tokenStore.save(tokens);
    setUser(tokens.user);
    identify(tokens.user, "email");
    track("login", { method: "email" });
  }, []);

  const loginWithOtp = useCallback(async (body: OtpVerifyRequest) => {
    const tokens = await authApi.verifyOtp(body);
    tokenStore.save(tokens);
    setUser(tokens.user);
    identify(tokens.user, "phone_otp");
    const created = isNewAccount(tokens.user);
    if (created) {
      track("sign_up", { method: "phone_otp", user_role: tokens.user.role });
    } else {
      track("login", { method: "phone_otp" });
    }
    return created;
  }, []);

  const register = useCallback(async (body: RegisterRequest) => {
    const tokens = await authApi.register(body);
    tokenStore.save(tokens);
    setUser(tokens.user);
    identify(tokens.user, "email");
    track("sign_up", { method: "email", user_role: tokens.user.role });
  }, []);

  const logout = useCallback(async () => {
    const refreshToken = tokenStore.getRefreshToken();
    // Clear locally first: the user asked to sign out, and that should happen
    // whether or not the revoke call reaches the server.
    tokenStore.clear();
    // Deleting the account signs out through here too.
    clearRecentSearches();
    setUser(null);
    track("logout", {});
    resetIdentity();

    if (refreshToken) {
      try {
        await authApi.logout(refreshToken);
      } catch {
        // Already invalid server-side, which is the desired end state anyway.
      }
    }
    router.push("/");
  }, [router]);

  const updateUser = useCallback((next: UserResponse) => {
    // Only the account that is signed in can be updated: a late response for
    // an account that has since signed out must not sign it back in.
    setUser((current) => (current && current.id === next.id ? next : current));
  }, []);

  const value = useMemo<AuthState>(
    () => ({
      user,
      loading,
      login,
      loginWithOtp,
      register,
      logout,
      updateUser,
      isOwner: user?.role === "OWNER" || user?.role === "AGENT" || user?.role === "ADMIN",
    }),
    [user, loading, login, loginWithOtp, register, logout, updateUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used inside <AuthProvider>");
  }
  return context;
}
