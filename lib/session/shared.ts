/**
 * Sessions live behind three functions: `getSession` (server.ts), `signIn` and `signOut`
 * (client.ts). Keycloak replaces the insides of this folder and nothing else.
 */
export const SESSION_COOKIE = "big_ems_demo_session";
/** Set by proxy.ts so that a layout can send the person back after signing in. */
export const PATH_HEADER = "x-big-ems-path";

/** Only addresses inside this app. Anything else, such as `//example.com`, becomes home. */
export function safeReturnPath(path: string | null | undefined): string {
  if (!path || !path.startsWith("/") || /^\/[/\\]/.test(path) || /[\\\u0000-\u001f]/.test(path)) return "/";
  return path === "/sign-in" || path.startsWith("/sign-in?") ? "/" : path;
}

export function signInAddress(returnTo?: string | null, reason?: "idle"): string {
  const params = new URLSearchParams();
  const next = safeReturnPath(returnTo);
  if (next !== "/") params.set("next", next);
  if (reason) params.set("reason", reason);
  return params.size ? `/sign-in?${params}` : "/sign-in";
}
