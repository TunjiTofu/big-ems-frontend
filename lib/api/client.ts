import type { FieldErrors } from "@/lib/api/types";

const UNREACHABLE = "BIG-EMS could not be reached. Check your connection and try again.";
const UNEXPECTED = "Something went wrong on our side. Try again in a moment.";

/** `status` is 0 when no answer arrived at all. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly errors: FieldErrors = {},
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export type ApiOptions = {
  baseUrl?: string;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  /** Lets the request finish after the page is closed. For small bodies only. */
  keepalive?: boolean;
  /** Development switches to pass on: `__delay` and `__fail`. */
  dev?: Record<string, string>;
};

type QueryValue = string | number | boolean | null | undefined;
type RequestInput = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  query?: Record<string, QueryValue>;
  body?: unknown;
};

const DEV_SWITCHES = ["__delay", "__fail"];

/** Copies `?__delay` and `?__fail` from a page address. Always empty in production. */
export function devSwitches(search: URLSearchParams): Record<string, string> {
  if (process.env.NODE_ENV === "production") return {};
  return Object.fromEntries(
    DEV_SWITCHES.flatMap((name) => {
      const value = search.get(name);
      return value === null ? [] : [[name, value]];
    }),
  );
}

function buildUrl(path: string, query: RequestInput["query"], options: ApiOptions): string {
  const base = options.baseUrl ?? process.env.NEXT_PUBLIC_API_BASE_URL ?? "/api/v1";
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null && value !== "") params.set(key, String(value));
  }
  const dev =
    options.dev ??
    (typeof window === "undefined"
      ? {}
      : devSwitches(new URLSearchParams(window.location.search)));
  for (const [key, value] of Object.entries(dev)) params.set(key, value);
  const search = params.toString();
  return `${base.replace(/\/$/, "")}${path}${search ? `?${search}` : ""}`;
}

/** The address of a file, for a picture, a download link or the PDF viewer. The session cookie goes with it. */
export const fileUrl = (path: string, query?: RequestInput["query"]) => buildUrl(path, query, { dev: {} });

/** The only place that calls `fetch`. Screens use the typed functions beside this file. */
export async function request<T>(
  path: string,
  { method = "GET", query, body }: RequestInput = {},
  options: ApiOptions = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(buildUrl(path, query, options), {
      method,
      headers: {
        Accept: "application/json",
        // The browser sets the type of a form itself, with its boundary.
        ...(body === undefined || body instanceof FormData ? {} : { "Content-Type": body instanceof Blob ? "application/octet-stream" : "application/json" }),
        ...options.headers,
      },
      body: body === undefined || body instanceof FormData || body instanceof Blob ? body : JSON.stringify(body),
      credentials: "include",
      cache: "no-store",
      keepalive: options.keepalive,
      signal: options.signal,
    });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw new ApiError(0, UNREACHABLE);
  }

  if (response.status === 204) return undefined as T;
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const { message, errors } = (payload ?? {}) as { message?: string; errors?: FieldErrors };
    throw new ApiError(response.status, message || UNEXPECTED, errors);
  }
  if (payload === null) throw new ApiError(response.status, UNEXPECTED);
  return payload as T;
}
