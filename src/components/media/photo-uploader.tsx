"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, GripVertical, ImagePlus, Link2, RotateCw, Star, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError } from "@/lib/api/client";
import { mediaApi } from "@/lib/api/endpoints";
import type { MediaConfig } from "@/lib/api/types";
import { track } from "@/lib/analytics";
import {
  PHOTO_GUIDANCE,
  errorRefusal,
  linkPhoto,
  makeCover,
  movePhoto,
  photoKey,
  positionLabel,
  precheck,
  refusalMessage,
  rejectionRefusal,
  roomFor,
  type PhotoItem,
  type PhotoRefusal,
  type UploadPhoto,
} from "@/lib/media";
import { cn } from "@/lib/utils";

import { StillProcessingError, isAbort, putFile, readFacts, waitUntilProcessed } from "./upload";

/** Files sent at once; the rest wait their turn. */
const PARALLEL_UPLOADS = 3;

/** Wall-clock milliseconds, for the batch timing (only ever read in handlers). */
function clock(): number {
  return Date.now();
}

type PhotosUpdate = (update: (current: PhotoItem[]) => PhotoItem[]) => void;

interface PhotoUploaderProps {
  config: MediaConfig;
  photos: PhotoItem[];
  /** Always an updater: uploads finish after the list has moved on. */
  onPhotosChange: PhotosUpdate;
  /** The form's field errors; photos are keyed `images.N` by row. */
  errors: Record<string, string>;
  /** The API said uploads are off after all (503); the form shows links. */
  onUploadsDisabled?: () => void;
  /**
   * A closed listing's read-only form (PM-SELLER-11): the enclosing disabled
   * fieldset stops the buttons and inputs; this also stops drops and drags.
   */
  disabled?: boolean;
}

/**
 * Photos for a listing (F-13): choose, drop or take photos; each uploads
 * straight to storage through a presigned URL, then shows its processed
 * thumbnail. Rows reorder by dragging the handle or with the arrow keys on
 * it; the first photo is the cover. Pasted links stay editable rows.
 */
