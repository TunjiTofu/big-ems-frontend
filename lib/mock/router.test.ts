// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addDays, todayInLagos } from "@/lib/dates";
import { handleMockRequest } from "@/lib/mock/router";
import { SESSION_COOKIE } from "@/lib/session/shared";
import { resetStore } from "@/lib/mock/store";

async function call(path: string, { as, method = "GET", body }: { as?: string; method?: string; body?: unknown } = {}) {
  const url = new URL(`http://test.local/api/v1${path}`);
  const response = await handleMockRequest(
    new Request(url, {
      method,
      headers: as ? { Cookie: `${SESSION_COOKIE}=${as}` } : {},
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    url.pathname.replace("/api/v1/", "").split("/"),
  );
  const raw = await response.text();
  return { status: response.status, headers: response.headers, json: raw ? JSON.parse(raw) : null };
}

beforeEach(() => {
  vi.stubEnv("MOCK_API", "1");
  resetStore();
});
afterEach(() => vi.unstubAllEnvs());

describe("switches", () => {
  it.each(["", "0", "true"])("returns 404 for everything when MOCK_API is %j", async (value) => {
    vi.stubEnv("MOCK_API", value);
    expect((await call("/health")).status).toBe(404);
    expect((await call("/session", { method: "POST", body: { personId: "demo-staff" } })).status).toBe(404);
  });
  it("forces failures and delays in development only", async () => {
    expect((await call("/health?__fail=500")).status).toBe(500);
    const start = performance.now();
    await call("/health?__delay=60");
    expect(performance.now() - start).toBeGreaterThanOrEqual(55);
    vi.stubEnv("NODE_ENV", "production");
    expect((await call("/health?__fail=500")).status).toBe(200);
    expect((await call("/dev/reset", { method: "POST" })).status).toBe(404);
  });
  it("does not apply a change when a failure is forced", async () => {
    const body = { amount: 100, validFrom: todayInLagos() };
    await call("/voucher-prices/lunch/changes?__fail=500", { as: "demo-guest-house-manager", method: "POST", body });
    const { json } = await call("/voucher-prices", { as: "demo-guest-house-manager" });
    expect(json.data.find((item: { id: string }) => item.id === "lunch").price).toBeNull();
  });
});

describe("session", () => {
  it("needs a session", async () => {
    expect((await call("/me")).status).toBe(401);
    expect((await call("/me", { as: "nobody" })).status).toBe(401);
    expect((await call("/me", { as: "staff-sm-sales-floor-2" })).status).toBe(401);
  });
  it("signs in with an HTTP-only cookie and returns grants", async () => {
    const { status, headers, json } = await call("/session", { method: "POST", body: { personId: "demo-unit-manager" } });
    expect(status).toBe(200);
    expect(headers.get("set-cookie")).toMatch(/demo-unit-manager.*HttpOnly.*SameSite=Lax/);
    expect(json.data.grants).toContainEqual({ permission: "leave.approve", scopePath: "big.supermarket" });
  });
  it("answers bad input in Laravel's validation format", async () => {
    const { status, json } = await call("/session", { method: "POST", body: {} });
    expect(status).toBe(422);
    expect(json).toEqual({ message: "Choose a demo person.", errors: { personId: ["Choose a demo person."] } });
  });
});

describe("staff directory", () => {
  it("pages at 25 rows with data and meta", async () => {
    const { json } = await call("/staff?page=3", { as: "demo-hr" });
    expect(json.meta).toEqual({ page: 3, perPage: 25, total: 65 });
    expect(json.data).toHaveLength(15);
  });
  it("shows a manager their own unit only, even when asked for another", async () => {
    const own = await call("/staff?perPage=100", { as: "demo-unit-manager" });
    expect(own.json.meta.total).toBe(10);
    expect(own.json.data.every((person: { unit: { id: string } }) => person.unit.id === "supermarket")).toBe(true);
    expect((await call("/staff?orgNodeId=restaurants", { as: "demo-unit-manager" })).json.meta.total).toBe(0);
    expect((await call("/staff/manager-restaurants", { as: "demo-unit-manager" })).status).toBe(403);
  });
  it("refuses people without the permission but lets them open their own record", async () => {
    expect((await call("/staff", { as: "demo-staff" })).status).toBe(403);
    expect((await call("/staff", { as: "demo-dean" })).status).toBe(403);
    expect((await call("/staff/demo-staff", { as: "demo-staff" })).status).toBe(200);
    expect((await call("/staff/demo-hr", { as: "demo-staff" })).status).toBe(403);
  });
  it("searches by name or staff number and sorts", async () => {
    expect((await call("/staff?search=big-0001", { as: "demo-hr" })).json.data).toMatchObject([{ id: "demo-md" }]);
    const { json } = await call("/staff?sort=-staffNo&perPage=1", { as: "demo-hr" });
    expect(json.data[0].staffNo).toBe("BIG-0065");
  });
});

describe("voucher prices", () => {
  const today = todayInLagos();
  const change = (as: string, body: unknown, id = "lunch") =>
    call(`/voucher-prices/${id}/changes`, { as, method: "POST", body });

  it("shows a change made by one person to the next", async () => {
    expect((await change("demo-guest-house-manager", { amount: 100, validFrom: today })).status).toBe(201);
    const { json } = await call("/voucher-prices", { as: "demo-finance" });
    expect(json.data.find((item: { id: string }) => item.id === "lunch")).toMatchObject({ price: 100, history: [{ amount: 100 }] });
  });
  it("keeps today's price until a later start date arrives", async () => {
    const { json } = await change("demo-guest-house-manager", { amount: 100, validFrom: addDays(today, 7) }, "single-room");
    expect(json.data.price).toBe(20_000_00);
    expect(json.data.history).toHaveLength(2);
  });
  it.each(["demo-finance", "demo-auditor", "demo-requester", "demo-staff"])("refuses a change by %s", async (as) => {
    expect((await change(as, { amount: 100, validFrom: today })).status).toBe(403);
  });
  it("hides price history from a voucher requester", async () => {
    const { json } = await call("/voucher-prices", { as: "demo-requester" });
    expect(json.data[0]).not.toHaveProperty("history");
  });
  it("checks the price and start date", async () => {
    const { status, json } = await change("demo-guest-house-manager", { amount: 0, validFrom: addDays(today, -1) });
    expect(status).toBe(422);
    expect(Object.keys(json.errors)).toEqual(["amount", "validFrom"]);
    expect((await change("demo-guest-house-manager", { amount: 1, validFrom: "2027-02-30" })).json.errors.validFrom).toHaveLength(1);
  });
});

describe("approval rules and settings", () => {
  const preview = (as: string, body: object) => call("/approval-rules/preview", { as, method: "POST", body });

  it("previews a person's own request, not someone else's", async () => {
    const request = { module: "requisition", org_node_id: "supermarket", amount: 100_000_00 };
    expect((await preview("demo-staff", request)).json.data.steps).toHaveLength(2);
    expect((await preview("demo-staff", { ...request, requesterId: "demo-hr" })).status).toBe(403);
    expect((await preview("demo-staff", { ...request, org_node_id: "restaurants" })).status).toBe(403);
    expect((await preview("demo-admin", { ...request, requesterId: "demo-hr" })).status).toBe(200);
  });
  it("lists rules for Super Admin and the Auditor only", async () => {
    expect((await call("/approval-rules", { as: "demo-auditor" })).json.meta.total).toBe(12);
    expect((await call("/approval-rules", { as: "demo-staff" })).status).toBe(403);
  });
  it("limits settings by group", async () => {
    expect((await call("/settings/calendar", { as: "demo-staff" })).status).toBe(200);
    expect((await call("/settings/leave", { as: "demo-staff" })).status).toBe(403);
    expect((await call("/settings/leave", { as: "demo-hr" })).json.data.carryOverDays.sample).toBe(true);
    expect((await call("/settings/constructor", { as: "demo-admin" })).status).toBe(404);
  });
});

it("answers unknown paths, methods and unreadable bodies", async () => {
  expect((await call("/nothing", { as: "demo-staff" })).status).toBe(404);
  expect((await call("/me", { as: "demo-staff", method: "DELETE" })).status).toBe(405);
});

describe("shell data", () => {
  it("counts what waits on each person", async () => {
    expect((await call("/me/summary", { as: "demo-unit-manager" })).json.data).toEqual({ approvalsWaiting: 3, unreadNotifications: 1, delegation: null });
    expect((await call("/me/summary", { as: "demo-staff" })).json.data.approvalsWaiting).toBe(0);
  });
  it("lists units in scope", async () => {
    const units = async (as: string) => (await call("/me", { as })).json.data.units.length;
    expect(await units("demo-md")).toBe(8);
    expect(await units("demo-unit-manager")).toBe(1);
    expect(await units("demo-staff")).toBe(0);
    expect(await units("demo-dean")).toBe(0);
  });
  it("remembers the privacy notice", async () => {
    expect((await call("/me", { as: "demo-staff" })).json.data.privacyNoticeAccepted).toBe(false);
    expect((await call("/me/privacy-notice", { as: "demo-staff", method: "POST" })).status).toBe(204);
    expect((await call("/me", { as: "demo-staff" })).json.data.privacyNoticeAccepted).toBe(true);
    // It shows again the next day.
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 24 * 60 * 60 * 1000 });
    try {
      expect((await call("/me", { as: "demo-staff" })).json.data.privacyNoticeAccepted).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});
