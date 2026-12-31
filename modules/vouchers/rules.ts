import type { PriceBasis, PriceSection, PricedItem, RequestStatus, VoucherDecisionInfo, VoucherFormInfo, VoucherGroup, VoucherPayer, VoucherRequest, VoucherSection } from "@/lib/api/types";
import { dateProblem } from "@/lib/date-limits";
import { type CalendarDate, daysBetween } from "@/lib/dates";
import { formatDate, formatMoney, formatNumber } from "@/lib/format";
import { type VoucherInput, type VoucherTotals, calculateVoucher } from "@/modules/vouchers/pricing";

export const SECTION_IDS: PriceSection[] = ["A", "B", "C", "D", "E"];
export const SECTION_NAMES: Record<PriceSection, string> = { A: "Accommodation", B: "Halls and meetings", C: "Meals per day", D: "Kitchen and bar", E: "Other services" };
export const BASIS_NAMES: Record<PriceBasis, string> = { per_night: "Per night", per_day: "Per day", per_person: "Per person", per_item: "Per item", estimate: "Estimate" };
/** How the items of a section can be charged. Rooms, halls and meals follow the paper form. */
export const BASES: Record<PriceSection, PriceBasis[]> = { A: ["per_night"], B: ["per_day"], C: ["per_person"], D: ["per_item", "per_person"], E: ["estimate", "per_item"] };
export const CENTRAL_ACCOUNT = "University central account";
export const MAX_COUNT = 1_000;
export const MAX_NIGHTS = 90;
const MAX_ESTIMATE = 1_000_000_000_00;

/** The tabs of the list. */
export const GROUPS: Record<VoucherGroup, { label: string; statuses: RequestStatus[] | null }> = {
  all: { label: "All", statuses: null },
  signing: { label: "In approval", statuses: ["awaiting_room_check", "awaiting_signatures"] },
  returned: { label: "Returned", statuses: ["returned"] },
  approved: { label: "Approved", statuses: ["approved"] },
  checked_in: { label: "Checked in", statuses: ["checked_in"] },
  to_settle: { label: "Awaiting settlement", statuses: ["awaiting_settlement"] },
  settled: { label: "Settled", statuses: ["settled"] },
  ended: { label: "Ended", statuses: ["declined", "cancelled", "expired"] },
};
export const GROUP_IDS = Object.keys(GROUPS) as VoucherGroup[];

const plural = (count: number, word: string) => (word === "person" && count !== 1 ? `${formatNumber(count)} people` : `${formatNumber(count)} ${word}${count === 1 ? "" : "s"}`);
export { plural };

/** A form while it is being filled in. */
export type VoucherValues = {
  org_node_id: string;
  guests: { name: string }[];
  checkIn: CalendarDate | null;
  checkOut: CalendarDate | null;
  rooms: { itemId: string; count: number | null }[];
  halls: { itemId: string; start: CalendarDate | null; end: CalendarDate | null }[];
  meals: { itemId: string; count: number | null; days: number | null }[];
  kitchen: { itemId: string; count: number | null }[];
  other: { itemId: string; count: number | null; amount: number | null }[];
  payer: VoucherPayer | null;
};
export const toValues = ({ guests, ...request }: VoucherRequest): VoucherValues => ({ ...request, guests: guests.map((name) => ({ name })) });
/** Only for values that `checkVoucher` has passed. */
export const toRequest = ({ guests, ...values }: VoucherValues): VoucherRequest => ({ ...values, guests: guests.map(({ name }) => name.trim()) }) as VoucherRequest;

export type RowKind = "rooms" | "halls" | "meals" | "kitchen" | "other";
export const SECTION_OF: Record<RowKind, PriceSection> = { rooms: "A", halls: "B", meals: "C", kitchen: "D", other: "E" };
export const ROW_KINDS = Object.keys(SECTION_OF) as RowKind[];

type Item = Pick<PricedItem, "id" | "name" | "section" | "basis" | "price" | "active">;
export const isEstimate = ({ basis }: Pick<PricedItem, "basis">) => basis === "estimate";
/** An item without a price cannot go on a voucher. Nobody invents one. */
export const hasPrice = (item: Pick<PricedItem, "basis" | "price">) => isEstimate(item) || item.price !== null;

