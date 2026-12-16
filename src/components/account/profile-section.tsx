"use client";

import { useState } from "react";
import { toast } from "sonner";

import { ChoiceGroup } from "@/components/listing-form/choice-group";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { track } from "@/lib/analytics";
import { ApiError } from "@/lib/api/client";
import { authApi } from "@/lib/api/endpoints";
import type { SellerType, UserResponse } from "@/lib/api/types";
import { useAuth } from "@/lib/auth-context";

import { AccountSection, FieldError } from "./account-section";

interface Draft {
  fullName: string;
  sellerType: SellerType;
  agencyName: string;
  agentReraNumber: string;
  agentReraState: string;
}

function draftFrom(user: UserResponse): Draft {
  return {
    fullName: user.fullName ?? "",
    sellerType: user.sellerType ?? "OWNER",
    agencyName: user.agencyName ?? "",
    agentReraNumber: user.agentReraNumber ?? "",
    agentReraState: user.agentReraState ?? "",
  };
}

/** Name, and for sellers whether they are an owner or an agent, with the agent's registration (F-30). */
export function ProfileSection({ user }: { user: UserResponse }) {
  const { updateUser } = useAuth();
  const [draft, setDraft] = useState<Draft>(() => draftFrom(user));
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const isSeller = user.role === "OWNER" || user.role === "AGENT";
  const agent = isSeller && draft.sellerType === "AGENT";

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setErrors({});
    try {
      const saved = await authApi.updateProfile({
        fullName: draft.fullName.trim(),
        ...(isSeller
          ? {
              sellerType: draft.sellerType,
              agencyName: agent ? draft.agencyName.trim() || null : null,
              agentReraNumber: agent ? draft.agentReraNumber.trim() || null : null,
              agentReraState: agent ? draft.agentReraState.trim().toUpperCase() || null : null,
            }
          : {}),
      });
      updateUser(saved);
      track("profile_updated", { section: "profile" });
      toast.success("Profile saved");
    } catch (caught) {
      if (caught instanceof ApiError && caught.code === "invalid_rera_number") {
        setErrors({
          agentReraNumber: "Check the RERA registration number against your certificate.",
        });
      } else if (caught instanceof ApiError && caught.fieldErrors.length > 0) {
        setErrors(
          Object.fromEntries(caught.fieldErrors.map((error) => [error.field, error.message])),
        );
      } else if (!(caught instanceof ApiError && caught.isSessionExpired)) {
        toast.error(
          caught instanceof ApiError ? caught.userMessage : "Could not save your profile",
        );
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <AccountSection id="profile" title="Profile">
      <form onSubmit={save} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="account-name">Name</Label>
          <Input
            id="account-name"
            required
            maxLength={120}
            autoComplete="name"
            value={draft.fullName}
            onChange={(event) => setDraft({ ...draft, fullName: event.target.value })}
            aria-invalid={errors.fullName ? true : undefined}
            aria-describedby={errors.fullName ? "fullName-error" : undefined}
          />
          <FieldError field="fullName" errors={errors} />
        </div>

        {isSeller && (
          <ChoiceGroup
            name="sellerType"
            legend="You list homes as"
            value={draft.sellerType}
            onChange={(sellerType) => setDraft({ ...draft, sellerType })}
            options={[
              { value: "OWNER", label: "An owner", hint: "Homes you or your family own." },
              {
                value: "AGENT",
                label: "An agent",
                hint: "Homes you list for others. Seekers see your agency and RERA number.",
              },
            ]}
          />
        )}

        {agent && (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="account-agency">Agency name</Label>
              <Input
                id="account-agency"
                maxLength={120}
                autoComplete="organization"
                value={draft.agencyName}
                onChange={(event) => setDraft({ ...draft, agencyName: event.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="account-rera-number">RERA agent registration number</Label>
              <Input
                id="account-rera-number"
                maxLength={50}
                autoComplete="off"
                value={draft.agentReraNumber}
                onChange={(event) => setDraft({ ...draft, agentReraNumber: event.target.value })}
                aria-invalid={errors.agentReraNumber ? true : undefined}
                aria-describedby={errors.agentReraNumber ? "agentReraNumber-error" : undefined}
              />
              <FieldError field="agentReraNumber" errors={errors} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="account-rera-state">RERA state</Label>
              <Input
                id="account-rera-state"
                maxLength={2}
                placeholder="KA"
                autoComplete="off"
                value={draft.agentReraState}
                onChange={(event) => setDraft({ ...draft, agentReraState: event.target.value })}
              />
              <p className="text-xs text-muted-foreground">Two letters, e.g. KA or MH.</p>
            </div>
          </div>
        )}

        <Button type="submit" disabled={saving}>
          {saving ? "Saving…" : "Save profile"}
        </Button>
      </form>
    </AccountSection>
  );
}
