import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ApiError } from "@/lib/api/client";
import { publishCheckProblems } from "@/lib/moderation";

import { PublishCheckProblems } from "./action-dialogs";

const failed = new ApiError({
  status: 409,
  code: "publish_check_failed",
  detail: "The listing fails the publish checks",
  errors: [
    { field: "description", code: "contact_details_in_text", message: "x" },
    { field: "images[0].caption", code: "contact_details_in_text", message: "x" },
    { field: "listing", code: "duplicate_own_listing", message: "dup" },
    { field: "reraId", code: "project_rera_required", message: "rera" },
    { field: "description", code: "contact_details_in_text", message: "x" },
  ],
});

describe("restore and dismiss: 409 publish_check_failed (BE1)", () => {
  it("lists each failed check once, in our words", () => {
    expect(publishCheckProblems(failed)).toEqual([
      "Contact details can't go in the description. Seekers reach you through Nivas.",
      "This photo's caption has contact details. Remove the caption: seekers reach you through Nivas.",
      "You already have this home live.",
      "Homes under construction in this state need the project's RERA registration number.",
    ]);
  });

  it("falls back to the detail without errors, and ignores other errors", () => {
    expect(
      publishCheckProblems(
        new ApiError({ status: 409, code: "publish_check_failed", detail: "Fails the checks" }),
      ),
    ).toEqual(["Fails the checks"]);
    expect(
      publishCheckProblems(new ApiError({ status: 409, code: "invalid_state", detail: "No" })),
    ).toBeNull();
    expect(publishCheckProblems(new Error("network"))).toBeNull();
  });

  it("shows the moderator the failed checks in the dialog", () => {
    const markup = renderToStaticMarkup(
      createElement(PublishCheckProblems, { problems: publishCheckProblems(failed) }),
    );
    expect(markup).toContain("data-publish-check-failed");
    expect(markup).toContain("fails the publish checks");
    expect(markup).toContain("You already have this home live.");
    expect(renderToStaticMarkup(createElement(PublishCheckProblems, { problems: null }))).toBe("");
  });
});
