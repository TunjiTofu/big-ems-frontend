import "server-only";
import { io } from "next/cache";
import { cookies } from "next/headers";
import { type ApiOptions, devSwitches } from "@/lib/api/client";

/**
 * Options for calling lib/api from a Server Component: an absolute address and the visitor's
 * session cookie.
 *
 *   const me = await getMe(await serverApi(await searchParams));
 */
export async function serverApi(
  searchParams: Record<string, string | string[] | undefined> = {},
): Promise<ApiOptions> {
  // First, so that nothing here runs before there is a request: cookies alone can resolve during
  // a prefetch, and the call to the API reads the clock.
  await io();
  const cookie = (await cookies()).toString();
  const base = process.env.NEXT_PUBLIC_API_BASE_URL ?? "/api/v1";
  const appUrl = process.env.APP_URL;
  if (base.startsWith("/") && !appUrl) {
    throw new Error("Set APP_URL, or make NEXT_PUBLIC_API_BASE_URL a full address.");
  }
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(searchParams)) {
    if (typeof value === "string") search.set(key, value);
  }
  return {
    baseUrl: base.startsWith("/") ? new URL(base, appUrl).toString() : base,
    headers: { Cookie: cookie },
    dev: devSwitches(search),
  };
}
