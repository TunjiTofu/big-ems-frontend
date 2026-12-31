import type { BudgetChoice, CatalogueItem, RequisitionFormInfo, RequisitionTypeId } from "@/lib/api/types";
import { dateProblem } from "@/lib/date-limits";
import type { CalendarDate } from "@/lib/dates";
import { formatDate, formatMoney } from "@/lib/format";

export const REQUISITION_TYPES: Record<RequisitionTypeId, { name: string; explanation: string }> = {
  store: { name: "Store items", explanation: "Things the central store keeps, such as packing tape or cleaning supplies." },
  purchase: { name: "Purchase", explanation: "Things that have to be bought because the store does not keep them." },
  advance: { name: "Cash advance or imprest", explanation: "Money to spend now and account for later with receipts." },
  service: { name: "Services or repairs", explanation: "Work done by somebody, such as fixing a freezer." },
};
export const TYPE_IDS = Object.keys(REQUISITION_TYPES) as RequisitionTypeId[];
export const MAX_AMOUNT = 100_000_000_000_00;

/** A line while it is being typed. */
export type LineValues = { id: string; itemId: string | null; item: string; quantity: number | null; unitOfMeasure: string; unitCost: number | null };
export type RequisitionValues = {
  typeId: RequisitionTypeId;
  budgetLine: string;
  neededBy: CalendarDate | null;
  purpose: string;
  lines: LineValues[];
  amount: number | null;
  retireBy: CalendarDate | null;
  attachments: { id: string; name: string }[];
};

/** Kobo, rounded once per line. */
export const costOf = ({ quantity, unitCost }: { quantity: number | null; unitCost: number | null }) => (quantity === null || unitCost === null ? 0 : Math.round(quantity * unitCost));
export const totalOf = ({ typeId, lines, amount }: Pick<RequisitionValues, "typeId" | "lines" | "amount">) => (typeId === "advance" ? (amount ?? 0) : lines.reduce((sum, line) => sum + costOf(line), 0));

/** Decides who approves. One raw material is enough to send the whole request that way. */
export function categoryOf(itemIds: (string | null)[], budgetLine: string, catalogue: Pick<CatalogueItem, "id" | "category">[], budgets: Pick<BudgetChoice, "budgetLine" | "category">[]): string | undefined {
  const fromItem = itemIds.map((id) => catalogue.find((item) => item.id === id)?.category).find(Boolean);
  return fromItem ?? budgets.find((budget) => budget.budgetLine === budgetLine)?.category ?? undefined;
}

export type RequisitionCheck = {
  /** By field. A line's fields are `lines.0.quantity`. */
  errors: Record<string, string>;
  total: number;
  budget: BudgetChoice | null;
  /** What is left of the limit after this request. */
  after: number | null;
  category: string | undefined;
};

/** Checks a requisition. The form and the mock API share it. */
export function checkRequisition(values: RequisitionValues, info: Pick<RequisitionFormInfo, "catalogue" | "budgets" | "overdueAdvance">, today: CalendarDate): RequisitionCheck {
  const errors: Record<string, string> = {};
  const { typeId, budgetLine, neededBy, purpose, lines, amount, retireBy } = values;
  const isAdvance = typeId === "advance";
  const total = totalOf(values);
  const budget = info.budgets.find((item) => item.budgetLine === budgetLine) ?? null;
  const after = budget && budget.remaining - total;

  if (!budget) errors.budgetLine = "Choose a budget line.";
  if (!neededBy) errors.neededBy = isAdvance ? "Enter the date you need the money." : "Enter the date you need this by.";
  else {
    const problem = dateProblem(neededBy, { min: today }, today);
    if (problem) errors.neededBy = problem;
  }
  if (!purpose.trim()) errors.purpose = "Write what this is for.";
  else if (purpose.trim().length > 500) errors.purpose = "Shorten the purpose to 500 characters or fewer.";

  if (isAdvance) {
    if (amount === null) errors.amount = "Enter the amount you need.";
    else if (amount <= 0) errors.amount = "Enter an amount above zero.";
    if (!retireBy) errors.retireBy = "Enter the date you will account for the money by.";
    else {
      const problem = dateProblem(retireBy, { min: neededBy && neededBy > today ? neededBy : today }, today);
      if (problem) errors.retireBy = problem;
    }
    if (info.overdueAdvance) errors.form = `Cash advance ${info.overdueAdvance.id} was due on ${formatDate(info.overdueAdvance.retireBy)}. Retire it before you ask for another one.`;
  } else {
    if (lines.length === 0) errors.lines = "Add at least one line.";
    lines.forEach((line, index) => {
      const set = (field: string, message: string) => (errors[`lines.${index}.${field}`] = message);
      if (!line.item.trim()) set("item", typeId === "service" ? "Write what work is needed." : "Choose an item, or remove this line.");
      if (line.quantity === null) set("quantity", "Enter a quantity.");
      else if (line.quantity <= 0) set("quantity", "Enter a quantity above zero.");
      if (!line.unitOfMeasure.trim()) set("unitOfMeasure", "Enter a measure, such as pack.");
      if (line.unitCost === null) set("unitCost", "Enter an estimated cost.");
      else if (line.unitCost <= 0) set("unitCost", "Enter a cost above zero.");
    });
  }
  if (total > MAX_AMOUNT) errors[isAdvance ? "amount" : "lines"] = "This total is too large. Check the figures.";
  else if (after !== null && after < 0 && budget) {
    errors.budgetLine = `This is ${formatMoney(-after)} over the limit for ${budget.budgetLine}. Reduce the request, or ask Group Finance to change the limit.`;
  }
  return { errors, total, budget, after, category: categoryOf(isAdvance ? [] : lines.map((line) => line.itemId), budgetLine, info.catalogue, info.budgets) };
}

/** A receipt while it is being typed. */
export type ReceiptValues = { id: string; date: CalendarDate | null; description: string; amount: number | null };
export type RetirementValues = { nothingSpent: boolean; receipts: ReceiptValues[]; note: string; attachments: { id: string; name: string }[] };
export const spentOf = (receipts: Pick<ReceiptValues, "amount">[]) => receipts.reduce((sum, receipt) => sum + (receipt.amount ?? 0), 0);

/** Checks how an advance was spent. `releasedOn` is the first day it can have been spent. */
export function checkRetirement({ nothingSpent, receipts, note, attachments }: RetirementValues, releasedOn: CalendarDate, today: CalendarDate): Record<string, string> {
  const errors: Record<string, string> = {};
  if (note.trim().length > 500) errors.note = "Shorten the note to 500 characters or fewer.";
  if (nothingSpent) return errors;
  if (receipts.length === 0) errors.receipts = "Add at least one receipt, or say that nothing was spent.";
  receipts.forEach((receipt, index) => {
    const set = (field: string, message: string) => (errors[`receipts.${index}.${field}`] = message);
    if (!receipt.description.trim()) set("description", "Write what was bought.");
    const problem = receipt.date ? dateProblem(receipt.date, { min: releasedOn, max: today }, today) : "Enter the date on the receipt.";
    if (problem) set("date", problem);
    if (receipt.amount === null) set("amount", "Enter the amount on the receipt.");
    else if (receipt.amount <= 0) set("amount", "Enter an amount above zero.");
  });
  if (attachments.length === 0) errors.attachments = "Add a photo or scan of the receipts.";
  return errors;
}

/** What happens to the difference between an advance and what was spent. */
export function balanceText(advance: number, spent: number): { label: string; amount: number } {
  if (spent > advance) return { label: "Balance to claim", amount: spent - advance };
  return { label: "Balance to return", amount: advance - spent };
}