export type Units = { count: number | null; times: number | null; amount: number | null };
/** What one line comes to, and how: "₦39,000 × 2 rooms × 3 nights". Null while something is missing. */
export function workOut(item: Pick<PricedItem, "section" | "basis" | "price">, { count, times, amount }: Units): { amount: number; working: string | null } | null {
  if (isEstimate(item)) return amount === null ? null : { amount, working: "Estimate" };
  if (item.price === null || count === null) return null;
  const isTimed = item.section === "A" || item.section === "C";
  if (isTimed && times === null) return null;
  const counted = item.section === "A" ? "room" : item.section === "B" ? "day" : item.basis === "per_person" ? "person" : "item";
  const working = [formatMoney(item.price), plural(count, counted), ...(isTimed ? [plural(times!, item.section === "A" ? "night" : "day")] : [])].join(" × ");
  return { amount: item.price * count * (isTimed ? times! : 1), working };
}

export const nightsOf = (checkIn: CalendarDate | null, checkOut: CalendarDate | null) => (checkIn && checkOut && checkOut >= checkIn ? daysBetween(checkIn, checkOut) : null);
const hallDays = ({ start, end }: { start: CalendarDate | null; end: CalendarDate | null }) => (start && end && end >= start ? daysBetween(start, end) + 1 : null);

/** The rows that are complete and have a price, as the calculator takes them. */
export function toCalculation(values: VoucherValues, items: Item[]): VoucherInput | null {
  const { checkIn, checkOut } = values;
  if (nightsOf(checkIn, checkOut) === null) return null;
  const isReady = ({ itemId }: { itemId: string }) => {
    const item = items.find(({ id }) => id === itemId);
    return item !== undefined && hasPrice(item);
  };
  return {
    checkIn: checkIn!,
    checkOut: checkOut!,
    rooms: values.rooms.filter(isReady).flatMap(({ itemId, count }) => (count === null ? [] : [{ itemId, rooms: count }])),
    halls: values.halls.filter(isReady).flatMap((row) => { const days = hallDays(row); return days === null ? [] : [{ itemId: row.itemId, days }]; }),
    meals: values.meals.filter(isReady).flatMap(({ itemId, count, days }) => (count === null || days === null ? [] : [{ itemId, people: count, days }])),
    kitchen: values.kitchen.filter(isReady).flatMap(({ itemId, count }) => (count === null ? [] : [{ itemId, quantity: count }])),
    other: values.other.filter(isReady).flatMap(({ itemId, count, amount }) => {
      const line = workOut(items.find(({ id }) => id === itemId)!, { count, times: null, amount });
      return line ? [{ itemId, amount: line.amount }] : [];
    }),
  };
}

const NOTHING: VoucherTotals = { nights: 0, sections: { A: 0, B: 0, C: 0, D: 0, E: 0 }, grandTotal: 0 };
/** The running total. The server works out the final one with the same rules. */
export function totalsOf(values: VoucherValues, items: Item[]): VoucherTotals {
  const input = toCalculation(values, items);
  return input ? calculateVoucher(input, items) : NOTHING;
}

/** Each section with its lines and how they were worked out. Rows that are not complete are left out. */
export function sectionsOf(values: VoucherValues, items: Item[]): VoucherSection[] {
  const nights = nightsOf(values.checkIn, values.checkOut);
  if (nights === null) return [];
  const { sections } = totalsOf(values, items);
  const line = (itemId: string, units: Partial<Units>) => {
    const item = items.find(({ id }) => id === itemId);
    const worked = item && workOut(item, { count: null, times: null, amount: null, ...units });
    return worked ? [{ description: item.name, ...worked }] : [];
  };
  const lines: Record<PriceSection, VoucherSection["lines"]> = {
    A: values.rooms.flatMap(({ itemId, count }) => line(itemId, { count, times: nights })),
    B: values.halls.flatMap((row) => line(row.itemId, { count: hallDays(row) })),
    C: values.meals.flatMap(({ itemId, count, days }) => line(itemId, { count, times: days })),
    D: values.kitchen.flatMap(({ itemId, count }) => line(itemId, { count })),
    E: values.other.flatMap(({ itemId, count, amount }) => line(itemId, { count, amount })),
  };
  return SECTION_IDS.filter((id) => lines[id].length > 0).map((id) => ({ id, name: SECTION_NAMES[id], subtotal: sections[id], lines: lines[id] }));
}

