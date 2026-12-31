import { expect, it } from "vitest";
import { createCan } from "@/lib/permissions";

const can = createCan("me", [
  { permission: "leave.create", scopePath: null },
  { permission: "staff.view", scopePath: "big.supermarket" },
]);

it("limits a scoped permission to its part of the organisation", () => {
  expect(can("staff.view", { orgPath: "big.supermarket" })).toBe(true);
  expect(can("staff.view", { orgPath: "big.supermarket.sm-checkout" })).toBe(true);
  expect(can("staff.view", { orgPath: "big.restaurants" })).toBe(false);
  expect(can("staff.view", { orgPath: "big" })).toBe(false);
  expect(can("staff.view", { orgPath: "big.supermarket-two" })).toBe(false);
});
it("limits an own-records permission to the person", () => {
  expect(can("leave.create", { personId: "me" })).toBe(true);
  expect(can("leave.create", { personId: "other" })).toBe(false);
  expect(can("leave.create", { orgPath: "big" })).toBe(false);
});
it("answers menu questions without a scope", () => {
  expect(can("staff.view")).toBe(true);
  expect(can("audit.view")).toBe(false);
});
