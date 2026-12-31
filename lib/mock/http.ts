import { z } from "zod";
import type { FieldErrors, ListResponse } from "@/lib/api/types";
import { type Can, type Grant, createCan } from "@/lib/permissions";
import type { AuditNote } from "@/lib/mock/audit";
import { rolesOf } from "@/lib/mock/roles";
import { type MockStore, findNode, findPerson } from "@/lib/mock/store";
import { SESSION_COOKIE } from "@/lib/session/shared";
import type { MockPerson } from "@/lib/mock/seed/people";

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly errors?: FieldErrors,
  ) {
    super(message);
  }
}

export const unauthenticated = () => new HttpError(401, "Sign in to continue.");
export const forbidden = () => new HttpError(403, "You do not have permission to do this.");
export const notFound = () => new HttpError(404, "We could not find what you asked for.");

/** Laravel's validation format: HTTP 422 with a message and a list of texts per field. */
export const invalid = (errors: FieldErrors) =>
  new HttpError(422, Object.values(errors)[0]?.[0] ?? "Check the form and try again.", errors);

export function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const errors: FieldErrors = {};
  for (const issue of result.error.issues) {
    (errors[issue.path.join(".") || "form"] ??= []).push(issue.message);
  }
  throw invalid(errors);
}

export const text = (message: string) => z.string({ error: message }).trim().min(1, message);

export type Session = { person: MockPerson; grants: Grant[]; can: Can };

export function grantsFor(store: MockStore, person: MockPerson): Grant[] {
  const grants = new Map<string, Grant>();
  for (const { role, orgNodeId } of rolesOf(store, person)) {
    const scopePath = orgNodeId === null ? null : findNode(store, orgNodeId)?.path;
    if (scopePath === undefined) continue;
    for (const permission of role.permissions) {
      grants.set(`${permission}@${scopePath}`, { permission, scopePath });
    }
  }
  return [...grants.values()];
}

export function readSession(store: MockStore, request: Request): Session | null {
  const cookie = request.headers
    .get("cookie")
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${SESSION_COOKIE}=`));
  if (!cookie) return null;
  const person = findPerson(store, cookie.slice(SESSION_COOKIE.length + 1));
  if (!person?.demoRole || person.status !== "active" || store.accounts.get(person.id)?.blocked) return null;
  const grants = grantsFor(store, person);
  return { person, grants, can: createCan(person.id, grants) };
}

export const DEFAULT_PER_PAGE = 25;

export function paginate<T>(items: T[], query: URLSearchParams): ListResponse<T> {
  const read = (name: string, fallback: number, max: number) => {
    const value = Number(query.get(name) ?? fallback);
    return Number.isInteger(value) && value > 0 ? Math.min(value, max) : fallback;
  };
  const page = read("page", 1, Number.MAX_SAFE_INTEGER);
  const perPage = read("perPage", DEFAULT_PER_PAGE, 100);
  const start = (page - 1) * perPage;
  return {
    data: items.slice(start, start + perPage),
    meta: { page, perPage, total: items.length },
  };
}

export type Context = {
  store: MockStore;
  session: Session;
  params: Record<string, string>;
  query: URLSearchParams;
  body: unknown;
};
export type PublicContext = Omit<Context, "session">;

/** The bytes of a file, for a preview or a download. */
export type FileBody = { bytes: Uint8Array<ArrayBuffer>; type: string; name: string; download: boolean };
export type Result = { status?: number; body?: unknown; file?: FileBody; /** What to write in the audit log. Without it, `noteFor` decides. */ audit?: AuditNote | AuditNote[]; /** Who did it, for addresses that need no sign-in. */ actorId?: string; headers?: Record<string, string> };

type RouteBase = { method: string; path: string; devOnly?: boolean };
export type MockRoute = RouteBase &
  (
    | { public: true; handle: (context: PublicContext) => Result }
    | { public?: false; handle: (context: Context) => Result }
  );
