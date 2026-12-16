/**
 * The site-wide footer, rendered by the root layout (fe1 mounts it).
 *
 * Wave-0 stub: the same footer the layout shows today, so mounting it changes
 * nothing. FE2-09 adds the legal and safety links, launch-city rent and buy
 * links, "Post property free" and "Cookie settings".
 */
export function SiteFooter() {
  return (
    <footer className="border-t py-6">
      <div className="mx-auto max-w-7xl px-4 text-sm text-muted-foreground">
        © Nivas. Homes to rent and buy across India.
      </div>
    </footer>
  );
}
