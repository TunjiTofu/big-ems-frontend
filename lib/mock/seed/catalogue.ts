import type { CatalogueItem } from "@/lib/api/types";

const item = (id: string, name: string, unitOfMeasure: string, naira: number, category: string | null = null): CatalogueItem => ({ id, name, unitOfMeasure, estimate: naira * 100, category });

/** Invented items and costs. BIG's own catalogue replaces them. */
export const seedCatalogue = (): CatalogueItem[] => [
  item("a4-paper", "A4 paper, 500 sheets", "ream", 6_500),
  item("bin-bags", "Bin bags, large", "pack", 2_800),
  item("carton-medium", "Carton, medium", "piece", 450),
  item("cement-50kg", "Cement, 50 kg bag", "bag", 9_800, "raw_materials"),
  item("cooking-oil-25l", "Cooking oil, 25 litres", "can", 62_000),
  item("floor-cleaner", "Floor cleaner, 5 litres", "bottle", 4_200),
  item("granite-dust", "Granite dust, 20-tonne load", "load", 310_000, "raw_materials"),
  item("hand-soap", "Hand soap, 500 ml", "bottle", 650),
  item("light-bulb", "Light bulb, 12 W", "piece", 2_500),
  item("packing-tape", "Packing tape", "roll", 1_200),
  item("pens", "Pens, blue", "box", 3_000),
  item("printer-toner", "Printer toner", "piece", 38_000),
  item("rice-50kg", "Rice, 50 kg bag", "bag", 78_000),
  item("sharp-sand", "Sharp sand, 20-tonne load", "load", 234_000, "raw_materials"),
  item("shelf-labels", "Shelf labels", "pack", 1_500),
  item("shopping-basket", "Shopping basket", "piece", 4_000),
  item("till-roll", "Till roll", "pack", 5_500),
  item("towels", "Bath towels", "piece", 2_500),
];