/** Checks a voucher. The form and the mock API share it. Keys are field names, such as `rooms.0.count`. */
export function checkVoucher(values: VoucherValues, info: Pick<VoucherFormInfo, "departments" | "items">, today: CalendarDate): Record<string, string> {
  const errors: Record<string, string> = {};
  const { checkIn, checkOut } = values;
  if (!info.departments.some(({ id }) => id === values.org_node_id)) errors.org_node_id = "Choose the organising department.";
  if (values.guests.length === 0) errors.guests = "Add at least one guest.";
  values.guests.forEach(({ name }, index) => {
    if (!name.trim()) errors[`guests.${index}.name`] = values.guests.length === 1 ? "Enter the guest's name." : "Enter the guest's name, or remove this guest.";
    else if (name.trim().length > 120) errors[`guests.${index}.name`] = "Shorten the name to 120 characters or fewer.";
  });
  if (!checkIn) errors.checkIn = "Enter the check-in date.";
  else {
    const problem = dateProblem(checkIn, { min: today }, today);
    if (problem) errors.checkIn = problem;
  }
  const nights = nightsOf(checkIn, checkOut);
  if (!checkOut) errors.checkOut = "Enter the check-out date.";
  else if (checkIn && nights === null) errors.checkOut = "The check-out date is before the check-in date. Choose a later date.";
  else if (nights === 0 && values.rooms.length > 0) errors.checkOut = "A room needs at least one night. Choose a later check-out date.";
  else if ((nights ?? 0) > MAX_NIGHTS) errors.checkOut = `This is more than ${MAX_NIGHTS} nights. Check the dates.`;

  for (const kind of ROW_KINDS) {
    values[kind].forEach((row, index) => {
      const set = (field: string, message: string) => (errors[`${kind}.${index}.${field}`] = message);
      const item = info.items.find(({ id, section }) => id === row.itemId && section === SECTION_OF[kind]);
      if (!item) set("itemId", "Choose an item, or remove this line.");
      else if (!item.active) set("itemId", `${item.name} is no longer offered. Choose another item, or remove this line.`);
      else if (!hasPrice(item)) set("itemId", `${item.name} has no price set. Choose another item, or remove this line.`);
      const whole = (field: "count" | "days", value: number | null, missing: string, max: number, tooMany: string) => {
        if (value === null) set(field, missing);
        else if (!Number.isInteger(value) || value < 1) set(field, "Enter a whole number, 1 or more.");
        else if (value > max) set(field, tooMany);
      };
      const tooMany = `Enter ${formatNumber(MAX_COUNT)} or fewer.`;
      if (kind === "rooms") whole("count", values.rooms[index].count, "Enter how many rooms.", MAX_COUNT, tooMany);
      if (kind === "meals") {
        whole("count", values.meals[index].count, "Enter how many people.", MAX_COUNT, tooMany);
        const most = (nights ?? MAX_NIGHTS) + 1;
        whole("days", values.meals[index].days, "Enter how many days.", most, `The stay covers ${plural(most, "day")}. Enter that or fewer.`);
      }
      if (kind === "kitchen") whole("count", values.kitchen[index].count, "Enter a quantity.", MAX_COUNT, tooMany);
      if (kind === "halls") {
        const { start, end } = values.halls[index];
        const limits = { min: checkIn, max: nights === null ? null : checkOut };
        const outside = (date: CalendarDate) => dateProblem(date, limits, today) && `This is outside the stay. Choose a date from ${formatDate(checkIn!)}${limits.max ? ` to ${formatDate(limits.max)}` : ""}.`;
        if (!start) set("start", "Enter the first day.");
        else { const problem = outside(start); if (problem) set("start", problem); }
        if (!end) set("end", "Enter the last day.");
        else if (start && end < start) set("end", "The last day is before the first day. Choose a later date.");
        else { const problem = outside(end); if (problem) set("end", problem); }
      }
      if (kind === "other" && item) {
        const { count, amount } = values.other[index];
        if (!isEstimate(item)) whole("count", count, "Enter a quantity.", MAX_COUNT, tooMany);
        else if (amount === null) set("amount", "Enter an estimate.");
        else if (amount <= 0) set("amount", "Enter an amount above zero.");
        else if (amount > MAX_ESTIMATE) set("amount", "This amount is too large. Check the figure.");
      }
    });
  }
  if (ROW_KINDS.every((kind) => values[kind].length === 0)) errors.services = "Add at least one service.";
  if (!values.payer) errors.payer = "Choose who pays.";
  return errors;
}

