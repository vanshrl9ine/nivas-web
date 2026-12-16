"use client";

import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DELETE_CONSEQUENCES, DELETE_WORD } from "@/lib/account";
import { track } from "@/lib/analytics";
import { ApiError } from "@/lib/api/client";
import { authApi } from "@/lib/api/endpoints";
import type { UserResponse } from "@/lib/api/types";
import { useAuth } from "@/lib/auth-context";

import { AccountSection } from "./account-section";
import { CurrentPasswordField, hasPassword, PhoneReauth } from "./reauth";

/** Deleting the account (F-31, DPDP): what happens, a typed confirmation, and "confirm it's you". */
export function DeleteAccountSection({ user }: { user: UserResponse }) {
  const [open, setOpen] = useState(false);
  return (
    <AccountSection id="delete" title="Delete account">
      <div className="space-y-3 text-sm">
        <p>If you delete your account:</p>
        <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
          {DELETE_CONSEQUENCES.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <Button variant="destructive" onClick={() => setOpen(true)}>
          Delete my account
        </Button>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        {open && <DeleteForm user={user} onCancel={() => setOpen(false)} />}
      </Dialog>
    </AccountSection>
  );
}

function DeleteForm({ user, onCancel }: { user: UserResponse; onCancel: () => void }) {
  const { updateUser, logout } = useAuth();
  const withPassword = hasPassword(user);
  const [typed, setTyped] = useState("");
  const [current, setCurrent] = useState("");
  const [phoneConfirmed, setPhoneConfirmed] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = typed === DELETE_WORD && (withPassword ? current.length > 0 : phoneConfirmed);

  async function remove(event: React.FormEvent) {
    event.preventDefault();
    if (!ready) return;
    setDeleting(true);
    setError(null);
    try {
      await authApi.deleteAccount({
        confirm: DELETE_WORD,
        ...(withPassword ? { currentPassword: current } : {}),
      });
      track("account_deleted", {});
      toast.success("Your account has been deleted.");
      await logout();
    } catch (caught) {
      if (caught instanceof ApiError && caught.isSessionExpired) return;
      if (caught instanceof ApiError && caught.code === "reauth_required") {
        setError(
          withPassword
            ? "That isn't your current password."
            : "Confirm it's you with a code first, then try again.",
        );
        setPhoneConfirmed(false);
      } else {
        setError(caught instanceof ApiError ? caught.userMessage : "Could not delete the account");
      }
      setDeleting(false);
    }
  }

  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Delete your account?</DialogTitle>
        <DialogDescription>
          This can&apos;t be undone. Your listings come down and you are signed out everywhere.
        </DialogDescription>
      </DialogHeader>
      {!withPassword && (
        <PhoneReauth
          user={user}
          idPrefix="delete-reauth"
          confirmed={phoneConfirmed}
          onConfirmed={(updated) => {
            updateUser(updated);
            setPhoneConfirmed(true);
          }}
        />
      )}
      <form id="delete-account-form" onSubmit={remove} className="space-y-4">
        {withPassword && (
          <CurrentPasswordField idPrefix="delete" value={current} onChange={setCurrent} />
        )}
        <div className="space-y-2">
          <Label htmlFor="delete-confirm">Type {DELETE_WORD} to confirm</Label>
          <Input
            id="delete-confirm"
            autoComplete="off"
            autoCapitalize="characters"
            value={typed}
            onChange={(event) => setTyped(event.target.value.trim())}
          />
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </form>
      <DialogFooter>
        <Button variant="outline" onClick={onCancel}>
          Keep my account
        </Button>
        <Button
          type="submit"
          form="delete-account-form"
          variant="destructive"
          disabled={!ready || deleting}
        >
          {deleting ? "Deleting…" : "Delete account"}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
