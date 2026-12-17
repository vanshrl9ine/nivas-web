"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { ToggleChip } from "@/components/toggle-chip";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ApiError } from "@/lib/api/client";
import {
  type CoordinateSource,
  type LocationValue,
  LocationFields,
  useCityOptions,
} from "@/components/listing-form/location/location-fields";
import {
  findCity,
  locationMethod,
  pincodeProblem,
} from "@/components/listing-form/location/location";
import { billingApi, mediaApi, propertyApi } from "@/lib/api/endpoints";
import type {
  AddressVisibility,
  Amenity,
  Facing,
  Furnishing,
  ListingType,
  MediaConfig,
  PossessionStatus,
  PropertyDetailResponse,
  PropertyType,
  PublishWarning,
  PublishWarningCode,
  TenantPreference,
  UpsertPropertyRequest,
} from "@/lib/api/types";
import {
  AMENITIES,
  FACINGS,
  FURNISHINGS,
  POSSESSION_STATUSES,
  PROPERTY_TYPES,
  TENANT_PREFERENCES,
} from "@/lib/api/types";
import { listingParams, track } from "@/lib/analytics";
import { analyticsAttribution } from "@/lib/analytics/client-id";
import { humanise } from "@/lib/format";
import {
  needsNumberNudge,
  VERIFY_NUMBER_HREF,
  VERIFY_NUMBER_NUDGE,
} from "@/components/dashboard/verify-number-nudge";
import { useAuth } from "@/lib/auth-context";
import {
  FORM_LEVEL,
  blockedChecks,
  fieldErrorSummary,
  groupFieldErrors,
} from "@/lib/listing-field-errors";
import { ChoiceGroup } from "@/components/listing-form/choice-group";
import { PriceWarningDialog } from "@/components/listing-form/price-warning-dialog";
import {
  DEFAULT_MEDIA_CONFIG,
  imagesPayload,
  linkPhoto,
  photosBlockingSave,
  photosFromListing,
  refusalMessage,
  sentRows,
  type PhotoItem,
} from "@/lib/media";
import { PhotoUploader } from "@/components/media/photo-uploader";
import { publishSteps } from "@/lib/listing-lifecycle";
import { planFullMessage, planIsFull } from "@/lib/checkout-notice";
import { paidPlansEnabled } from "@/lib/paid-plans";
import { useAsync } from "@/lib/use-async";
import { postListingSource } from "@/lib/post-listing-source";

/** Radix Select cannot hold an empty value, so "not stated" needs a stand-in. */
const NOT_STATED = "NOT_STATED";

type FormState = Omit<UpsertPropertyRequest, "amenities" | "images"> & {
  amenities: Amenity[];
  /** Pasted links and uploads, in order; the first is the cover. */
  photos: PhotoItem[];
};

const EMPTY: FormState = {
  title: "",
  description: "",
  listingType: "RENT",
  propertyType: "APARTMENT",
  price: 0,
  maintenanceMonthly: null,
  securityDeposit: null,
  priceNegotiable: false,
  availableFrom: null,
  bedrooms: 2,
  bathrooms: 2,
  balconies: 1,
  furnishing: "SEMI_FURNISHED",
  carpetAreaSqft: null,
  builtUpAreaSqft: null,
  floorNumber: null,
  totalFloors: null,
  ageYears: null,
  localityId: null,
  addressLine: "",
  city: "Bengaluru",
  state: "Karnataka",
  pincode: "",
  latitude: null,
  longitude: null,
  reraId: "",
  possessionStatus: "READY_TO_MOVE",
  tenantPreference: null,
  facing: null,
  amenities: [],
  photos: [],
};

/**
 * `readOnly`: a closed (sold, rented or archived) listing, which can't change
 * any more (PM-SELLER-11). The edit page wraps the form in a disabled
 * fieldset; the form drops its save buttons and says why.
 */
