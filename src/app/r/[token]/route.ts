import { ensureRequestId } from "@/lib/server/api";
import { clientIpFrom, redirectResponse, resolveClick } from "@/lib/server/promotion-click";

/** `/r/{token}`: sponsored alert email click → listing (F-07). Never cached. */
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ token: string }> };

async function handle(request: Request, { params }: Context): Promise<Response> {
  const { token } = await params;
  const path = await resolveClick({
    token,
    method: request.method,
    userAgent: request.headers.get("user-agent"),
    secFetchUser: request.headers.get("sec-fetch-user"),
    requestId: ensureRequestId(request.headers),
    // Per-visitor click limits at the gateway (DEC-88, W2-QA1-BE1-2).
    clientIp: clientIpFrom(request.headers.get("x-forwarded-for")),
  });
  return redirectResponse(path);
}

export const GET = handle;
// Link scanners often send HEAD: forwarded with method HEAD, so analytics records no click.
export const HEAD = handle;
