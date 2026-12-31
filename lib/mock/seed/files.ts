import type { LinkedRecord, ShareLevel, ShareTargetKind } from "@/lib/api/types";
import { type CalendarDate, addDays, todayInLagos } from "@/lib/dates";
import { type Bytes, makePdf, makePng, toBytes } from "@/lib/mock/sample-files";
import { extensionOf, kindOf } from "@/modules/files/rules";

const HOUR = 3_600_000;

export type MockVersion = {
  id: string;
  size: number;
  byId: string;
  at: string;
  note: string | null;
  /** The virus check is over from this moment on. */
  checkedAt: number;
  infected: boolean;
  bytes: Bytes;
  /** What a preview shows when the file itself cannot be shown: the real API makes a PDF of Word and Excel files. */
  pages: Bytes | null;
};
export type MockShare = { id: string; kind: ShareTargetKind; targetId: string; level: ShareLevel; endDate: CalendarDate | null; byId: string; at: string };
export type MockFileEvent = { id: string; title: string; personId: string | null; at: string };
export type MockOutsideLink = { id: string; token: string; password: string; expiresOn: CalendarDate; byId: string; opened: number };
/** `me:<person>` is a private space. Any other space is the id of a unit, office or department. */
export type MockFile = {
  id: string;
  type: "file" | "folder";
  name: string;
  spaceId: string;
  folderId: string | null;
  ownerId: string;
  updatedAt: string;
  tags: string[];
  /** The words in the document, for search and for people who cannot see the pages. */
  text: string;
  lock: { byId: string; at: string } | null;
  /** Oldest first. The last one is in use. */
  versions: MockVersion[];
  official: { reason: string; keepUntil: CalendarDate } | null;
  links: { kind: LinkedRecord["kind"]; id: string }[];
  shares: MockShare[];
  comments: { id: string; byId: string; at: string; text: string }[];
  events: MockFileEvent[];
  outsideLinks: MockOutsideLink[];
  opened: number;
  deleted: { at: string; byId: string } | null;
};
export type MockUpload = { id: string; personId: string; name: string; size: number; spaceId: string; folderId: string | null; received: Bytes; versionOf: string | null };

const LOREM = "This is sample text. It stands in for a real document so that previews and search can be tested.";

