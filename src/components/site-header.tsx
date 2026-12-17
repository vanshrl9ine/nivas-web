"use client";

import Link from "next/link";
import { useState } from "react";
import { usePathname } from "next/navigation";
import {
  Bookmark,
  Building2,
  Heart,
  Inbox,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  User,
} from "lucide-react";

import { NotificationBell } from "@/components/notifications/notification-bell";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import type { Role } from "@/lib/api/types";
import { useAuth } from "@/lib/auth-context";
import { activeNavHref } from "@/lib/nav";
import { cn } from "@/lib/utils";
import { newListingHref } from "@/lib/post-listing-source";

const NAV_LINKS = [
  { href: "/search", label: "Search", icon: Search },
  { href: "/shortlist", label: "Shortlist", icon: Heart, requiresAuth: true },
  { href: "/saved-searches", label: "Saved searches", icon: Bookmark, requiresAuth: true },
  {
    href: "/dashboard",
    label: "My listings",
    icon: LayoutDashboard,
    requiresOwner: true,
    // Plans and orders live under /dashboard too, but are not listings.
    sections: ["/dashboard/listings"],
  },
  { href: "/dashboard/leads", label: "Enquiries", icon: Inbox, requiresOwner: true },
];

export function SiteHeader() {
  const { user, loading, logout, isOwner } = useAuth();
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);

  const visibleLinks = NAV_LINKS.filter((link) => {
    if (link.requiresOwner) return isOwner;
    if (link.requiresAuth) return Boolean(user);
    return true;
  });
  const activeHref = activeNavHref(pathname, visibleLinks);

  return (
    <header className="sticky top-0 z-50 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-2 px-4 md:gap-6">
        {/* Below md the links move into a menu: five of them, the bell and
            the account button do not fit across a phone. */}
        <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon" className="md:hidden" aria-label="Open menu">
              <Menu className="size-5" />
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="w-72 p-4">
            <SheetHeader className="p-0">
              <SheetTitle>Menu</SheetTitle>
            </SheetHeader>
            <nav aria-label="Main" className="mt-4 flex flex-col gap-1">
              {visibleLinks.map((link) => (
                <Button
                  key={link.href}
                  asChild
                  variant="ghost"
                  className={cn(
                    "justify-start",
                    link.href === activeHref && "bg-accent text-accent-foreground",
                  )}
                >
                  <Link
                    href={link.href}
                    aria-current={link.href === activeHref ? "page" : undefined}
                    onClick={() => setMenuOpen(false)}
                  >
                    <link.icon className="size-4" />
                    {link.label}
                  </Link>
                </Button>
              ))}
            </nav>
          </SheetContent>
        </Sheet>

        <Link href="/" className="flex shrink-0 items-center gap-2 font-semibold">
          <Building2 className="size-5" />
          <span>Nivas</span>
        </Link>

        <nav aria-label="Main" className="hidden min-w-0 flex-1 items-center gap-1 md:flex">
          {visibleLinks.map((link) => {
            const active = link.href === activeHref;
            return (
              <Button
                key={link.href}
                asChild
                variant="ghost"
                size="sm"
                className={cn(active && "bg-accent text-accent-foreground")}
              >
                <Link href={link.href} aria-current={active ? "page" : undefined}>
                  <link.icon className="size-4" />
                  {/* Icons only until there is room; the name stays for
                      screen readers (display:none would remove it). */}
                  <span className="sr-only lg:not-sr-only">{link.label}</span>
                </Link>
              </Button>
            );
          })}
        </nav>
        <div className="flex-1 md:hidden" />

        {/* Renders a placeholder rather than the signed-out state while the
            session is being restored, so a signed-in user never sees a
            "Sign in" button flash on every page load. */}
        {loading ? (
          <Skeleton className="h-9 w-24" />
        ) : user ? (
          <div className="flex shrink-0 items-center gap-1">
            <NotificationBell />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={`Account: ${user.fullName ?? user.email ?? user.phone ?? "you"}`}
                >
                  <User className="size-4" />
                  <span className="hidden max-w-32 truncate lg:inline">
                    {user.fullName ?? user.email ?? user.phone}
                  </span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel className="font-normal">
                  <div className="truncate text-sm font-medium">{user.fullName ?? "Account"}</div>
                  {/* A phone sign-in account may have no email at all. */}
                  <div className="truncate text-xs text-muted-foreground">
                    {user.email ?? user.phone}
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground">{roleLabel(user.role)}</div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                {isOwner && (
                  <>
                    <DropdownMenuItem asChild>
                      <Link href={newListingHref("header")}>List a property</Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <Link href="/dashboard/plans">Plans</Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <Link href="/dashboard/orders">Orders and invoices</Link>
                    </DropdownMenuItem>
                  </>
                )}
                <DropdownMenuItem asChild>
                  <Link href="/account">Account</Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link href="/enquiries">My enquiries</Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link href="/notifications">Notifications</Link>
                </DropdownMenuItem>
                {user.role === "ADMIN" && (
                  <DropdownMenuItem asChild>
                    <Link href="/admin">Moderation</Link>
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => void logout()}>
                  <LogOut className="size-4" />
                  Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ) : (
          <div className="flex shrink-0 items-center gap-2">
            <Button asChild variant="ghost" size="sm">
              <Link href="/login">Sign in</Link>
            </Button>
            <Button asChild size="sm">
              <Link href="/post-property">
                <span className="sm:hidden">Post free</span>
                <span className="hidden sm:inline">Post property — free</span>
              </Link>
            </Button>
          </div>
        )}
      </div>
    </header>
  );
}

const ROLE_LABELS: Record<Role, string> = {
  SEEKER: "Home seeker",
  OWNER: "Owner",
  AGENT: "Agent",
  ADMIN: "Nivas admin",
};

/** The account menu's role line in words, never the raw enum (PM-SELLER-09). */
export function roleLabel(role: Role | string): string {
  return ROLE_LABELS[role as Role] ?? "Account";
}
