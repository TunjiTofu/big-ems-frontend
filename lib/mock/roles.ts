import { type CalendarDate, todayInLagos } from "@/lib/dates";
import type { MockPerson, RoleAssignment } from "@/lib/mock/seed/people";
import type { MockRole } from "@/lib/mock/seed/roles";
import type { MockStore } from "@/lib/mock/store";

export type AssignmentState = "current" | "planned" | "ended";
export function assignmentState({ from, until, ended }: RoleAssignment, day?: CalendarDate): AssignmentState {
  // Most roles have no dates. Working out the date is slow, and this runs for every person of every step.
  if (!ended && from === null && until === null) return "current";
  const today = day ?? todayInLagos();
  if (ended || (until !== null && until < today)) return "ended";
  return from !== null && from > today ? "planned" : "current";
}

export type HeldRole = Pick<RoleAssignment, "id" | "orgNodeId" | "reason"> & { role: MockRole };
/** The roles that count today. A role that is over, not yet started or retired gives nothing. */
export function rolesOf(store: MockStore, person: MockPerson): HeldRole[] {
  return person.roles.flatMap((assignment) => {
    const role = store.roles.find((candidate) => candidate.id === assignment.roleId);
    return role && !role.retired && assignmentState(assignment) === "current" ? [{ id: assignment.id, orgNodeId: assignment.orgNodeId, reason: assignment.reason, role }] : [];
  });
}
export const holdsRole = (store: MockStore, person: MockPerson, roleId: string) => rolesOf(store, person).some(({ role }) => role.id === roleId);
