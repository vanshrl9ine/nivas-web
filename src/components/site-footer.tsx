/**
 * LOCAL STUB, written by fe1 in FE1-00 so the root layout compiles in wave 0.
 * fe2 owns this file (FE2-00 stub, FE2-09 real footer). At integration, take
 * fe2's version and drop this one. Contract (backlog §1.4): `<SiteFooter />`, no props.
 *
 * Renders exactly the footer the root layout had before, so no page changes.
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
