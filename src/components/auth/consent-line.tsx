import Link from "next/link";

/**
 * The consent sentence under every form that creates an account or sends a
 * code (FE2-09, PD-20): what the visitor agrees to, with the documents linked.
 */
export function ConsentLine({ action }: { action: string }) {
  return (
    <p className="text-center text-xs text-muted-foreground">
      By {action}, you agree to the{" "}
      <Link href="/terms" className="underline underline-offset-4">
        Terms of use
      </Link>{" "}
      and the{" "}
      <Link href="/privacy" className="underline underline-offset-4">
        Privacy policy
      </Link>
      .
    </p>
  );
}

/** The seller roles a sign-up can ask for, from `?role=` (FE1-19 sends OWNER or AGENT). */
export function roleFromQuery(value: string | null): "SEEKER" | "OWNER" | "AGENT" {
  return value === "OWNER" || value === "AGENT" ? value : "SEEKER";
}