export function seedFiles(now: Date): MockFile[] {
  const today = todayInLagos(now);
  const at = (hours: number) => new Date(now.getTime() - hours * HOUR).toISOString();
  let count = 0;
  const id = () => `FL-${String((count += 1)).padStart(4, "0")}`;

  const base = (name: string, spaceId: string, folder: MockFile | null, ownerId: string, hours: number): MockFile => ({
    id: id(), type: "folder", name, spaceId, folderId: folder?.id ?? null, ownerId, updatedAt: at(hours), tags: [], text: "", lock: null, versions: [], official: null,
    links: [], shares: [], comments: [], events: [{ id: crypto.randomUUID(), title: "Added", personId: ownerId, at: at(hours) }], outsideLinks: [], opened: 0, deleted: null,
  });
  const version = (name: string, byId: string, hours: number, lines: string[], note: string | null = null): MockVersion => {
    const kind = kindOf(name);
    const title = name.replace(/\.[a-z]+$/i, "");
    const pages = kind === "pdf" || kind === "word" || kind === "excel" ? makePdf(title, lines) : null;
    const bytes = kind === "pdf" ? pages! : kind === "image" ? makePng() : toBytes(lines.join("\n"));
    return { id: crypto.randomUUID(), size: bytes.length, byId, at: at(hours), note, checkedAt: 0, infected: false, bytes, pages: kind === "pdf" ? null : pages };
  };
  const files: MockFile[] = [];
  const folder = (name: string, spaceId: string, parent: MockFile | null, ownerId: string, hours: number, more: Partial<MockFile> = {}) => {
    const item = { ...base(name, spaceId, parent, ownerId, hours), ...more };
    files.push(item);
    return item;
  };
  const file = (name: string, spaceId: string, parent: MockFile | null, ownerId: string, hours: number, lines: string[] = [LOREM], more: Partial<MockFile> = {}) => {
    const item: MockFile = { ...base(name, spaceId, parent, ownerId, hours), type: "file", versions: [version(name, ownerId, hours, lines)], text: extensionOf(name) === "png" ? "" : lines.join(" "), ...more };
    files.push(item);
    return item;
  };
  const share = (kind: ShareTargetKind, targetId: string, level: ShareLevel, byId: string, endDate: CalendarDate | null = null): MockShare => ({ id: crypto.randomUUID(), kind, targetId, level, endDate, byId, at: at(60) });

  // The Staff demo person, in the Sales floor of the Supermarket.
  const mine = "me:demo-staff";
  const shifts = folder("Shift notes", mine, null, "demo-staff", 300);
  file("Week 50 notes.docx", mine, shifts, "demo-staff", 280, ["Monday: deliveries arrived late.", "Wednesday: the price tags on aisle 3 were changed.", LOREM]);
  file("Shelf plan draft.xlsx", mine, null, "demo-staff", 70, ["Aisle 1: drinks", "Aisle 2: bread and cereals", "Aisle 3: household items"], { tags: ["shelves"] });
  file("Shop front.png", mine, null, "demo-staff", 26);

  // The Supermarket.
  const market = "supermarket";
  const policies = folder("Policies", market, null, "demo-unit-manager", 2_000);
  const handbook = file("Staff handbook.pdf", market, policies, "demo-unit-manager", 900, [
    "Sample handbook for the Supermarket.", "Opening hours. The shop opens at 8:00 and closes at 21:00, Monday to Friday and on Sunday.",
    "Refunds. A customer needs the receipt. The Supervisor signs every refund above the set amount.", ...Array.from({ length: 34 }, (_, index) => `Section ${index + 1}. ${LOREM} ${LOREM}`),
  ], { tags: ["policy", "handbook"], opened: 41 });
  handbook.versions.unshift(version("Staff handbook.pdf", "demo-unit-manager", 1_900, ["Sample handbook, first version.", LOREM]));
  handbook.versions[1].note = "Added the refund rules.";
  handbook.comments.push({ id: crypto.randomUUID(), byId: "demo-supervisor", at: at(500), text: "Please add what to do when the till is short." });
  file("Stock count procedure.docx", market, policies, "demo-supervisor", 700, ["Count each shelf twice.", "Write the figures on the sheet and sign it.", LOREM], { tags: ["policy", "stock"], opened: 12 });
  const rota = file("December rota.xlsx", market, null, "demo-supervisor", 90, ["Week 1: Sales floor, Checkout, Stockroom", "Week 2: Checkout, Stockroom, Sales floor"], { tags: ["rota"], opened: 23 });
  rota.lock = { byId: "demo-supervisor", at: at(5) };
  file("Fire safety certificate.pdf", market, null, "demo-unit-manager", 1_500, ["Sample certificate. It is not a real one.", LOREM], {
    official: { reason: "Safety certificates are kept for 7 years.", keepUntil: addDays(today, 1_800) }, tags: ["safety"],
  });
  file("Delivery photo.png", market, null, "staff-sm-sales-floor-2", 30);
  file("Till report October.pdf", market, null, "demo-unit-manager", 1_300, ["Sample till report.", LOREM], { links: [{ kind: "requisition", id: "RQ-0029" }] });
  file("Sales floor checklist.docx", "sm-sales-floor", null, "demo-supervisor", 200, ["Check the lights.", "Check the trolleys.", "Check the price tags."], { opened: 9 });

  // The Guest house, and a file shared as view only for end-to-end journey 6.
  const house = "guest-house";
  const welcome = folder("Welcome pack", house, null, "demo-guest-house-manager", 1_100);
  file("Room guide.pdf", house, welcome, "demo-guest-house-manager", 1_000, ["Sample guide for guests.", "Breakfast is served from 7:00 to 9:30.", LOREM], { opened: 18 });
  file("Breakfast menu.docx", house, welcome, "demo-guest-house-manager", 800, ["Sample menu: tea, bread, eggs, fruit."]);
  file("Group rates 2027.pdf", house, null, "demo-guest-house-manager", 50, ["Sample rates for groups.", LOREM], { shares: [share("person", "demo-staff", "view", "demo-guest-house-manager"), share("role", "group_finance", "comment", "demo-guest-house-manager", addDays(today, 30))] });
  file("Old price list.pdf", house, null, "demo-guest-house-manager", 9_000, ["Sample price list from an earlier year.", LOREM], { official: { reason: "Price lists are kept for 2 years.", keepUntil: addDays(today, -12) } });

  // Group office.
  const office = "group-office";
  const hr = folder("HR forms", office, null, "demo-hr", 1_700, { shares: [share("department", "sm-sales-floor", "view", "demo-hr"), share("unit", "bookshop", "view", "demo-hr")] });
  file("Leave policy (sample).pdf", office, hr, "demo-hr", 1_600, ["Sample leave policy. BIG has not confirmed these rules.", LOREM], { tags: ["policy", "leave"], opened: 37 });
  file("Guarantor form.docx", office, hr, "demo-hr", 1_500, ["Name of the guarantor:", "Address:", "Signature:"], { opened: 14 });
  file("Budget notes.xlsx", "me:demo-finance", null, "demo-finance", 44, ["Sample budget notes. Private."]);
  file("Appraisal talking points.docx", "me:demo-supervisor", null, "demo-supervisor", 33, ["Sample notes for a meeting. Private."]);

  // The recycle bin.
  file("Old shelf plan.xlsx", mine, null, "demo-staff", 1_000, [LOREM], { deleted: { at: at(75), byId: "demo-staff" } });
  file("Poster draft.png", market, null, "demo-unit-manager", 900, [], { deleted: { at: at(400), byId: "demo-unit-manager" } });
  return files;
}
