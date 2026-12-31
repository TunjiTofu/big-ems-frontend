import { describe, expect, it } from "vitest";
import { formatDate, formatDateRange, formatDateTime, formatMoney, formatRelativeTime, parseMoney } from "@/lib/format";
import { isCalendarDate, todayInLagos } from "@/lib/dates";

describe("money", () => {
  it("shows naira, and kobo only when not zero", () => {
    expect(formatMoney(3_900_000)).toBe("₦39,000");
    expect(formatMoney(305_000_00)).toBe("₦305,000");
    expect(formatMoney(305_000_50)).toBe("₦305,000.50");
    expect(formatMoney(5)).toBe("₦0.05");
    expect(formatMoney(-1_000_00)).toBe("−₦1,000");
  });
  it("refuses fractions of a kobo", () => expect(() => formatMoney(10.5)).toThrow(RangeError));
  it("reads typed amounts exactly", () => {
    expect(parseMoney("₦39,000")).toBe(3_900_000);
    expect(parseMoney("1.1")).toBe(110);
    expect(parseMoney("0.29")).toBe(29);
  });
  it.each(["", "abc", "-5", "1.234", "1.2.3"])("rejects %j", (input) => expect(parseMoney(input)).toBeNull());
});

describe("dates", () => {
  it("formats dates and ranges", () => {
    expect(formatDate("2027-01-11")).toBe("11 Jan 2027");
    expect(formatDateRange("2027-01-11", "2027-01-22")).toBe("11–22 Jan 2027");
    expect(formatDateRange("2027-01-11", "2027-01-11")).toBe("11 Jan 2027");
    expect(formatDateRange("2027-01-28", "2027-02-03")).toBe("28 Jan – 3 Feb 2027");
    expect(formatDateRange("2026-12-28", "2027-01-03")).toBe("28 Dec 2026 – 3 Jan 2027");
  });
  it("shows timestamps in West Africa Time, across midnight too", () => {
    expect(formatDateTime("2027-01-11T13:05:00Z")).toBe("11 Jan 2027, 14:05");
    expect(formatDateTime("2027-01-11T23:30:00Z")).toBe("12 Jan 2027, 00:30");
    expect(todayInLagos(new Date("2027-01-11T23:30:00Z"))).toBe("2027-01-12");
  });
  it("rejects dates that do not exist", () => {
    expect(isCalendarDate("2027-02-29")).toBe(false);
    expect(isCalendarDate("2028-02-29")).toBe(true);
  });
  it("uses relative time for the last 24 hours only", () => {
    const now = new Date("2027-01-12T12:00:00Z");
    expect(formatRelativeTime("2027-01-12T11:59:00Z", now)).toBe("1 minute ago");
    expect(formatRelativeTime("2027-01-11T12:01:00Z", now)).toBe("23 hours ago");
    expect(formatRelativeTime("2027-01-11T12:00:00Z", now)).toBe("11 Jan 2027, 13:00");
  });
});
