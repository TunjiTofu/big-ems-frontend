import { type NextRequest, NextResponse } from "next/server";
import { PATH_HEADER, SESSION_COOKIE, signInAddress } from "@/lib/session/shared";

/** A quick first check. The API and the suite layout make the real decision. */
export function proxy(request: NextRequest) {
  const path = `${request.nextUrl.pathname}${request.nextUrl.search}`;
  if (!request.cookies.has(SESSION_COOKIE)) {
    return NextResponse.redirect(new URL(signInAddress(path), request.nextUrl));
  }
  const headers = new Headers(request.headers);
  headers.set(PATH_HEADER, path);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  // Everything except the API, sign-in, the public pages, /dev and files.
  matcher: ["/((?!api/|_next/|sign-in|verify/|shared/|dev/|.*\\.[a-z0-9]+$).*)"],
};
