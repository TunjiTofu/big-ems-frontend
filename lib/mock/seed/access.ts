import { addDays, todayInLagos } from "@/lib/dates";
import type { MockAccessChange, MockAccessEvent, MockAccount, MockReviewRound } from "@/lib/mock/access";
import type { MockStore } from "@/lib/mock/store";

export function seedAccounts(store: MockStore, now: Date): Map<string, MockAccount> {
  const ago = (hours: number) => new Date(now.getTime() - hours * 3_600_000).toISOString();
  const accounts = new Map<string, MockAccount>();
  store.people.forEach((person, index) => {
    if (person.status === "ended") return;
    // People without an email address sign in with their staff number.
    accounts.set(person.id, { state: index % 17 === 9 && !person.demoRole ? "invited" : "active", lastSignInAt: index % 17 === 9 && !person.demoRole ? null : ago(2 + index * 5), blocked: null });
  });
  accounts.set("staff-bk-stationery-2", { state: "active", lastSignInAt: ago(900), blocked: { reason: "Lost phone. Waiting for a new one.", byId: "demo-admin", at: ago(52) } });
  return accounts;
}

export function seedAccessChanges(now: Date): MockAccessChange[] {
  const ago = (hours: number) => new Date(now.getTime() - hours * 3_600_000).toISOString();
  const base = { state: "waiting", decidedById: null, decidedAt: null, comment: null } as const;
  return [
    { ...base, id: "AC-0001", what: { kind: "grant", personId: "demo-md", roleId: "internal_auditor", orgNodeId: "big", from: null, until: null, reason: "" }, askedById: "demo-admin-2", askedAt: ago(400), state: "declined", decidedById: "demo-admin", decidedAt: ago(380), comment: "The Internal Auditor should be the only one with this role." },
    { ...base, id: "AC-0002", what: { kind: "grant", personId: "supervisor-gh-front-desk", roleId: "group_hr", orgNodeId: "guest-house", from: null, until: addDays(todayInLagos(now), 45), reason: "Stands in for Group HR at the Guest house until the end of the audit." }, askedById: "demo-admin-2", askedAt: ago(20) },
  ];
}

export function seedAccessEvents(now: Date): MockAccessEvent[] {
  const ago = (hours: number) => new Date(now.getTime() - hours * 3_600_000).toISOString();
  return [
    { id: "ev-1", personId: "demo-finance", roleId: null, title: "Given the role Group Finance, Babcock Investment Group", byId: "demo-admin", at: ago(410) },
    { id: "ev-2", personId: "staff-bk-stationery-2", roleId: null, title: "Blocked: Lost phone. Waiting for a new one.", byId: "demo-admin", at: ago(52) },
    { id: "ev-3", personId: null, roleId: "guest_house_manager", title: "Added: Change prices", byId: "demo-admin", at: ago(1_200) },
  ];
}

/** A round that began twelve days ago, with a few people already checked. */
export function seedReviewRounds(store: MockStore, now: Date): MockReviewRound[] {
  const at = new Date(now.getTime() - 100 * 3_600_000).toISOString();
  const done = store.people.filter((person) => person.status === "active" && !person.demoRole && person.id.startsWith("staff-")).slice(0, 6);
  return [{ startedOn: addDays(todayInLagos(now), -12), decisions: new Map(done.map(({ id }) => [id, { decision: "keep", byId: "demo-admin-2", at, note: null }])) }];
}
