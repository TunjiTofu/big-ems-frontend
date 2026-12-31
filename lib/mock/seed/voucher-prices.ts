import type { PriceBasis, PriceSection, PricedItem } from "@/lib/api/types";

export type MockPricedItem = Omit<PricedItem, "price" | "history"> &
  Required<Pick<PricedItem, "history">>;

const item = (
  id: string,
  section: PriceSection,
  name: string,
  basis: PriceBasis,
  naira?: number,
): MockPricedItem => ({
  id,
  org_node_id: "guest-house",
  section,
  name,
  basis,
  active: true,
  history:
    naira === undefined
      ? []
      : [
          {
            amount: naira * 100,
            validFrom: "2026-01-01",
            changedBy: "Opening price list",
            changedAt: "2026-01-01T00:00:00Z",
          },
        ],
});

/** UI guide section 12. Meals and courses have no price until the Guest House Manager adds one. */
export const seedVoucherPrices = (): MockPricedItem[] => [
  item("single-room", "A", "Single room", "per_night", 20_000),
  item("junior-deluxe", "A", "Junior deluxe", "per_night", 28_000),
  item("twin-room", "A", "Twin room", "per_night", 32_000),
  item("senior-deluxe", "A", "Senior deluxe", "per_night", 39_000),
  item("executive-suite", "A", "Executive suite", "per_night", 52_000),
  item("king-deluxe", "A", "King deluxe", "per_night", 65_000),
  item("imperial-suite", "A", "Imperial suite", "per_night", 156_000),
  item("multipurpose-hall", "B", "Multipurpose hall", "per_day", 120_000),
  item("conference-room-1", "B", "Conference room 1", "per_day", 36_000),
  item("conference-room-2", "B", "Conference room 2", "per_day", 72_000),
  item("breakfast", "C", "Breakfast", "per_person"),
  item("lunch", "C", "Lunch", "per_person"),
  item("dinner", "C", "Dinner", "per_person"),
  item("tea-break", "D", "Tea break", "per_item"),
  item("one-course", "D", "One course", "per_item"),
  item("two-courses", "D", "Two courses", "per_item"),
  item("three-courses", "D", "Three courses", "per_item"),
  item("laundry", "E", "Laundry", "estimate"),
  item("transport", "E", "Transport", "estimate"),
  item("bar-services", "E", "Bar services", "estimate"),
];
