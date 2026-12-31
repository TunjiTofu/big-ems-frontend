import type { DemoPerson } from "@/lib/api/types";

type DemoGroup = { title: string; note: string; roles: readonly { id: string; does: string }[] };

/** The order testers see. It exists only for the demo sign-in and grants nothing. */
const GROUPS: readonly DemoGroup[] = [
  {
    title: "Business units",
    note: "Lowest to highest",
    roles: [
      { id: "demo-staff", does: "Asks for leave and items, and does their own appraisal" },
      { id: "demo-supervisor", does: "Approves leave first, and reviews their team" },
      { id: "demo-unit-manager", does: "Approves leave and requisitions for the unit" },
      { id: "demo-guest-house-manager", does: "Manages the guest house, its front desk and prices" },
    ],
  },
  {
    title: "Group office and store",
    note: "Lowest to highest",
    roles: [
      { id: "demo-store", does: "Approves raw materials and records what was supplied" },
      { id: "demo-hr", does: "Gives the last approval on leave, and runs staff records and appraisals" },
      { id: "demo-finance", does: "Approves spending, pays advances and settles guest bills" },
      { id: "demo-md", does: "Gives the last approval on large requisitions" },
    ],
  },
  {
    title: "University, for guest vouchers",
    note: "Lowest to highest",
    roles: [
      { id: "demo-requester", does: "Asks for guest vouchers" },
      { id: "demo-hod", does: "Signs first, for the department" },
      { id: "demo-dean", does: "Signs second, for the school" },
      { id: "demo-director", does: "Signs third, for External Affairs" },
      { id: "demo-president", does: "Gives the last signature" },
    ],
  },
  {
    title: "Checks and system",
    note: "Outside the approval order",
    roles: [
      { id: "demo-auditor", does: "Reads every record and changes nothing" },
      { id: "demo-admin", does: "Manages users, roles, approval rules and settings" },
      { id: "demo-admin-2", does: "Approves sensitive access that the first one asks for" },
    ],
  },
];

/** Puts the demo people in groups. Somebody without a group still shows, at the end. */
export function groupDemoPeople(people: readonly DemoPerson[]) {
  const known = new Set(GROUPS.flatMap((group) => group.roles.map((role) => role.id)));
  const groups = GROUPS.map(({ title, note, roles }) => ({
    title,
    note,
    people: roles.flatMap(({ id, does }) => people.filter((person) => person.id === id).map((person) => ({ ...person, does }))),
  }));
  const others = people.filter((person) => !known.has(person.id)).map((person) => ({ ...person, does: "" }));
  return [...groups, { title: "Others", note: "", people: others }].filter((group) => group.people.length > 0);
}