export function PhotoUploader({
  config,
  photos,
  onPhotosChange,
  errors,
  onUploadsDisabled,
  disabled = false,
}: PhotoUploaderProps) {
  const chooseRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  // Per photo key: the chosen file (for retry), its local preview, the upload
  // id once storage has it, and the request in flight.
  const filesRef = useRef(new Map<string, File>());
  const previewsRef = useRef(new Map<string, string>());
  const mediaIdsRef = useRef(new Map<string, string>());
  const controllersRef = useRef(new Map<string, AbortController>());

  const [notice, setNotice] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [dropActive, setDropActive] = useState(false);
  const [draggingKey, setDraggingKey] = useState<string | null>(null);

  // Leaving the form stops every upload and frees the previews.
  useEffect(() => {
    const controllers = controllersRef.current;
    const previews = previewsRef.current;
    return () => {
      controllers.forEach((controller) => controller.abort());
      previews.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  const full = photos.length >= config.maxPerListing;

  function patch(key: string, changes: Partial<UploadPhoto>) {
    onPhotosChange((list) =>
      list.map((photo) =>
        photo.key === key && photo.source === "upload" ? { ...photo, ...changes } : photo,
      ),
    );
  }

  function dropPreview(key: string) {
    const preview = previewsRef.current.get(key);
    if (preview) URL.revokeObjectURL(preview);
    previewsRef.current.delete(key);
  }

  function fail(key: string, refusal: PhotoRefusal, retryFrom: UploadPhoto["retryFrom"]) {
    const name = filesRef.current.get(key)?.name;
    patch(key, {
      state: "failed",
      error: refusalMessage(refusal, config, name),
      retryFrom,
    });
    track("photo_upload_failed", { reason: refusal });
  }

  /** One photo from wherever it got to; true once it is ready. */
  async function upload(key: string, from: "start" | "status"): Promise<boolean> {
    const controller = new AbortController();
    controllersRef.current.set(key, controller);
    const { signal } = controller;
    let mediaId = from === "status" ? mediaIdsRef.current.get(key) : undefined;
    try {
      if (!mediaId) {
        const file = filesRef.current.get(key);
        if (!file) return false;
        patch(key, { state: "checking", progress: 0, error: null, retryFrom: null });
        const facts = await readFacts(file);
        const refusal = precheck(facts, config);
        if (refusal) {
          fail(key, refusal, null);
          return false;
        }
        if (signal.aborted) return false;
        patch(key, { state: "uploading" });
        const ticket = await mediaApi.createUpload({
          // What the bytes are, not what the file name says.
          contentType: facts.sniffed,
          sizeBytes: file.size,
        });
        await putFile(ticket, file, (fraction) => patch(key, { progress: fraction }), signal);
        await mediaApi.completeUpload(ticket.uploadId);
        mediaId = ticket.uploadId;
        mediaIdsRef.current.set(key, mediaId);
        patch(key, { state: "processing", mediaId, progress: 1 });
      } else {
        patch(key, { state: "processing", error: null, retryFrom: null });
      }

      const result = await waitUntilProcessed(mediaId, signal);
      if (result.status === "REJECTED") {
        fail(key, rejectionRefusal(result.reason), null);
        return false;
      }
      dropPreview(key);
      filesRef.current.delete(key);
      patch(key, {
        state: "ready",
        url: result.image?.url ?? null,
        thumbnail: result.image?.srcset["320"] ?? result.image?.url ?? null,
      });
      return true;
    } catch (caught) {
      if (isAbort(caught) || signal.aborted) return false;
      if (caught instanceof StillProcessingError) {
        fail(key, "processing_timeout", "status");
        return false;
      }
      const refusal = caught instanceof ApiError ? errorRefusal(caught.code) : "upload_failed";
      if (refusal === "uploads_disabled") onUploadsDisabled?.();
      const retryable = refusal === "upload_failed" || refusal === "upload_missing";
      fail(
        key,
        refusal,
        retryable ? (mediaId && refusal === "upload_failed" ? "status" : "start") : null,
      );
      return false;
    } finally {
      if (controllersRef.current.get(key) === controller) controllersRef.current.delete(key);
    }
  }

  /** Uploads a batch a few at a time and reports it once it has settled. */
  async function uploadAll(keys: string[], from: "start" | "status") {
    const started = clock();
    const queue = [...keys];
    let ready = 0;
    async function worker() {
      for (let key = queue.shift(); key; key = queue.shift()) {
        if (await upload(key, from)) ready += 1;
      }
    }
    await Promise.all(Array.from({ length: Math.min(PARALLEL_UPLOADS, keys.length) }, worker));
    if (ready > 0) track("photo_upload_completed", { count: ready, total_ms: clock() - started });
  }

  function addFiles(chosen: File[]) {
    if (chosen.length === 0) return;
    const room = roomFor(chosen.length, photos.length, config);
    if (room < chosen.length) {
      const left = chosen.length - room;
      setNotice(
        `${refusalMessage("too_many_photos", config)} ${left === 1 ? "1 photo was" : `${left} photos were`} not added.`,
      );
      track("photo_upload_failed", { reason: "too_many_photos" });
    } else {
      setNotice(null);
    }
    const added: UploadPhoto[] = chosen.slice(0, room).map((file) => {
      const key = photoKey();
      const preview = URL.createObjectURL(file);
      filesRef.current.set(key, file);
      previewsRef.current.set(key, preview);
      return {
        key,
        source: "upload",
        name: file.name,
        state: "checking",
        progress: 0,
        mediaId: null,
        thumbnail: preview,
        url: null,
        error: null,
        retryFrom: null,
      };
    });
    if (added.length === 0) return;
    onPhotosChange((list) => [...list, ...added]);
    setAnnouncement(added.length === 1 ? "1 photo added." : `${added.length} photos added.`);
    void uploadAll(
      added.map((photo) => photo.key),
      "start",
    );
  }

  function retry(photo: UploadPhoto) {
    if (!photo.retryFrom) return;
    void uploadAll([photo.key], photo.retryFrom);
  }

  function remove(index: number) {
    const photo = photos[index];
    if (!photo) return;
    controllersRef.current.get(photo.key)?.abort();
    dropPreview(photo.key);
    filesRef.current.delete(photo.key);
    mediaIdsRef.current.delete(photo.key);
    onPhotosChange((list) => list.filter((entry) => entry.key !== photo.key));
    setAnnouncement(`Photo ${index + 1} removed.`);
    setNotice(null);
  }

  function move(from: number, to: number) {
    const target = Math.max(0, Math.min(photos.length - 1, to));
    if (target === from) return;
    onPhotosChange((list) => movePhoto(list, from, target));
    setAnnouncement(positionLabel(target, photos.length));
  }

  function cover(index: number) {
    onPhotosChange((list) => makeCover(list, index));
    setAnnouncement(positionLabel(0, photos.length));
  }

  // Dragging by the handle: pointer events, so a finger on a phone works as
  // well as a mouse. The row under the pointer takes the dragged photo's place.
  function onHandlePointerDown(event: React.PointerEvent<HTMLButtonElement>, key: string) {
    if (disabled || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDraggingKey(key);
  }

  function onHandlePointerMove(event: React.PointerEvent<HTMLButtonElement>) {
    if (!draggingKey) return;
    const row = document
      .elementFromPoint(event.clientX, event.clientY)
      ?.closest<HTMLElement>("[data-photo-row]");
    if (!row || !listRef.current?.contains(row)) return;
    const to = Number(row.dataset.photoRow);
    if (!Number.isInteger(to)) return;
    const key = draggingKey;
    // By key inside the update: several moves can arrive before a render.
    onPhotosChange((list) => {
      const from = list.findIndex((photo) => photo.key === key);
      return from < 0 || from === to ? list : movePhoto(list, from, to);
    });
  }

  function onHandlePointerEnd() {
    if (!draggingKey) return;
    const index = photos.findIndex((photo) => photo.key === draggingKey);
    setDraggingKey(null);
    if (index >= 0) setAnnouncement(positionLabel(index, photos.length));
  }

  function onHandleKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, index: number) {
    const targets: Record<string, number> = {
      ArrowUp: index - 1,
      ArrowLeft: index - 1,
      ArrowDown: index + 1,
      ArrowRight: index + 1,
      Home: 0,
      End: photos.length - 1,
    };
    if (!(event.key in targets)) return;
    event.preventDefault();
    move(index, targets[event.key]);
  }

  function onFilesChosen(event: React.ChangeEvent<HTMLInputElement>) {
    addFiles(Array.from(event.target.files ?? []));
    // So choosing the same file again (after removing it) fires again.
    event.target.value = "";
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">{PHOTO_GUIDANCE}</p>

      <div
        className={cn(
          "flex flex-col items-center gap-3 rounded-lg border border-dashed p-4 text-center transition-colors",
          dropActive && "border-primary bg-primary/5",
          full && "opacity-60",
        )}
        onDragOver={(event) => {
          if (disabled || full || !event.dataTransfer.types.includes("Files")) return;
          event.preventDefault();
          setDropActive(true);
        }}
        onDragLeave={() => setDropActive(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDropActive(false);
          if (!disabled && !full) addFiles(Array.from(event.dataTransfer.files));
        }}
      >
        <ImagePlus className="size-6 text-muted-foreground" aria-hidden="true" />
        <p className="text-sm">
          <span className="hidden md:inline">Drag photos here, or choose them. </span>
          JPEG, PNG or WebP, up to {Math.round(config.maxBytes / (1024 * 1024))} MB each, at least{" "}
          {config.minWidth} × {config.minHeight} pixels.
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          {/* The gallery picker comes first: it takes several files at once. */}
          <input
            ref={chooseRef}
            type="file"
            accept="image/*"
            multiple
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            onChange={onFilesChosen}
          />
          <input
            ref={cameraRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            onChange={onFilesChosen}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={full}
            onClick={() => chooseRef.current?.click()}
          >
            <ImagePlus className="size-4" />
            Choose photos
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="md:hidden"
            disabled={full}
            onClick={() => cameraRef.current?.click()}
          >
            <Camera className="size-4" />
            Take a photo
          </Button>
        </div>
      </div>

      {notice && (
        <p role="alert" className="text-sm text-destructive">
          {notice}
        </p>
      )}

      {photos.length > 0 && (
        <p id="photo-reorder-help" className="text-xs text-muted-foreground">
          {photos.length} of {config.maxPerListing} photos. To reorder, drag a photo by its handle,
          or focus the handle and use the arrow keys.
        </p>
      )}

      <ol ref={listRef} className="space-y-2" aria-label="Photos">
        {photos.map((photo, index) => (
          <PhotoRow
            key={photo.key}
            photo={photo}
            index={index}
            total={photos.length}
            dragging={draggingKey === photo.key}
            error={errors[`images.${index}`]}
            onLinkChange={(url) =>
              onPhotosChange((list) =>
                list.map((entry) =>
                  entry.key === photo.key && entry.source === "link" ? { ...entry, url } : entry,
                ),
              )
            }
            onCover={() => cover(index)}
            onRemove={() => remove(index)}
            onRetry={photo.source === "upload" ? () => retry(photo) : undefined}
            onRemoveCaption={
              photo.source === "link" && photo.caption
                ? () =>
                    onPhotosChange((list) =>
                      list.map((entry) =>
                        entry.key === photo.key ? { ...entry, caption: null } : entry,
                      ),
                    )
                : undefined
            }
            handleProps={{
              onPointerDown: (event) => onHandlePointerDown(event, photo.key),
              onPointerMove: onHandlePointerMove,
              onPointerUp: onHandlePointerEnd,
              onPointerCancel: onHandlePointerEnd,
              onKeyDown: (event) => onHandleKeyDown(event, index),
            }}
          />
        ))}
      </ol>

      <Button
        type="button"
        variant="ghost"
        size="sm"
        disabled={full}
        onClick={() => onPhotosChange((list) => [...list, linkPhoto("")])}
      >
        <Link2 className="size-4" />
        Add a photo link
      </Button>

      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </div>
  );
}

interface PhotoRowProps {
  photo: PhotoItem;
  index: number;
  total: number;
  dragging: boolean;
  error?: string;
  onLinkChange: (url: string) => void;
  onCover: () => void;
  onRemove: () => void;
  onRetry?: () => void;
  /** Drops a refused caption (F-26): the form has no caption input to edit it in. */
  onRemoveCaption?: () => void;
  handleProps: Pick<
    React.ComponentProps<"button">,
    "onPointerDown" | "onPointerMove" | "onPointerUp" | "onPointerCancel" | "onKeyDown"
  >;
}

function PhotoRow({
  photo,
  index,
  total,
  dragging,
  error,
  onLinkChange,
  onCover,
  onRemove,
  onRetry,
  onRemoveCaption,
  handleProps,
}: PhotoRowProps) {
  const number = index + 1;
  const thumbnail = photo.source === "link" ? photo.url.trim() : photo.thumbnail;
  const field = `images.${index}`;

  return (
    <li
      data-photo-row={index}
      data-field={field}
      className={cn(
        "rounded-lg border bg-card p-2",
        dragging && "ring-2 ring-primary",
        error && "border-destructive",
      )}
    >
      <div className="flex items-center gap-2">
        <button
          type="button"
          className="flex h-11 w-8 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none active:cursor-grabbing"
          aria-label={`Move photo ${number} of ${total}`}
          aria-describedby="photo-reorder-help"
          {...handleProps}
        >
          <GripVertical className="size-4" />
        </button>

        <div className="relative h-15 w-20 shrink-0 overflow-hidden rounded-md bg-muted">
          {thumbnail && /^(https?:|blob:)/.test(thumbnail) ? (
            // Plain <img> like the property card until FE1-09 configures next/image.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={thumbnail}
              alt=""
              className="size-full object-cover"
              onError={(event) => {
                event.currentTarget.style.visibility = "hidden";
              }}
            />
          ) : null}
          {index === 0 && (
            <span className="absolute top-1 left-1 rounded bg-background/90 px-1 text-[10px] font-medium">
              Cover
            </span>
          )}
        </div>

        <div className="min-w-0 flex-1 space-y-1">
          {photo.source === "link" ? (
            <Input
              value={photo.url}
              type="url"
              placeholder="https://…"
              aria-label={`Photo ${number} URL${index === 0 ? " (cover)" : ""}`}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${field}-error` : undefined}
              onChange={(event) => onLinkChange(event.target.value)}
            />
          ) : (
            <>
              <p className="truncate text-sm font-medium" title={photo.name}>
                {photo.name}
              </p>
              <UploadStatus photo={photo} />
            </>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {photo.source === "upload" && photo.state === "failed" && photo.retryFrom && onRetry && (
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label={`Retry photo ${number}`}
              onClick={onRetry}
            >
              <RotateCw className="size-4" />
            </Button>
          )}
          {index > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Make photo ${number} the cover`}
              title="Make cover"
              onClick={onCover}
            >
              <Star className="size-4" />
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`Remove photo ${number}`}
            onClick={onRemove}
          >
            <Trash2 className="size-4" />
          </Button>
        </div>
      </div>
      {error && (
        <p id={`${field}-error`} className="mt-1 text-xs text-destructive">
          {error}
        </p>
      )}
      {error && onRemoveCaption && (
        <Button
          type="button"
          variant="link"
          size="sm"
          className="h-auto p-0"
          onClick={onRemoveCaption}
        >
          Remove this photo&apos;s caption
        </Button>
      )}
    </li>
  );
}

function UploadStatus({ photo }: { photo: UploadPhoto }) {
  switch (photo.state) {
    case "checking":
      return <p className="text-xs text-muted-foreground">Checking…</p>;
    case "uploading": {
      const percent = Math.round(photo.progress * 100);
      return (
        <div className="space-y-1">
          <p className="text-xs text-muted-foreground">Uploading {percent}%</p>
          <div
            role="progressbar"
            aria-label={`Photo ${photo.name}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            className="h-1 overflow-hidden rounded bg-muted"
          >
            <div
              className="h-full bg-primary transition-[width]"
              style={{ width: `${percent}%` }}
            />
          </div>
        </div>
      );
    }
    case "processing":
      return <p className="text-xs text-muted-foreground">Processing…</p>;
    case "ready":
      return <p className="text-xs text-muted-foreground">Ready</p>;
    case "failed":
      return (
        <p role="alert" className="text-xs text-destructive">
          {photo.error}
        </p>
      );
  }
}
