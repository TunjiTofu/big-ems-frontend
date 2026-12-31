import { type CalendarDate, daysBetween } from "@/lib/dates";
import type { PriceChange, PricedItem } from "@/lib/api/types";

/** The price in force on a date, in kobo. Null means "No price set". */
export function priceOn(history: readonly PriceChange[], date: CalendarDate): number | null {
  let current: PriceChange | null = null;
  for (const change of history) {
    // On equal start dates the later entry replaces the earlier one.
    if (change.validFrom <= date && (!current || change.validFrom >= current.validFrom)) {
      current = change;
    }
  }
  return current?.amount ?? null;
}

export type VoucherInput = {
  checkIn: CalendarDate;
  checkOut: CalendarDate;
  /** A. Accommodation */
  rooms?: { itemId: string; rooms: number }[];
  /** B. Halls and meetings */
  halls?: { itemId: string; days: number }[];
  /** C. Meals per day */
  meals?: { itemId: string; people: number; days: number }[];
  /** D. Kitchen and bar */
  kitchen?: { itemId: string; quantity: number }[];
  /** E. Other services: an estimate each, in kobo */
  other?: { itemId: string; amount: number }[];
};

export type VoucherTotals = {
  nights: number;
  sections: { A: number; B: number; C: number; D: number; E: number };
  grandTotal: number;
};

export class NoPriceError extends Error {
  constructor(readonly itemId: string) {
    super(`No price set for ${itemId}.`);
    this.name = "NoPriceError";
  }
}

/** Shown while the form is filled in. The server's total is final. */
export function calculateVoucher(
  input: VoucherInput,
  items: readonly Pick<PricedItem, "id" | "price">[],
): VoucherTotals {
  const nights = daysBetween(input.checkIn, input.checkOut);
  if (nights < 0) throw new RangeError("The check-out date is before the check-in date.");

  const price = (itemId: string) => {
    const amount = items.find((item) => item.id === itemId)?.price ?? null;
    if (amount === null) throw new NoPriceError(itemId);
    return amount;
  };
  const sum = <T>(lines: T[] | undefined, total: (line: T) => number) =>
    (lines ?? []).reduce((running, line) => running + total(line), 0);

  const sections = {
    A: sum(input.rooms, (line) => price(line.itemId) * line.rooms * nights),
    B: sum(input.halls, (line) => price(line.itemId) * line.days),
    C: sum(input.meals, (line) => price(line.itemId) * line.people * line.days),
    D: sum(input.kitchen, (line) => price(line.itemId) * line.quantity),
    E: sum(input.other, (line) => line.amount),
  };
  return {
    nights,
    sections,
    grandTotal: sections.A + sections.B + sections.C + sections.D + sections.E,
  };
}

export type ChargeResult =
  | { accepted: true; balance: number }
  | {
      accepted: false;
      balance: number;
      shortBy: number;
      choices: ["request_top_up", "guest_pays"];
    };

/** The approved total is the most that can be charged. A larger charge is refused whole. */
export function applyCharge(balance: number, charge: number): ChargeResult {
  if (!Number.isSafeInteger(charge) || charge <= 0) {
    throw new RangeError("A charge must be a whole number of kobo above zero.");
  }
  if (charge > balance) {
    return {
      accepted: false,
      balance,
      shortBy: charge - balance,
      choices: ["request_top_up", "guest_pays"],
    };
  }
  return { accepted: true, balance: balance - charge };
}
