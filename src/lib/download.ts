/**
 * Saving a fetched file.
 *
 * The lead export needs the bearer token, so it cannot be a plain link: it is
 * fetched, and the blob handed to the browser through a temporary object URL.
 */

/**
 * The filename from a Content-Disposition header, or the fallback.
 *
 * The gateway exposes Content-Disposition to script; the fallback covers a
 * backend that does not, where a cross-origin fetch reads the header as null.
 * Path separators are stripped either way — a header is server input, and a
 * filename is no place for a directory.
 */
export function filenameFromContentDisposition(header: string | null, fallback: string): string {
  if (!header) return fallback;

  // RFC 6266: filename* (percent-encoded UTF-8) wins over plain filename.
  const extended = header.match(/filename\*\s*=\s*(?:UTF-8|utf-8)''([^;]+)/);
  let name: string | null = null;
  if (extended) {
    try {
      name = decodeURIComponent(extended[1].trim().replace(/^"|"$/g, ""));
    } catch {
      name = null;
    }
  }
  if (!name) {
    const plain = header.match(/filename\s*=\s*("([^"]*)"|[^;]+)/);
    name = plain ? (plain[2] ?? plain[1]).trim() : null;
  }

  const safe = name?.replace(/[/\\]/g, "_").trim();
  return safe ? safe : fallback;
}

/** Matches the backend's own name, leads-YYYY-MM-DD.csv, dated in UTC as it is. */
export function leadExportFilename(now: Date = new Date()): string {
  return `leads-${now.toISOString().slice(0, 10)}.csv`;
}

/** "invoice-NIV-2026-27-AB12CD.pdf": the invoice number made safe for a filename. */
export function invoicePdfFilename(invoiceNumber: string): string {
  const safe = invoiceNumber.replace(/[^A-Za-z0-9-]+/g, "-").replace(/^-+|-+$/g, "");
  return `invoice-${safe || "nivas"}.pdf`;
}

/** Browser-only: triggers a download of the blob under the given name. */
export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  // Revoked on the next tick: revoking synchronously can cancel the download
  // in some browsers before it has started reading the blob.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
