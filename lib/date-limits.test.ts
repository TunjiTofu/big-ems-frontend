import { describe, expect, it } from "vitest";
import { dateProblem, dateWithin } from "./date-limits";

const today = "2026-12-28";
describe("dateProblem", () => {
  it("takes both ends of the limits", () => {
    for (const date of ["2026-12-20", "2026-12-24", today]) expect(dateProblem(date, { min: "2026-12-20", max: today }, today)).toBeNull();
    expect(dateProblem("2030-01-01", {}, today)).toBeNull();
  });
  it("says what is wrong and which date to choose", () => {
    expect(dateProblem("2027-01-04", { max: today }, today)).toBe("This date is in the future. Choose today or earlier.");
    expect(dateProblem("2026-12-27", { min: today }, today)).toBe("This date is in the past. Choose today or later.");
    expect(dateProblem("2026-12-27", { min: today, max: today }, today)).toBe("This date is too early. Choose today or later.");
    expect(dateProblem("2026-12-19", { min: "2026-12-20" }, today)).toBe("This date is too early. Choose 20 Dec 2026 or later.");
    expect(dateProblem("2027-02-01", { max: "2027-01-10" }, today)).toBe("This date is too late. Choose 10 Jan 2027 or earlier.");
    expect(dateProblem(today, { max: "2026-12-27" }, today)).toBe("This date is too late. Choose 27 Dec 2026 or earlier.");
  });
  it("checks a form value", () => {
    const schema = dateWithin("Enter a date.", { max: "2026-01-31" });
    expect(schema.safeParse(null).error?.issues[0].message).toBe("Enter a date.");
    expect(schema.safeParse("2026-02-01").success).toBe(false);
    expect(schema.safeParse("2026-01-31").success).toBe(true);
  });
});
