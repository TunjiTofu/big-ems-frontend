import { expect, it } from "vitest";
import { createStore } from "@/lib/mock/store";
import { groupDemoPeople } from "./demo-roles";

const people = createStore().people.flatMap(({ id, name, demoRole }) => (demoRole ? [{ id, name, demoRole, place: "" }] : []));

it("shows every demo person once, from the lowest role to the highest", () => {
  expect(groupDemoPeople(people).map((group) => group.people.map((person) => person.demoRole))).toEqual([
    ["Staff", "Supervisor", "Unit Manager", "Guest House Manager"],
    ["Central Store Officer", "Group HR", "Group Finance", "Group MD"],
    ["Voucher requester", "Head of Department", "Dean", "Director", "President/Vice-Chancellor"],
    ["Internal Auditor", "Super Admin (BIG ICT)", "Second Super Admin"],
  ]);
});
it("still shows a person without a group", () => {
  const extra = { id: "demo-new", name: "A", demoRole: "New role", place: "" };
  expect(groupDemoPeople([...people, extra]).at(-1)).toMatchObject({ title: "Others", people: [{ id: "demo-new" }] });
});
