import { revalidatePath } from "next/cache";

import { getCities } from "@/lib/server/api";
import {
  configuredRevalidateKey,
  notFoundResponse,
  REVALIDATE_KEY_HEADER,
  REVALIDATE_RESPONSE_HEADERS,
  revalidateKeyMatches,
  warmUpPaths,
} from "@/lib/server/revalidate";

/** `POST /api/internal/revalidate`: the post-deploy warm-up (DEC-111). Server only, never cached. */
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  const key = configuredRevalidateKey();
  if (!key || !revalidateKeyMatches(request.headers.get(REVALIDATE_KEY_HEADER), key)) return notFoundResponse();

  const cities = await getCities().catch(() => null);
  const paths = warmUpPaths(cities?.ok ? cities.data.map((city) => city.slug) : null);
  for (const { path, type } of paths) revalidatePath(path, type);
  return Response.json({ revalidated: paths.map(({ path }) => path) }, { headers: REVALIDATE_RESPONSE_HEADERS });
}

// Every other method answers like a missing route (no 405 that would show the route exists).
export const GET = notFoundResponse;
export const HEAD = notFoundResponse;
export const PUT = notFoundResponse;
export const PATCH = notFoundResponse;
export const DELETE = notFoundResponse;
export const OPTIONS = notFoundResponse;
