import type { OrgRef } from "@/lib/api/types";
import type { MockPerson } from "@/lib/mock/seed/people";
import { holdsRole, rolesOf } from "@/lib/mock/roles";
import { type MockStore, findPerson, orgPath, toRef } from "@/lib/mock/store";
import { isWithin } from "@/lib/permissions";

/** The person who oversees somebody: their Supervisor, else the Unit Manager, else the Group MD. */
export function lineManagerOf(store: MockStore, person: MockPerson) {
  const path = orgPath(store, person.org_node_id);
  for (const roleId of ["supervisor", "unit_manager", "group_md"]) {
    const manager = store.people.find((other) =>
      other.id !== person.id && other.status === "active" &&
      rolesOf(store, other).some(({ role, orgNodeId }) => role.id === roleId && orgNodeId !== null && isWithin(path, orgPath(store, orgNodeId))));
    if (manager) return toRef(store, manager.id);
  }
  return null;
}

const holderOfRole = (store: MockStore, roleId: string): OrgRef | null =>
  toRef(store, store.people.find((person) => person.status === "active" && holdsRole(store, person, roleId))?.id ?? null);

/** Checks an appraisal for fairness: the manager's own manager, else Group HR. Null when neither is somebody new. */
export function secondReviewerOf(store: MockStore, person: MockPerson): OrgRef | null {
  const manager = lineManagerOf(store, person);
  const above = manager && lineManagerOf(store, findPerson(store, manager.id)!);
  return [above, holderOfRole(store, "group_hr")].find((other) => other && other.id !== person.id && other.id !== manager?.id) ?? null;
}

/** Group HR decides appeals. The Group MD does where Group HR is involved, unless the Group MD is too. Never the person. */
export function appealReviewerOf(store: MockStore, person: MockPerson): OrgRef | null {
  const choices = [holderOfRole(store, "group_hr"), holderOfRole(store, "group_md")].filter((other) => other !== null && other.id !== person.id);
  const involved = [lineManagerOf(store, person)?.id, secondReviewerOf(store, person)?.id];
  return choices.find((other) => !involved.includes(other!.id)) ?? choices[0] ?? null;
}