export function ListingForm({
  existing,
  readOnly = false,
}: {
  existing?: PropertyDetailResponse;
  readOnly?: boolean;
}) {
  const router = useRouter();
  const [form, setForm] = useState<FormState>(() =>
    existing ? fromExisting(existing) : EMPTY,
  );
  // Uploads or pasted links (F-13); null until the API has said which.
  const [mediaConfig, setMediaConfig] = useState<MediaConfig | null>(null);
  const cities = useCityOptions();
  const { user } = useAuth();
  // F-27: an owner's street address is theirs to share; an agent's usually is not private.
  const addressVisibility: AddressVisibility =
    form.addressVisibility ?? (user?.sellerType === "AGENT" ? "PUBLIC" : "PRIVATE");
  // The server's price warning (F-26), and whether that save was a publish.
  const [priceWarning, setPriceWarning] = useState<{
    warnings: PublishWarning[];
    publish: boolean;
  } | null>(null);
  // What set the coordinates last, for post_listing_submitted's location_method.
  const coordinatesRef = useRef<CoordinateSource>("centroid");
  const [saving, setSaving] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  // The listing this form has already created, if any. Publishing is a second
  // and third request after the create, and either can be refused (no
  // coordinates, plan full); a retry must act on that listing rather than
  // create another one.
  const createdIdRef = useRef<string | null>(null);
  // Shown once a new listing was saved but could not be published.
  const [savedDraftId, setSavedDraftId] = useState<string | null>(null);
  // The API's field errors, keyed like FormState (photos as "images.N"),
  // shown under each input until that input is edited.
  const [errors, setErrors] = useState<Record<string, string>>({});

  // A new listing starts with no photos, uploads on or off: only the
  // seller's own photos may be published (review W1-FE2-6).
  useEffect(() => {
    let active = true;
    mediaApi
      .config()
      .catch(() => DEFAULT_MEDIA_CONFIG)
      .then((config) => {
        if (active) setMediaConfig(config);
      });
    return () => {
      active = false;
    };
  }, []);

  // The top of the posting funnel: someone opened a blank listing form.
  const isNew = !existing;
  useEffect(() => {
    if (isNew) {
      const source = postListingSource(window.location.search);
      track("post_listing_start", source ? { source } : {});
    }
  }, [isNew]);

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [key]: value }));
    clearErrors(key === "photos" ? "images" : key);
  }

  /** Photo changes arrive late (uploads), so always as an update of the latest list. */
  function updatePhotos(update: (current: PhotoItem[]) => PhotoItem[]) {
    setForm((current) => ({ ...current, photos: update(current.photos) }));
    clearErrors("images");
  }

  /** Drops the errors for a field (for "images", every photo's too). */
  function clearErrors(field: string) {
    setErrors((current) => {
      const keys = Object.keys(current).filter(
        (key) => key === field || key.startsWith(`${field}.`),
      );
      if (keys.length === 0) return current;
      const next = { ...current };
      keys.forEach((key) => delete next[key]);
      return next;
    });
  }

  /** Props that tie an input to its error message, for screen readers too. */
  function errorProps(field: string) {
    return errors[field]
      ? { "aria-invalid": true, "aria-describedby": `${field}-error`, "data-field": field }
      : { "data-field": field };
  }

  /** Location edits: the fields change together (a city clears its locality). */
  function patchLocation(patch: Partial<LocationValue>) {
    setForm((current) => ({ ...current, ...patch }));
    Object.keys(patch).forEach(clearErrors);
  }

  function setFieldError(field: string, message: string | null) {
    setErrors((current) => {
      if (!message) {
        if (!(field in current)) return current;
        const next = { ...current };
        delete next[field];
        return next;
      }
      return { ...current, [field]: message };
    });
  }

  async function save(publish: boolean, confirmWarnings?: PublishWarningCode[]) {
    // "Save and publish" is not the submit button, so run the same checks the
    // browser runs for "Save as draft": required title and price, lengths.
    if (publish && !formRef.current?.reportValidity()) return;
    // The server refuses a pincode outside the city too; saying so first keeps the
    // seller on the field rather than reading a toast.
    const pincodeWrong = pincodeProblem(form.pincode, findCity(cities, form.city));
    if (pincodeWrong) {
      setFieldError("pincode", pincodeWrong);
      toast.error(pincodeWrong);
      formRef.current?.querySelector<HTMLElement>('[data-field="pincode"]')?.focus();
      return;
    }
    const photosWaiting = photosBlockingSave(form.photos);
    if (photosWaiting) {
      setErrors((current) => ({ ...current, images: photosWaiting }));
      toast.error(photosWaiting);
      return;
    }
    setSaving(true);
    const targetId = existing?.id ?? createdIdRef.current;
    try {
      const { photos, ...fields } = form;
      const payload: UpsertPropertyRequest = {
        ...fields,
        title: form.title.trim(),
        description: form.description?.trim() || null,
        addressLine: form.addressLine?.trim() || null,
        pincode: form.pincode?.trim() || null,
        reraId: form.reraId?.trim() || null,
        addressVisibility,
        ...(confirmWarnings ? { confirmWarnings } : {}),
        amenities: form.amenities,
        images: imagesPayload(photos),
      };

      const saved = targetId
        ? await propertyApi.update(targetId, payload)
        : // GA's client id for the server's listing_published, with consent only (BE1-20).
          await propertyApi.create({ ...payload, ...analyticsAttribution() });
      if (!targetId) createdIdRef.current = saved.id;

      if (publish) {
        // A draft goes live via review; an expired listing is reposted; a live
        // one needs nothing (re-sending ACTIVE would reset its expiry, which is
        // what refresh is for, and refresh is rate limited).
        const steps = publishSteps(saved.status);
        if (steps === null) {
          toast.error("Changes saved, but a closed listing cannot be published again.");
        } else {
          for (const step of steps) {
            if (step === "REPOST") {
              await propertyApi.repost(saved.id);
            } else {
              await propertyApi.changeStatus(saved.id, step);
            }
          }
          // A server that lists a new home straight away (the mock does) still
          // counts as a submission.
          const submitted = steps.length > 0 || !targetId;
          if (submitted) {
            track("post_listing_submitted", {
              ...listingParams(saved),
              address_visibility: addressVisibility === "PRIVATE" ? "private" : "public",
              location_method: locationMethod({
                manual: coordinatesRef.current === "manual",
                pin: coordinatesRef.current === "pin",
              }),
            });
          }
          toast.success(
            submitted
              ? "Published — it will show up in search within a few seconds."
              : "Changes saved — it is already live.",
            // Buyers see no number until it is verified (DEC-64 d).
            submitted && needsNumberNudge(user)
              ? {
                  description: `${VERIFY_NUMBER_NUDGE}.`,
                  duration: 10_000,
                  action: {
                    label: "Verify",
                    onClick: () => router.push(VERIFY_NUMBER_HREF),
                  },
                }
              : undefined,
          );
        }
      } else {
        toast.success(targetId ? "Changes saved" : "Draft saved");
      }

      router.push("/dashboard");
    } catch (caught) {
      // Publishing enforces completeness server-side: a price, coordinates, at
      // least one photo, and a bedroom count for residential listings.
      if (
        caught instanceof ApiError &&
        caught.code === "publish_warning" &&
        caught.warnings.length
      ) {
        caught.warnings.forEach((warning) =>
          track("publish_check_warned", { check: warning.code.toLowerCase() }),
        );
        setPriceWarning({ warnings: caught.warnings, publish });
        return;
      }
      let message = caught instanceof ApiError ? caught.userMessage : "Could not save that listing";
      if (caught instanceof ApiError && caught.fieldErrors.length > 0) {
        blockedChecks(caught.fieldErrors).forEach((check) =>
          track("publish_check_blocked", { check }),
        );
        // Every problem at once, each under its own field (publishing lists
        // all that is missing, not just the first).
        // Empty photo rows are not sent, so the API's photo indexes count
        // only the filled ones; map them back to the rows on screen.
        const rows = sentRows(form.photos);
        const grouped = Object.fromEntries(
          Object.entries(groupFieldErrors(caught.fieldErrors)).map(([key, value]) => {
            const photo = /^images\.(\d+)$/.exec(key);
            return [photo ? `images.${rows[Number(photo[1])] ?? photo[1]}` : key, value];
          }),
        );
        setErrors(grouped);
        message = fieldErrorSummary(caught.message, Object.keys(grouped).length);
        requestAnimationFrame(() => {
          formRef.current
            ?.querySelector<HTMLElement>("[aria-invalid=true]")
            ?.focus({ preventScroll: false });
        });
      }
      const newId = createdIdRef.current;
      if (!existing && newId) {
        // Saved, but not published. The form stays, with the problems marked
        // on it, and every later save updates that one listing rather than
        // creating another.
        setSavedDraftId(newId);
        toast.error(`Saved, but not published: ${message}`);
        return;
      }
      toast.error(message);
    } finally {
      setSaving(false);
    }
  }

  const isLand = form.propertyType === "PLOT";
  // Read from the prop, not form state: the status can change from the
  // lifecycle panel beside this form without the form being reset.
  const status = existing?.status ?? "DRAFT";
  const steps = publishSteps(status);
  const publishLabel = status === "EXPIRED" ? "Save and repost" : "Save and publish";
  const publishable = steps !== null && steps.length > 0;
  // PM-SELLER-05: with no live listing left on the plan, say so before the
  // seller fills the form in, and offer only the draft save.
  const plan = useAsync(
    () => (publishable ? billingApi.entitlements() : Promise.resolve(null)),
    [publishable],
  );
  const planFull = publishable && planIsFull(plan.data);

  return (
    <form
      ref={formRef}
      className="space-y-6"
      onSubmit={(event) => {
        event.preventDefault();
        if (!readOnly) void save(false);
      }}
    >
      {planFull && plan.data && (
        <Alert data-plan-full>
          <AlertTitle>Your plan is full</AlertTitle>
          <AlertDescription>
            {planFullMessage(plan.data, paidPlansEnabled())} You can still save this listing as a
            draft and publish it later.{" "}
            <Link className="underline" href="/dashboard">
              Go to your listings
            </Link>
          </AlertDescription>
        </Alert>
      )}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">The basics</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="title">Title</Label>
            <Input
              id="title"
              {...errorProps("title")}
              required
              minLength={10}
              maxLength={180}
              placeholder="Bright 2 BHK with balcony in Koramangala"
              value={form.title}
              onChange={(event) => set("title", event.target.value)}
            />
            <FieldMessage field="title" errors={errors} />
          </div>

          <div className="space-y-2">
            <Label htmlFor="listing-type">Listing type</Label>
            <Select
              disabled={readOnly}
              value={form.listingType}
              onValueChange={(value) => set("listingType", value as ListingType)}
            >
              <SelectTrigger id="listing-type" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="RENT">For rent</SelectItem>
                <SelectItem value="SALE">For sale</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="property-type">Property type</Label>
            <Select
              disabled={readOnly}
              value={form.propertyType}
              onValueChange={(value) => set("propertyType", value as PropertyType)}
            >
              <SelectTrigger id="property-type" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PROPERTY_TYPES.map((type) => (
                  <SelectItem key={type} value={type}>
                    {humanise(type)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="description">Description</Label>
            <Textarea
              id="description"
              {...errorProps("description")}
              rows={4}
              maxLength={8000}
              value={form.description ?? ""}
              onChange={(event) => set("description", event.target.value)}
            />
            <FieldMessage field="description" errors={errors} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Pricing</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor="price">
              {form.listingType === "RENT" ? "Monthly rent (₹)" : "Price (₹)"}
            </Label>
            <Input
              id="price"
              {...errorProps("price")}
              type="number"
              required
              min={1}
              value={form.price || ""}
              onChange={(event) => set("price", Number(event.target.value))}
            />
            <FieldMessage field="price" errors={errors} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="maintenance">Maintenance (₹/mo)</Label>
            <Input
              id="maintenance"
              {...errorProps("maintenanceMonthly")}
              type="number"
              min={0}
              value={form.maintenanceMonthly ?? ""}
              onChange={(event) =>
                set("maintenanceMonthly", event.target.value ? Number(event.target.value) : null)
              }
            />
            <FieldMessage field="maintenanceMonthly" errors={errors} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="deposit">Deposit (₹)</Label>
            <Input
              id="deposit"
              {...errorProps("securityDeposit")}
              type="number"
              min={0}
              value={form.securityDeposit ?? ""}
              onChange={(event) =>
                set("securityDeposit", event.target.value ? Number(event.target.value) : null)
              }
            />
            <FieldMessage field="securityDeposit" errors={errors} />
          </div>
          <label className="flex items-center gap-2 text-sm sm:col-span-3" htmlFor="negotiable">
            <Checkbox
              id="negotiable"
              checked={form.priceNegotiable}
              onCheckedChange={(checked) => set("priceNegotiable", checked === true)}
            />
            Price is negotiable
          </label>
        </CardContent>
      </Card>

      {!isLand && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Layout</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-3">
            <NumberField
              label="Bedrooms"
              field="bedrooms"
              error={errors.bedrooms}
              value={form.bedrooms}
              onChange={(value) => set("bedrooms", value)}
            />
            <NumberField
              label="Bathrooms"
              field="bathrooms"
              error={errors.bathrooms}
              value={form.bathrooms}
              onChange={(value) => set("bathrooms", value)}
            />
            <NumberField
              label="Balconies"
              field="balconies"
              error={errors.balconies}
              value={form.balconies}
              onChange={(value) => set("balconies", value)}
            />
            <NumberField
              label="Carpet area (sq.ft)"
              field="carpetAreaSqft"
              error={errors.carpetAreaSqft}
              value={form.carpetAreaSqft}
              onChange={(value) => set("carpetAreaSqft", value)}
            />
            <NumberField
              label="Built-up area (sq.ft)"
              field="builtUpAreaSqft"
              error={errors.builtUpAreaSqft}
              value={form.builtUpAreaSqft}
              onChange={(value) => set("builtUpAreaSqft", value)}
            />
            <div className="space-y-2">
              <Label htmlFor="furnishing">Furnishing</Label>
              <Select
                disabled={readOnly}
                value={form.furnishing ?? "UNFURNISHED"}
                onValueChange={(value) => set("furnishing", value as Furnishing)}
              >
                <SelectTrigger id="furnishing" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {FURNISHINGS.map((option) => (
                    <SelectItem key={option} value={option}>
                      {humanise(option)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <NumberField
              label="Floor"
              field="floorNumber"
              error={errors.floorNumber}
              value={form.floorNumber}
              onChange={(value) => set("floorNumber", value)}
            />
            <NumberField
              label="Total floors"
              field="totalFloors"
              error={errors.totalFloors}
              value={form.totalFloors}
              onChange={(value) => set("totalFloors", value)}
            />
            <NumberField
              label="Age (years)"
              field="ageYears"
              error={errors.ageYears}
              value={form.ageYears}
              onChange={(value) => set("ageYears", value)}
            />
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Availability</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="possession">Possession</Label>
            <Select
              disabled={readOnly}
              value={form.possessionStatus ?? "READY_TO_MOVE"}
              onValueChange={(value) => set("possessionStatus", value as PossessionStatus)}
            >
              <SelectTrigger id="possession" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {POSSESSION_STATUSES.map((option) => (
                  <SelectItem key={option} value={option}>
                    {humanise(option)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {(form.listingType === "SALE" || form.reraId) && (
            <div className="space-y-2">
              <Label htmlFor="rera-id">Project RERA ID</Label>
              <Input
                id="rera-id"
                {...errorProps("reraId")}
                maxLength={50}
                autoComplete="off"
                aria-describedby={errors.reraId ? "reraId-error" : "rera-id-hint"}
                value={form.reraId ?? ""}
                onChange={(event) => set("reraId", event.target.value)}
              />
              {errors.reraId ? (
                <FieldMessage field="reraId" errors={errors} />
              ) : (
                <p id="rera-id-hint" className="text-xs text-muted-foreground">
                  The project&apos;s registration number. Required for homes under construction in
                  some states.
                </p>
              )}
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="available-from">Available from</Label>
            <Input
              id="available-from"
              {...errorProps("availableFrom")}
              type="date"
              value={form.availableFrom ?? ""}
              onChange={(event) => set("availableFrom", event.target.value || null)}
            />
            <FieldMessage field="availableFrom" errors={errors} />
          </div>

          {form.listingType === "RENT" && (
            <div className="space-y-2">
              <Label htmlFor="tenant-preference">Will rent to</Label>
              <Select
                disabled={readOnly}
                value={form.tenantPreference ?? NOT_STATED}
                onValueChange={(value) =>
                  set("tenantPreference", value === NOT_STATED ? null : (value as TenantPreference))
                }
              >
                <SelectTrigger id="tenant-preference" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NOT_STATED}>Not stated</SelectItem>
                  {TENANT_PREFERENCES.map((option) => (
                    <SelectItem key={option} value={option}>
                      {option === "ANY" ? "Anyone" : humanise(option)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="facing">Facing</Label>
            <Select
              disabled={readOnly}
              value={form.facing ?? NOT_STATED}
              onValueChange={(value) =>
                set("facing", value === NOT_STATED ? null : (value as Facing))
              }
            >
              <SelectTrigger id="facing" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {/* A guessed direction is worse than none, so "not stated" stays an option. */}
                <SelectItem value={NOT_STATED}>Not stated</SelectItem>
                {FACINGS.map((option) => (
                  <SelectItem key={option} value={option}>
                    {humanise(option)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Where it is</CardTitle>
        </CardHeader>
        <CardContent>
          <LocationFields
            disabled={readOnly}
            value={form}
            cities={cities}
            errors={errors}
            onChange={patchLocation}
            onCoordinates={(source) => {
              coordinatesRef.current = source;
            }}
            onFieldError={setFieldError}
          />
          <ChoiceGroup
            className="mt-6"
            name="addressVisibility"
            legend="Who sees the exact address?"
            value={addressVisibility}
            onChange={(value) => set("addressVisibility", value)}
            options={[
              {
                value: "PRIVATE",
                label: "Only people who view my number",
                hint: "Everyone else sees the locality and city, and the map pin is approximate.",
              },
              {
                value: "PUBLIC",
                label: "Everyone",
                hint: "Usual for projects and gated societies.",
              },
            ]}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">How seekers reach you</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <ChoiceGroup
            name="contactPreference"
            legend="Your phone number"
            value={form.contactPreference ?? "PHONE_AND_ENQUIRY"}
            onChange={(value) => set("contactPreference", value)}
            options={[
              {
                value: "PHONE_AND_ENQUIRY",
                label: "Show my number to verified seekers",
                hint: "Seekers who sign in and verify their own phone can see it. Anyone can send an enquiry.",
              },
              {
                value: "ENQUIRY_ONLY",
                label: "Enquiries only",
                hint: "Your number is never shown. Seekers send an enquiry and you reply when it suits you.",
              },
            ]}
          />
          <div className="flex items-start gap-2">
            <Checkbox
              id="conquest-opt-out"
              className="mt-0.5"
              checked={form.conquestOptOut === true}
              onCheckedChange={(checked) => set("conquestOptOut", checked === true)}
              aria-describedby="conquest-opt-out-hint"
            />
            <div className="grid gap-1">
              <Label htmlFor="conquest-opt-out" className="font-normal">
                Don&apos;t show other homes&apos; ads on my listing page
              </Label>
              <p id="conquest-opt-out-hint" className="text-xs text-muted-foreground">
                Promoted homes from other sellers won&apos;t appear among the similar homes on your
                listing&apos;s page.
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Amenities</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-2">
            {AMENITIES.map((amenity) => {
              const selected = form.amenities.includes(amenity);
              return (
                <ToggleChip
                  key={amenity}
                  pressed={selected}
                  onPressedChange={() =>
                    set(
                      "amenities",
                      selected
                        ? form.amenities.filter((item) => item !== amenity)
                        : [...form.amenities, amenity],
                    )
                  }
                >
                  {humanise(amenity)}
                </ToggleChip>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Photos</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <FieldMessage field="images" errors={errors} />

          {mediaConfig === null ? (
            <Skeleton className="h-24 w-full" />
          ) : mediaConfig.enabled ? (
            <PhotoUploader
              disabled={readOnly}
              config={mediaConfig}
              photos={form.photos}
              onPhotosChange={updatePhotos}
              errors={errors}
              onUploadsDisabled={() => {
                // Switched off since the config was read: back to links,
                // keeping the photos that did finish.
                setMediaConfig({ ...mediaConfig, enabled: false });
                updatePhotos((list) =>
                  list.filter((photo) => photo.source === "link" || photo.state === "ready"),
                );
                toast.error(refusalMessage("uploads_disabled"));
              }}
            />
          ) : (
            <>
              <p className="text-xs text-muted-foreground">
                Add links to your photos. The first photo is the cover.
              </p>

              {form.photos.map((photo, index) =>
                photo.source === "link" ? (
                  <div key={photo.key} className="space-y-1">
                    <div className="flex gap-2">
                      <Input
                        {...errorProps(`images.${index}`)}
                        value={photo.url}
                        type="url"
                        aria-label={`Photo ${index + 1} URL${index === 0 ? " (cover)" : ""}`}
                        placeholder="https://…"
                        onChange={(event) => {
                          const url = event.target.value;
                          updatePhotos((list) =>
                            list.map((entry) =>
                              entry.key === photo.key ? { ...entry, url } : entry,
                            ),
                          );
                        }}
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        aria-label={`Remove photo ${index + 1}`}
                        onClick={() =>
                          updatePhotos((list) => list.filter((entry) => entry.key !== photo.key))
                        }
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                    <FieldMessage field={`images.${index}`} errors={errors} />
                    {/* The form has no caption input: a refused caption (contact
                        details, F-26) can only be removed. */}
                    {photo.caption && errors[`images.${index}`] && (
                      <Button
                        type="button"
                        variant="link"
                        size="sm"
                        className="h-auto p-0"
                        onClick={() => {
                          updatePhotos((list) =>
                            list.map((entry) =>
                              entry.key === photo.key ? { ...entry, caption: null } : entry,
                            ),
                          );
                          setFieldError(`images.${index}`, null);
                        }}
                      >
                        Remove this photo&apos;s caption
                      </Button>
                    )}
                  </div>
                ) : (
                  // An upload that finished before uploads were switched off.
                  <div key={photo.key} className="space-y-1">
                    <div className="flex gap-2">
                      <Input
                        value={photo.name}
                        readOnly
                        aria-label={`Photo ${index + 1}${index === 0 ? " (cover)" : ""}, uploaded`}
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        aria-label={`Remove photo ${index + 1}`}
                        onClick={() =>
                          updatePhotos((list) => list.filter((entry) => entry.key !== photo.key))
                        }
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                    <FieldMessage field={`images.${index}`} errors={errors} />
                  </div>
                ),
              )}

              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => updatePhotos((list) => [...list, linkPhoto("")])}
                >
                  <Plus className="size-4" />
                  Add a URL
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {savedDraftId && (
        <Alert>
          <AlertTitle>Saved as a draft, not published yet</AlertTitle>
          <AlertDescription>
            Fix what is marked above and publish again; this updates the same listing. It is also in{" "}
            <Link className="underline" href={`/dashboard/listings/${savedDraftId}`}>
              your listings
            </Link>
            .
          </AlertDescription>
        </Alert>
      )}

      {errors[FORM_LEVEL] && (
        <Alert variant="destructive" role="alert">
          <AlertTitle>{errors[FORM_LEVEL]}</AlertTitle>
        </Alert>
      )}

      <PriceWarningDialog
        warnings={priceWarning?.warnings ?? null}
        listingType={form.listingType}
        price={form.price}
        publishing={priceWarning?.publish ?? false}
        onFix={() => {
          setPriceWarning(null);
          requestAnimationFrame(() =>
            formRef.current?.querySelector<HTMLElement>('[data-field="price"]')?.focus(),
          );
        }}
        onConfirm={() => {
          const confirmed = priceWarning;
          setPriceWarning(null);
          if (confirmed) {
            void save(
              confirmed.publish,
              confirmed.warnings.map((warning) => warning.code),
            );
          }
        }}
      />

      {readOnly ? (
        <p className="text-sm text-muted-foreground" data-read-only>
          This listing is closed, so it can&apos;t be edited.{" "}
          <Link className="underline" href="/dashboard">
            Back to your listings
          </Link>
        </p>
      ) : (
        <div className="flex flex-wrap gap-3">
          <Button type="submit" variant="outline" disabled={saving}>
            {saving ? "Saving…" : existing || savedDraftId ? "Save changes" : "Save as draft"}
          </Button>
          {publishable && !planFull && (
            <Button type="button" onClick={() => void save(true)} disabled={saving}>
              {publishLabel}
            </Button>
          )}
          <Button type="button" variant="ghost" onClick={() => router.back()}>
            Cancel
          </Button>
        </div>
      )}
    </form>
  );
}

function NumberField({
  label,
  value,
  onChange,
  step,
  field,
  error,
}: {
  label: string;
  value: number | null | undefined;
  onChange: (value: number | null) => void;
  step?: string;
  /** The API's name for it, which its errors arrive under. */
  field: string;
  error?: string;
}) {
  const id = label.toLowerCase().replace(/[^a-z]+/g, "-");
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type="number"
        step={step}
        value={value ?? ""}
        data-field={field}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${field}-error` : undefined}
        onChange={(event) => onChange(event.target.value ? Number(event.target.value) : null)}
      />
      <FieldMessage field={field} errors={error ? { [field]: error } : {}} />
    </div>
  );
}

/** The API's message for a field, under its input. */
function FieldMessage({ field, errors }: { field: string; errors: Record<string, string> }) {
  const message = errors[field];
  if (!message) return null;
  return (
    <p id={`${field}-error`} className="text-xs text-destructive">
      {message}
    </p>
  );
}

function fromExisting(property: PropertyDetailResponse): FormState {
  return {
    title: property.title,
    description: property.description,
    listingType: property.listingType,
    propertyType: property.propertyType,
    price: property.price,
    maintenanceMonthly: property.maintenanceMonthly,
    securityDeposit: property.securityDeposit,
    priceNegotiable: property.priceNegotiable,
    availableFrom: property.availableFrom,
    bedrooms: property.bedrooms,
    bathrooms: property.bathrooms,
    balconies: property.balconies,
    furnishing: property.furnishing,
    carpetAreaSqft: property.carpetAreaSqft,
    builtUpAreaSqft: property.builtUpAreaSqft,
    floorNumber: property.floorNumber,
    totalFloors: property.totalFloors,
    ageYears: property.ageYears,
    localityId: property.locality?.id ?? null,
    addressLine: property.addressLine,
    city: property.city,
    state: property.state,
    pincode: property.pincode,
    latitude: property.latitude,
    longitude: property.longitude,
    reraId: property.reraId,
    addressVisibility: property.addressVisibility,
    contactPreference: property.contactPreference,
    conquestOptOut: property.conquestOptOut,
    // Carried through even where this form shows no field for them: the update
    // is a PUT, so anything left out of the body is cleared on the server.
    possessionStatus: property.possessionStatus,
    tenantPreference: property.tenantPreference,
    facing: property.facing,
    amenities: property.amenities,
    photos: photosFromListing(property.images),
  };
}
