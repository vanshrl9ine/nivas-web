import Link from "next/link";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { track } from "@/lib/analytics";

/**
 * An empty list that says what it is for and what to do next (F-18), rather
 * than a bare "Nothing here". The action is counted as `empty_state_action`.
 */
export function EmptyState({
  title,
  children,
  action,
  className = "py-16",
}: {
  title: string;
  /** Why this page is worth coming back to. */
  children?: ReactNode;
  action?: { href: string; label: string; icon?: ReactNode; name: string };
  className?: string;
}) {
  return (
    <div className={`rounded-lg border border-dashed px-4 text-center ${className}`}>
      <p className="font-medium">{title}</p>
      <div className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">{children}</div>
      {action && (
        <Button asChild className="mt-4">
          <Link
            href={action.href}
            onClick={() => track("empty_state_action", { action: action.name })}
          >
            {action.icon}
            {action.label}
          </Link>
        </Button>
      )}
    </div>
  );
}
