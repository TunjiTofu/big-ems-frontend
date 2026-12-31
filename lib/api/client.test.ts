import { afterEach, expect, it, vi } from "vitest";
import { ApiError, request } from "@/lib/api/client";

const mockFetch = (implementation: () => Promise<Response>) => {
  const mock = vi.fn<typeof fetch>(implementation);
  vi.stubGlobal("fetch", mock);
  return mock;
};
afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

it("builds the address, leaves out empty filters and passes on dev switches", async () => {
  const mock = mockFetch(async () => Response.json({ data: [] }));
  window.history.replaceState(null, "", "/staff?__delay=2000&tab=all");
  await request("/staff", { query: { search: "", page: 2, status: undefined } });
  expect(mock.mock.calls[0][0]).toBe("/api/v1/staff?page=2&__delay=2000");
});
it("uses another base address when given one", async () => {
  const mock = mockFetch(async () => Response.json({ data: [] }));
  await request("/me", {}, { baseUrl: "https://api.example.com/api/v1/" });
  expect(mock.mock.calls[0][0]).toBe("https://api.example.com/api/v1/me");
});
it("carries validation errors by field", async () => {
  mockFetch(async () => Response.json({ message: "Check it.", errors: { amount: ["Too low."] } }, { status: 422 }));
  await expect(request("/x")).rejects.toMatchObject({ status: 422, message: "Check it.", errors: { amount: ["Too low."] } });
});
it("explains a lost connection and an unreadable answer", async () => {
  mockFetch(async () => { throw new TypeError("Failed to fetch"); });
  await expect(request("/x")).rejects.toMatchObject({ status: 0, message: expect.stringMatching(/Check your connection/) });
  mockFetch(async () => new Response("<html>", { status: 502 }));
  await expect(request("/x")).rejects.toBeInstanceOf(ApiError);
});