/** The step of the form that a field is on. */
export const stepOf = (field: string): 0 | 1 | 2 => (/^(org_node_id|guests|checkIn|checkOut)/.test(field) ? 0 : field === "payer" ? 2 : 1);

export type ChangeNeeds = { signatures: boolean; rooms: boolean; reasons: string[] };
/** What a change to an approved voucher needs before it can be used again. */
export function changeNeeds(before: { request: VoucherRequest; total: number }, after: { request: VoucherRequest; total: number }): ChangeNeeds {
  const stay = ({ checkIn, checkOut, rooms, halls }: VoucherRequest) => JSON.stringify([checkIn, checkOut, rooms.map(({ itemId, count }) => [itemId, count]), halls.map(({ itemId, start, end }) => [itemId, start, end])]);
  const reasons = [
    ...(before.request.payer !== after.request.payer ? ["the payer changes"] : []),
    ...(before.request.org_node_id !== after.request.org_node_id ? ["the department changes"] : []),
    ...(after.total > before.total ? [`the total goes up from ${formatMoney(before.total)} to ${formatMoney(after.total)}`] : []),
  ];
  return { signatures: reasons.length > 0, rooms: stay(before.request) !== stay(after.request), reasons };
}

export type SectionComparison = { id: string; name: string; approved: number; actual: number };
/** Approved against used, section by section. What the guest paid is on neither side. */
export function compareSections({ sections, charges, topUps }: Pick<VoucherDecisionInfo, "sections" | "charges" | "topUps">): SectionComparison[] {
  const more = topUps.reduce((sum, topUp) => sum + (topUp.state === "approved" ? topUp.amount : 0), 0);
  const rows = SECTION_IDS.map((id) => ({
    id, name: SECTION_NAMES[id],
    approved: sections.find((section) => section.id === id)?.subtotal ?? 0,
    actual: charges.reduce((sum, charge) => sum + (charge.section === id && !charge.removed && !charge.paidByGuest ? charge.amount : 0), 0),
  }));
  return [...rows.filter(({ approved, actual }) => approved > 0 || actual > 0), ...(more > 0 ? [{ id: "T", name: "Approved top-ups", approved: more, actual: 0 }] : [])];
}

/** The first day of a stay that the front desk can check in, up to today. */
export const checkInLimits = (start: CalendarDate, today: CalendarDate) => ({ min: start, max: today });
/** Nights to charge. Someone who leaves on the day they came still pays for one night. */
export const nightsToCharge = (checkedIn: CalendarDate, checkedOut: CalendarDate, approved: number) => Math.min(approved, Math.max(1, daysBetween(checkedIn, checkedOut)));

/** Reads a scanned code or a typed number: a check address, a bare code, `GV-0054` or `54`. */
export function readCode(text: string): { id: string } | { token: string } | null {
  const code = text.trim();
  const number = /^(?:GV-?)?(\d{1,8})$/i.exec(code);
  if (number) return { id: `GV-${number[1].replace(/^0+(?=\d{5})/, "").padStart(4, "0")}` };
  const token = /(?:^|\/verify\/)([0-9a-f]{8}-[0-9a-f-]{27})\/?$/i.exec(code);
  return token ? { token: token[1] } : null;
}
