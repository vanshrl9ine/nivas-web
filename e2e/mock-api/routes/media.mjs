// §3.13 media uploads (BE1-14): config, presign, a fake PUT target on the mock
// itself (PUT /__upload/{id}), complete, and status. Scenario `media`:
// `disabled` (config off, 503 on presign), `quota` (429), `reject` (the image
// is REJECTED as too small), `slow-processing` (READY after 5 s; default 1 s).
import { requireUser, isSeller } from "../lib/auth.mjs";
import { PRIVATE, PUBLIC, empty, json, ok, problem } from "../lib/http.mjs";
import { newId } from "../lib/util.mjs";

const TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_BYTES = 10 * 1024 * 1024;

function view(upload) {
  const base = `@origin/__img/m/${upload.id}`;
  return {
    status: upload.status,
    reason: upload.reason,
    width: upload.status === "READY" ? upload.width : null,
    height: upload.status === "READY" ? upload.height : null,
    image: upload.status === "READY" ? {
      url: `${base}/1600.jpg`,
      srcset: { 320: `${base}/320.jpg`, 640: `${base}/640.jpg`, 1024: `${base}/1024.jpg`, 1600: `${base}/1600.jpg` },
      og: `${base}/og.jpg`,
    } : null,
  };
}

function advance(upload, mode) {
  if (upload.status !== "QUEUED") return;
  const delay = mode === "slow-processing" ? 5000 : 1000;
  if (Date.now() - upload.completedAt < delay) return;
  if (mode === "reject") {
    upload.status = "REJECTED";
    upload.reason = "too_small";
  } else {
    upload.status = "READY";
    Object.assign(upload, view(upload));
  }
}

export function register(router) {
  router.add("GET", "/api/v1/media/config", ({ mode, options }) =>
    ok({ enabled: mode !== "disabled", maxBytes: MAX_BYTES, minWidth: 800, minHeight: 600, maxPerListing: options.maxImages, types: TYPES }, PUBLIC(300)),
  { group: "media" });

  router.add("POST", "/api/v1/media/uploads", (ctx) => {
    const { user, error } = requireUser(ctx);
    if (error) return error;
    if (!isSeller(user)) return problem(403, "forbidden", "Sellers only");
    if (ctx.mode === "disabled") return problem(503, "uploads_disabled", "Photo uploads are switched off");
    if (ctx.mode === "quota") return problem(429, "upload_quota", "Upload limit reached", {}, { "Retry-After": "3600" });
    const { contentType, sizeBytes } = ctx.body ?? {};
    if (!TYPES.includes(contentType)) return problem(400, "unsupported_type", "Use JPEG, PNG or WebP photos");
    if (!Number.isInteger(sizeBytes) || sizeBytes <= 0) return problem(400, "invalid_parameter", "sizeBytes is required");
    if (sizeBytes > MAX_BYTES) return problem(400, "file_too_large", "Photos must be 10 MB or smaller");
    const id = newId("upload");
    const upload = { id, ownerKey: user.key, contentType, sizeBytes, receivedBytes: null, status: "PENDING", reason: null,
      width: 1600, height: 1200, createdAt: Date.now(), completedAt: null };
    ctx.state.uploads.set(id, upload);
    return json(201, {
      uploadId: id,
      upload: { method: "PUT", url: `@origin/__upload/${id}`, headers: { "Content-Type": contentType } },
      expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
    }, PRIVATE);
  }, { group: "media" });

  // The presigned PUT target (stands in for the object store).
  router.add("PUT", "/__upload/:id", ({ params, state, headers, bodySize }) => {
    const upload = state.uploads.get(params.id);
    if (!upload) return problem(404, "not_found", "No such upload");
    if (Date.now() - upload.createdAt > 5 * 60 * 1000) return problem(403, "upload_expired", "Upload URL expired");
    if ((headers["content-type"] ?? "") !== upload.contentType) return problem(403, "signature_mismatch", "Content-Type does not match the signed upload");
    upload.receivedBytes = bodySize;
    state.record("upload-put", { uploadId: upload.id, bytes: bodySize });
    return empty(200);
  });

  router.add("POST", "/api/v1/media/uploads/:id/complete", (ctx) => {
    const { user, error } = requireUser(ctx);
    if (error) return error;
    const upload = ctx.state.uploads.get(ctx.params.id);
    if (!upload || upload.ownerKey !== user.key) return problem(404, "not_found", "No such upload");
    if (upload.receivedBytes === null || upload.receivedBytes !== upload.sizeBytes) return problem(409, "upload_missing", "The photo did not arrive");
    if (upload.status === "PENDING") {
      upload.status = "QUEUED";
      upload.completedAt = Date.now();
    }
    return json(202, { status: "QUEUED" }, PRIVATE);
  }, { group: "media" });

  router.add("GET", "/api/v1/media/uploads/:id", (ctx) => {
    const { user, error } = requireUser(ctx);
    if (error) return error;
    const upload = ctx.state.uploads.get(ctx.params.id);
    if (!upload || upload.ownerKey !== user.key) return problem(404, "not_found", "No such upload");
    advance(upload, ctx.mode);
    return ok(view(upload), PRIVATE);
  }, { group: "media" });
}
