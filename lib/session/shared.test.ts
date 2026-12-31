import { expect, it } from "vitest";
import { safeReturnPath, signInAddress } from "@/lib/session/shared";

it.each(["https://example.com", "//example.com", "/\\example.com", "javascript:alert(1)", "/a\nb", "", null, undefined, "/sign-in", "/sign-in?next=/x"])(
  "sends %j home", (path) => expect(safeReturnPath(path)).toBe("/"),
);
it("keeps addresses inside the app", () => {
  expect(safeReturnPath("/leave?tab=all&page=2")).toBe("/leave?tab=all&page=2");
  expect(signInAddress("/leave?tab=all", "idle")).toBe("/sign-in?next=%2Fleave%3Ftab%3Dall&reason=idle");
  expect(signInAddress("/")).toBe("/sign-in");
});
