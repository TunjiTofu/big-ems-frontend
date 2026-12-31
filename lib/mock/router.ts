import { addAudit, noteFor } from "@/lib/mock/audit";
import { routes } from "@/lib/mock/handlers";
import { HttpError, type MockRoute, type Result, notFound, readSession, unauthenticated } from "@/lib/mock/http";
import { getStore } from "@/lib/mock/store";

const MAX_DELAY_MS = 10_000;

function matchPath(pattern: string, segments: string[]): Record<string, string> | null {
  const parts = pattern.slice(1).split("/");
  if (parts.length !== segments.length) return null;
  const params: Record<string, string> = {};
  for (const [index, part] of parts.entries()) {
    if (part.startsWith(":")) params[part.slice(1)] = segments[index];
    else if (part !== segments[index]) return null;
  }
  return params;
}

function findRoute(method: string, segments: string[], isDevelopment: boolean) {
  const matches = routes.flatMap((route) => {
    if (route.devOnly && !isDevelopment) return [];
    const params = matchPath(route.path, segments);
    return params ? [{ route, params }] : [];
  });
  if (matches.length === 0) throw notFound();
  // An exact address wins over one with a parameter: /files/bin is not a file.
  const mine = matches.filter(({ route }) => route.method === method).sort((a, b) => Object.keys(a.params).length - Object.keys(b.params).length);
  const [match] = mine;
  if (!match) throw new HttpError(405, "This action is not available here.");
  return match;
}

/** `?__delay=2000` and `?__fail=500`, so loading and error states can be reviewed. */
async function applyDevSwitches(query: URLSearchParams) {
  const delay = Number(query.get("__delay"));
  if (delay > 0) {
    await new Promise((resolve) => setTimeout(resolve, Math.min(delay, MAX_DELAY_MS)));
  }
  const status = Number(query.get("__fail"));
  if (Number.isInteger(status) && status >= 400 && status <= 599) {
    throw new HttpError(status, `Test failure ${status}, requested with __fail.`);
  }
}

async function readBody(request: Request): Promise<unknown> {
  if (request.headers.get("Content-Type") === "application/octet-stream") return new Uint8Array(await request.arrayBuffer());
  if (request.headers.get("Content-Type")?.startsWith("multipart/form-data")) {
    const file = (await request.formData()).get("file");
    return file instanceof File ? { name: file.name, size: file.size } : {};
  }
  const raw = await request.text();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new HttpError(400, "The request could not be read.");
  }
}

function run(route: MockRoute, request: Request, base: Parameters<Extract<MockRoute, { public: true }>["handle"]>[0]): Result {
  const { store, params, body } = base;
  const session = route.public ? null : readSession(store, request);
  if (!route.public && !session) throw unauthenticated();
  // An answer says who acted when nobody was signed in yet, as at sign-in.
  const result = route.public ? route.handle(base) : route.handle({ ...base, session: session! });
  const note = result.audit ?? (route.method === "GET" ? null : noteFor(store, `${route.method} ${route.path}`, params, body, result.body));
  for (const entry of note ? [note].flat() : []) addAudit(store, session?.person.id ?? result.actorId ?? null, entry);
  return result;
}

/** Answers `/api/v1/...`. `segments` is the path after `/api/v1`, already decoded. */
export async function handleMockRequest(request: Request, segments: string[]): Promise<Response> {
  const isDevelopment = process.env.NODE_ENV !== "production";
  const headers = { "Cache-Control": "no-store" };
  try {
    if (process.env.MOCK_API !== "1") throw notFound();
    const query = new URL(request.url).searchParams;
    const { route, params } = findRoute(request.method, segments, isDevelopment);
    if (isDevelopment) await applyDevSwitches(query);
    const body = request.method === "GET" ? undefined : await readBody(request);
    const result = run(route, request, { store: getStore(), params, query, body });
    if (result.file) {
      const { bytes, type, name, download } = result.file;
      return new Response(bytes, {
        headers: { ...headers, "Content-Type": type, "Content-Disposition": `${download ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(name)}`, "X-Content-Type-Options": "nosniff" },
      });
    }
    const init = { status: result.status ?? 200, headers: { ...headers, ...result.headers } };
    return result.body === undefined
      ? new Response(null, init)
      : Response.json(result.body, init);
  } catch (error) {
    if (!(error instanceof HttpError)) throw error;
    return Response.json(
      { message: error.message, ...(error.errors ? { errors: error.errors } : {}) },
      { status: error.status, headers },
    );
  }
}
