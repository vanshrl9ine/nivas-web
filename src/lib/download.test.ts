import { describe, expect, it } from "vitest";

import {
  filenameFromContentDisposition,
  invoicePdfFilename,
  leadExportFilename,
} from "@/lib/download";

describe("filenameFromContentDisposition", () => {
  it("reads the quoted filename the lead export sends", () => {
    expect(
      filenameFromContentDisposition('attachment; filename="leads-2026-12-16.csv"', "fallback.csv"),
    ).toBe("leads-2026-12-16.csv");
  });

  it("reads an unquoted filename", () => {
    expect(filenameFromContentDisposition("attachment; filename=report.csv", "x.csv")).toBe(
      "report.csv",
    );
  });

  it("prefers the RFC 6266 extended form", () => {
    expect(
      filenameFromContentDisposition(
        "attachment; filename=\"plain.csv\"; filename*=UTF-8''%E0%A4%B2%E0%A5%80%E0%A4%A1.csv",
        "x.csv",
      ),
    ).toBe("लीड.csv");
  });

  it("falls back when the header is missing, which CORS usually makes it", () => {
    expect(filenameFromContentDisposition(null, "leads-2026-12-16.csv")).toBe(
      "leads-2026-12-16.csv",
    );
    expect(filenameFromContentDisposition("attachment", "x.csv")).toBe("x.csv");
  });

  it("does not let a header pick a directory", () => {
    expect(filenameFromContentDisposition('attachment; filename="../../etc/passwd"', "x.csv")).toBe(
      ".._.._etc_passwd",
    );
  });

  it("survives a malformed percent-encoding", () => {
    expect(
      filenameFromContentDisposition(
        "attachment; filename*=UTF-8''%E0%A4; filename=\"ok.csv\"",
        "x.csv",
      ),
    ).toBe("ok.csv");
  });
});

describe("leadExportFilename", () => {
  it("dates the file in UTC, as the backend does", () => {
    // 11pm on the 16th in New York is already the 17th in UTC.
    expect(leadExportFilename(new Date("2026-12-17T04:00:00Z"))).toBe("leads-2026-12-17.csv");
  });
});

describe("invoicePdfFilename (FE2-24)", () => {
  it("turns the invoice number into a safe filename", () => {
    expect(invoicePdfFilename("NIV/2026-27/AB12CD")).toBe("invoice-NIV-2026-27-AB12CD.pdf");
    expect(invoicePdfFilename("../../x")).toBe("invoice-x.pdf");
    expect(invoicePdfFilename("///")).toBe("invoice-nivas.pdf");
  });
});
