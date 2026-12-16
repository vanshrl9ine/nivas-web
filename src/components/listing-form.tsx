"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { ToggleChip } from "@/components/toggle-chip";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ApiError } from "@/lib/api/client";
import { localityApi, propertyApi } from "@/lib/api/endpoints";
import type {
  Amenity,
  Facing,
  Furnishing,
  ListingType,
  LocalityResponse,
  PossessionStatus,
  PropertyDetailResponse,
  PropertyType,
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
import { humanise } from "@/lib/format";
import { publishSteps } from "@/lib/listing-lifecycle";

/** Radix Select cannot hold an empty value, so "not stated" needs a stand-in. */
const NOT_STATED = "NOT_STATED";

/** Stand-in photos, so a demo listing can be published without an upload pipeline. */
const SAMPLE_IMAGES = [
  "https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?w=1200",
  "https://images.unsplash.com/photo-1560448204-e02f11c3d0e2?w=1200",
  "https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?w=1200",
  "https://images.unsplash.com/photo-1493809842364-78817add7ffb?w=1200",
];

type FormState = Omit<UpsertPropertyRequest, "amenities" | "images"> & {
  amenities: Amenity[];
  imageUrls: string[];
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
  imageUrls: [SAMPLE_IMAGES[0], SAMPLE_IMAGES[1], SAMPLE_IMAGES[2]],
};

export function ListingForm({ existing }: { existing?: PropertyDetailResponse }) {
  const router = useRouter();
  const [form, setForm] = useState<FormState>(() => (existing ? fromExisting(existing) : EMPTY));
  const [localities, setLocalities] = useState<LocalityResponse[]>([]);
  const [cities, setCities] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  // The listing this form has already created, if any. Publishing is a second
  // and third request after the create, and either can be refused (no
  // coordinates, plan full); a retry must act on that listing rather than
  // create another one.
  const createdIdRef = useRef<string | null>(null);
  // Set when the owner picks another city, so the State follows it once that
  // city's localities have loaded. Not on first load: an edited listing keeps
  // the State it was saved with.
  const cityChangedRef = useRef(false);

  useEffect(() => {
    localityApi.cities().then(setCities).catch(() => setCities([]));
  }, []);

  // The top of the posting funnel: someone opened a blank listing form.
  const isNew = !existing;
  useEffect(() => {
    if (isNew) track("post_listing_start", {});
  }, [isNew]);

  // Reload localities whenever the city changes; the two selects must agree or
  // the listing ends up filed under a locality in a different city.
  useEffect(() => {
    if (!form.city) return;
    localityApi
      .byCity(form.city)
      .then((loaded) => {
        setLocalities(loaded);
        if (cityChangedRef.current && loaded.length > 0) {
          cityChangedRef.current = false;
          setForm((current) => ({ ...current, state: loaded[0].state }));
        }
      })
      .catch(() => setLocalities([]));
  }, [form.city]);

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  /** Copies the chosen locality's centroid, so publishing has coordinates. */
  function selectLocality(localityId: string) {
    const locality = localities.find((entry) => entry.id === localityId);
    setForm((current) => ({
      ...current,
      localityId,
      latitude: locality?.latitude ?? current.latitude,
      longitude: locality?.longitude ?? current.longitude,
      state: locality?.state ?? current.state,
    }));
  }

  /**
   * A locality, its coordinates and the State belong to one city. Keeping them
   * across a city change filed a Mumbai listing under a Bengaluru locality
   * with Bengaluru coordinates, so they are cleared and the State follows.
   */
  function selectCity(city: string) {
    if (city === form.city) return;
    cityChangedRef.current = true;
    setForm((current) => ({
      ...current,
      city,
      localityId: null,
      latitude: null,
      longitude: null,
    }));
  }

  async function save(publish: boolean) {
    // "Save and publish" is not the submit button, so run the same checks the
    // browser runs for "Save as draft": required title and price, lengths.
    if (publish && !formRef.current?.reportValidity()) return;
    setSaving(true);
    const targetId = existing?.id ?? createdIdRef.current;
    try {
      const payload: UpsertPropertyRequest = {
        ...form,
        title: form.title.trim(),
        description: form.description?.trim() || null,
        addressLine: form.addressLine?.trim() || null,
        pincode: form.pincode?.trim() || null,
        reraId: form.reraId?.trim() || null,
        amenities: form.amenities,
        images: form.imageUrls
          .filter((url) => url.trim())
          .map((url) => ({ url: url.trim(), caption: null, width: null, height: null })),
      };

      const saved = targetId
        ? await propertyApi.update(targetId, payload)
        : await propertyApi.create(payload);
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
          if (steps.length > 0) track("post_listing_submitted", listingParams(saved));
          toast.success(
            steps.length === 0
              ? "Changes saved — it is already live."
              : "Published — it will show up in search within a few seconds.",
          );
        }
      } else {
        toast.success(existing ? "Changes saved" : "Draft saved");
      }

      router.push("/dashboard");
    } catch (caught) {
      // Publishing enforces completeness server-side: a price, coordinates, at
      // least one photo, and a bedroom count for residential listings.
      const message = caught instanceof ApiError ? caught.userMessage : "Could not save that listing";
      const newId = createdIdRef.current;
      if (!existing && newId) {
        // Saved, but not published. Carry on editing that one listing, with
        // its status and the lifecycle panel, instead of a blank /new form
        // whose next click would create a duplicate.
        toast.error(`Saved, but not published: ${message}`);
        router.replace(`/dashboard/listings/${newId}`);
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

  return (
    <form
      ref={formRef}
      className="space-y-6"
      onSubmit={(event) => {
        event.preventDefault();
        void save(false);
      }}
    >
      <Card>
        <CardHeader>
          <CardTitle className="text-base">The basics</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="title">Title</Label>
            <Input
              id="title"
              required
              minLength={10}
              maxLength={180}
              placeholder="Bright 2 BHK with balcony in Koramangala"
              value={form.title}
              onChange={(event) => set("title", event.target.value)}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="listing-type">Listing type</Label>
            <Select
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
              rows={4}
              maxLength={8000}
              value={form.description ?? ""}
              onChange={(event) => set("description", event.target.value)}
            />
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
              type="number"
              required
              min={1}
              value={form.price || ""}
              onChange={(event) => set("price", Number(event.target.value))}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="maintenance">Maintenance (₹/mo)</Label>
            <Input
              id="maintenance"
              type="number"
              min={0}
              value={form.maintenanceMonthly ?? ""}
              onChange={(event) =>
                set("maintenanceMonthly", event.target.value ? Number(event.target.value) : null)
              }
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="deposit">Deposit (₹)</Label>
            <Input
              id="deposit"
              type="number"
              min={0}
              value={form.securityDeposit ?? ""}
              onChange={(event) =>
                set("securityDeposit", event.target.value ? Number(event.target.value) : null)
              }
            />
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
              value={form.bedrooms}
              onChange={(value) => set("bedrooms", value)}
            />
            <NumberField
              label="Bathrooms"
              value={form.bathrooms}
              onChange={(value) => set("bathrooms", value)}
            />
            <NumberField
              label="Balconies"
              value={form.balconies}
              onChange={(value) => set("balconies", value)}
            />
            <NumberField
              label="Carpet area (sq.ft)"
              value={form.carpetAreaSqft}
              onChange={(value) => set("carpetAreaSqft", value)}
            />
            <NumberField
              label="Built-up area (sq.ft)"
              value={form.builtUpAreaSqft}
              onChange={(value) => set("builtUpAreaSqft", value)}
            />
            <div className="space-y-2">
              <Label htmlFor="furnishing">Furnishing</Label>
              <Select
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
              value={form.floorNumber}
              onChange={(value) => set("floorNumber", value)}
            />
            <NumberField
              label="Total floors"
              value={form.totalFloors}
              onChange={(value) => set("totalFloors", value)}
            />
            <NumberField
              label="Age (years)"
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

          <div className="space-y-2">
            <Label htmlFor="available-from">Available from</Label>
            <Input
              id="available-from"
              type="date"
              value={form.availableFrom ?? ""}
              onChange={(event) => set("availableFrom", event.target.value || null)}
            />
          </div>

          {form.listingType === "RENT" && (
            <div className="space-y-2">
              <Label htmlFor="tenant-preference">Will rent to</Label>
              <Select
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
              value={form.facing ?? NOT_STATED}
              onValueChange={(value) => set("facing", value === NOT_STATED ? null : (value as Facing))}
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
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="city">City</Label>
            <Select value={form.city} onValueChange={selectCity}>
              <SelectTrigger id="city" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(cities.length > 0 ? cities : [form.city]).map((city) => (
                  <SelectItem key={city} value={city}>
                    {humanise(city)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="locality">Locality</Label>
            <Select value={form.localityId ?? ""} onValueChange={selectLocality}>
              <SelectTrigger id="locality" className="w-full">
                <SelectValue placeholder="Pick a locality" />
              </SelectTrigger>
              <SelectContent>
                {localities.map((locality) => (
                  <SelectItem key={locality.id} value={locality.id}>
                    {locality.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Picking one fills in coordinates, which publishing requires.
            </p>
          </div>

          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="address">Address</Label>
            <Input
              id="address"
              maxLength={255}
              value={form.addressLine ?? ""}
              onChange={(event) => set("addressLine", event.target.value)}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="state">State</Label>
            <Input
              id="state"
              required
              value={form.state}
              onChange={(event) => set("state", event.target.value)}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="pincode">Pincode</Label>
            <Input
              id="pincode"
              maxLength={12}
              value={form.pincode ?? ""}
              onChange={(event) => set("pincode", event.target.value)}
            />
          </div>

          <NumberField
            label="Latitude"
            value={form.latitude}
            onChange={(value) => set("latitude", value)}
            step="any"
          />
          <NumberField
            label="Longitude"
            value={form.longitude}
            onChange={(value) => set("longitude", value)}
            step="any"
          />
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
          <p className="text-xs text-muted-foreground">
            Image URLs. There is no upload pipeline in this project — object storage and signed
            uploads are a separate concern from what it sets out to demonstrate. The first photo is
            the cover.
          </p>

          {form.imageUrls.map((url, index) => (
            <div key={index} className="flex gap-2">
              <Input
                value={url}
                type="url"
                aria-label={`Photo ${index + 1} URL${index === 0 ? " (cover)" : ""}`}
                placeholder="https://…"
                onChange={(event) => {
                  const next = [...form.imageUrls];
                  next[index] = event.target.value;
                  set("imageUrls", next);
                }}
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label={`Remove photo ${index + 1}`}
                onClick={() => set("imageUrls", form.imageUrls.filter((_, i) => i !== index))}
              >
                <Trash2 className="size-4" />
              </Button>
            </div>
          ))}

          <div className="flex gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => set("imageUrls", [...form.imageUrls, ""])}>
              <Plus className="size-4" />
              Add a URL
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => set("imageUrls", SAMPLE_IMAGES)}
            >
              Use sample photos
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="flex flex-wrap gap-3">
        <Button type="submit" variant="outline" disabled={saving}>
          {saving ? "Saving…" : existing ? "Save changes" : "Save as draft"}
        </Button>
        {steps !== null && steps.length > 0 && (
          <Button type="button" onClick={() => void save(true)} disabled={saving}>
            {publishLabel}
          </Button>
        )}
        <Button type="button" variant="ghost" onClick={() => router.back()}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function NumberField({
  label,
  value,
  onChange,
  step,
}: {
  label: string;
  value: number | null | undefined;
  onChange: (value: number | null) => void;
  step?: string;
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
        onChange={(event) => onChange(event.target.value ? Number(event.target.value) : null)}
      />
    </div>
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
    // Carried through even where this form shows no field for them: the update
    // is a PUT, so anything left out of the body is cleared on the server.
    possessionStatus: property.possessionStatus,
    tenantPreference: property.tenantPreference,
    facing: property.facing,
    amenities: property.amenities,
    imageUrls: property.images.map((image) => image.url),
  };
}
