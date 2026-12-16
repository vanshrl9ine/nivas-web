"use client";

/**
 * The browser half of a photo upload (§3.13): read the file's first bytes and
 * size, PUT it to the presigned URL with progress, and wait for processing.
 * No storage credential is ever in the browser; the API signs one URL per file.
 */
import { mediaApi } from "@/lib/api/endpoints";
import type { UploadStatusResponse, UploadTicket } from "@/lib/api/types";
import { SNIFF_BYTES, sniffImageType, type FileFacts } from "@/lib/media";

/** Type from the first bytes, and dimensions where the browser can decode it. */
export async function readFacts(file: File): Promise<FileFacts> {
  const head = new Uint8Array(await file.slice(0, SNIFF_BYTES).arrayBuffer());
  const sniffed = sniffImageType(head);
  let width: number | null = null;
  let height: number | null = null;
  if (sniffed !== "unknown" && sniffed !== "heic" && typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      width = bitmap.width;
      height = bitmap.height;
      bitmap.close();
    } catch {
      // Not decodable here; the server decides.
    }
  }
  return { name: file.name, sizeBytes: file.size, sniffed, width, height };
}

/** Thrown when the PUT to storage fails; retrying starts a new upload. */
export class PutFailedError extends Error {
  constructor(readonly status: number) {
    super(`Upload failed (${status})`);
    this.name = "PutFailedError";
  }
}

/** PUTs the file to the presigned URL, reporting progress from 0 to 1. */
export function putFile(
  ticket: UploadTicket,
  file: Blob,
  onProgress: (fraction: number) => void,
  signal: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open(ticket.upload.method, ticket.upload.url);
    // Only the signed headers; the browser sets Content-Length itself.
    for (const [name, value] of Object.entries(ticket.upload.headers)) {
      request.setRequestHeader(name, value);
    }
    request.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) onProgress(event.loaded / event.total);
    };
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) {
        onProgress(1);
        resolve();
      } else {
        reject(new PutFailedError(request.status));
      }
    };
    request.onerror = () => reject(new PutFailedError(0));
    request.onabort = () => reject(new DOMException("Aborted", "AbortError"));
    signal.addEventListener("abort", () => request.abort(), { once: true });
    request.send(file);
  });
}

/** Thrown when processing has not finished within the wait. */
export class StillProcessingError extends Error {
  constructor() {
    super("Still processing");
    this.name = "StillProcessingError";
  }
}

const POLL_FIRST_MS = 1000;
const POLL_MAX_MS = 4000;
const POLL_GIVE_UP_MS = 120_000;

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(new DOMException("Aborted", "AbortError"));
      },
      { once: true },
    );
  });
}

/** Polls the upload until READY or REJECTED, slowing down as it waits. */
export async function waitUntilProcessed(
  uploadId: string,
  signal: AbortSignal,
): Promise<UploadStatusResponse> {
  const started = Date.now();
  let delay = POLL_FIRST_MS;
  for (;;) {
    await sleep(delay, signal);
    const status = await mediaApi.status(uploadId);
    if (status.status === "READY" || status.status === "REJECTED") return status;
    if (Date.now() - started > POLL_GIVE_UP_MS) throw new StillProcessingError();
    delay = Math.min(POLL_MAX_MS, Math.round(delay * 1.5));
  }
}

export function isAbort(caught: unknown): boolean {
  return caught instanceof DOMException && caught.name === "AbortError";
}
