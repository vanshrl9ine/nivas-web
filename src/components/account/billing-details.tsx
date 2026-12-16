"use client";

import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  EMPTY_BILLING,
  GST_STATES,
  gstStateName,
  gstinProblem,
  gstinStateCode,
} from "@/lib/account";
import { track } from "@/lib/analytics";
import { ApiError } from "@/lib/api/client";
import { billingApi } from "@/lib/api/endpoints";
import type { BillingDetails } from "@/lib/api/types";
import { useAsync } from "@/lib/use-async";

import { FieldError } from "./account-section";

/**
 * The name, GSTIN and address printed on tax invoices (F-33). A buyer with a
 * GSTIN gets a B2B invoice and can claim the input tax; the State comes from
 * the GSTIN when one is given.
 */
export function BillingDetailsForm() {
  const { data, loading, error } = useAsync(() => billingApi.billingDetails(), []);
  if (loading && data === null) return <Skeleton className="h-64 w-full" />;
  if (error) {
    return <p className="text-sm text-muted-foreground">Billing details could not be loaded.</p>;
  }
  // Keyed so the form starts from what the server has once it has answered.
  return <BillingForm key={data ? "saved" : "empty"} saved={data ?? null} />;
}

function BillingForm({ saved }: { saved: BillingDetails | null }) {
  const [draft, setDraft] = useState<BillingDetails>(saved ?? EMPTY_BILLING);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  function set<K extends keyof BillingDetails>(key: K, value: BillingDetails[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
    setErrors((current) => {
      if (!(key in current)) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    const gstin = draft.gstin?.trim().toUpperCase() || null;
    const problem = gstinProblem(gstin);
    if (problem) {
      setErrors({ gstin: problem });
      return;
    }
    if (!gstinStateCode(gstin) && !draft.stateCode) {
      setErrors({ stateCode: "Choose the State of your billing address." });
      return;
    }
    setSaving(true);
    setErrors({});
    try {
      const result = await billingApi.saveBillingDetails({
        ...draft,
        legalName: draft.legalName.trim(),
        gstin,
        addressLine1: draft.addressLine1.trim(),
        addressLine2: draft.addressLine2?.trim() || null,
        city: draft.city.trim(),
        stateCode: gstinStateCode(gstin) ?? draft.stateCode,
        pincode: draft.pincode.trim(),
      });
      setDraft(result);
      track("billing_details_saved", {});
      toast.success("Billing details saved. Your next invoice uses them.");
    } catch (caught) {
      if (caught instanceof ApiError && caught.isSessionExpired) return;
      if (caught instanceof ApiError && caught.code === "invalid_gstin") {
        setErrors({ gstin: caught.userMessage });
      } else if (caught instanceof ApiError && caught.fieldErrors.length > 0) {
        setErrors(
          Object.fromEntries(caught.fieldErrors.map((field) => [field.field, field.message])),
        );
      } else {
        toast.error(
          caught instanceof ApiError ? caught.userMessage : "Could not save billing details",
        );
      }
    } finally {
      setSaving(false);
    }
  }

  const field = (
    key: keyof BillingDetails,
    label: string,
    props: React.ComponentProps<typeof Input> = {},
  ) => (
    <div className="space-y-2">
      <Label htmlFor={`billing-${key}`}>{label}</Label>
      <Input
        id={`billing-${key}`}
        value={(draft[key] as string | null) ?? ""}
        onChange={(event) => set(key, event.target.value)}
        aria-invalid={errors[key] ? true : undefined}
        aria-describedby={errors[key] ? `${key}-error` : undefined}
        {...props}
      />
      <FieldError field={key} errors={errors} />
    </div>
  );

  return (
    <form onSubmit={save} className="grid gap-4 sm:grid-cols-2" aria-label="Billing details">
      <div className="sm:col-span-2">
        {field("legalName", "Name on the invoice", {
          required: true,
          maxLength: 200,
          autoComplete: "organization",
        })}
      </div>
      <div className="space-y-2 sm:col-span-2">
        <Label htmlFor="billing-gstin">GSTIN (optional)</Label>
        <Input
          id="billing-gstin"
          maxLength={15}
          autoComplete="off"
          className="uppercase"
          value={draft.gstin ?? ""}
          onChange={(event) => set("gstin", event.target.value.toUpperCase())}
          onBlur={(event) => {
            const problem = gstinProblem(event.target.value);
            if (problem) setErrors((current) => ({ ...current, gstin: problem }));
          }}
          aria-invalid={errors.gstin ? true : undefined}
          aria-describedby={errors.gstin ? "gstin-error" : "billing-gstin-hint"}
        />
        {errors.gstin ? (
          <FieldError field="gstin" errors={errors} />
        ) : (
          <p id="billing-gstin-hint" className="text-xs text-muted-foreground">
            15 characters, e.g. 29ABCDE1234F1ZW. Leave it blank if you are not GST-registered.
          </p>
        )}
      </div>
      <div className="sm:col-span-2">
        {field("addressLine1", "Address", {
          required: true,
          maxLength: 200,
          autoComplete: "address-line1",
        })}
      </div>
      <div className="sm:col-span-2">
        {field("addressLine2", "Address line 2 (optional)", {
          maxLength: 200,
          autoComplete: "address-line2",
        })}
      </div>
      {field("city", "City", { required: true, maxLength: 100, autoComplete: "address-level2" })}
      <StateField
        gstinState={gstinStateCode(draft.gstin && !gstinProblem(draft.gstin) ? draft.gstin : null)}
        value={draft.stateCode}
        onChange={(code) => set("stateCode", code)}
        errors={errors}
      />
      {field("pincode", "Pincode", {
        required: true,
        inputMode: "numeric",
        maxLength: 6,
        pattern: "[1-9][0-9]{5}",
        autoComplete: "postal-code",
      })}
      <div className="sm:col-span-2">
        <Button type="submit" disabled={saving}>
          {saving ? "Saving…" : "Save billing details"}
        </Button>
      </div>
    </form>
  );
}

/** The State, for the place of supply; fixed by the GSTIN when one is given. */
function StateField({
  gstinState,
  value,
  onChange,
  errors,
}: {
  gstinState: string | null;
  value: string;
  onChange: (code: string) => void;
  errors: Record<string, string>;
}) {
  if (gstinState) {
    return (
      <div className="space-y-2">
        <p className="text-sm font-medium">State</p>
        <p className="text-sm">
          {gstStateName(gstinState)}{" "}
          <span className="text-xs text-muted-foreground">(from your GSTIN)</span>
        </p>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <Label htmlFor="billing-stateCode">State</Label>
      <Select value={value || undefined} onValueChange={onChange}>
        <SelectTrigger
          id="billing-stateCode"
          className="w-full"
          aria-invalid={errors.stateCode ? true : undefined}
          aria-describedby={errors.stateCode ? "stateCode-error" : undefined}
        >
          <SelectValue placeholder="Choose a State" />
        </SelectTrigger>
        <SelectContent>
          {GST_STATES.map((state) => (
            <SelectItem key={state.code} value={state.code}>
              {state.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <FieldError field="stateCode" errors={errors} />
    </div>
  );
}
