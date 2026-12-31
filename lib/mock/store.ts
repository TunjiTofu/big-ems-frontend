import type { AppraisalCycle, AppraisalLibrary, CatalogueItem, Draft, ApprovalModule, ApprovalRule, ApprovalRuleStep, OrgNode, OrgRef, Settings, NotificationEvent } from "@/lib/api/types";
import type { CalendarDate } from "@/lib/dates";
import { seedApprovalRules, seedFallbackApprovers } from "@/lib/mock/seed/approval-rules";
import { type MockAppraisal, seedAppraisals } from "@/lib/mock/seed/appraisals";
import { seedCatalogue } from "@/lib/mock/seed/catalogue";
import { seedAppraisalLibrary } from "@/lib/mock/seed/appraisal-library";
import { seedOrgNodes } from "@/lib/mock/seed/organisation";
import { type MockPerson, seedPeople } from "@/lib/mock/seed/people";
import {
  type MockCorrection, type MockDelegation, type MockLeaveBalance, type MockLeavePlan, type MockNotice, type MockNotification,
  seedDelegations, seedLeavePlans, seedOpeningLeave, seedNotices, seedNotifications,
} from "@/lib/mock/seed/personal";
import { type MockRequest, type MockSpendingLimit, seedRequests, seedSpendingLimits } from "@/lib/mock/seed/requests";
import { type MockRole, seedRoles } from "@/lib/mock/seed/roles";
import { type StaffRecord, seedStaffRecords } from "@/lib/mock/seed/staff-records";
import { seedSettings } from "@/lib/mock/seed/settings";
import type { MockAccessChange, MockAccessEvent, MockAccount, MockReviewRound } from "@/lib/mock/access";
import { type MockAuditEntry, seedAudit } from "@/lib/mock/audit";
import { seedAccessChanges, seedAccessEvents, seedAccounts, seedReviewRounds } from "@/lib/mock/seed/access";
import { type MockFile, type MockUpload, seedFiles } from "@/lib/mock/seed/files";
import { depthIn, ruleWeight } from "@/modules/admin/rule-checks";
import { type MockPricedItem, seedVoucherPrices } from "@/lib/mock/seed/voucher-prices";

export type MockStore = {
  orgNodes: OrgNode[];
  roles: MockRole[];
  people: MockPerson[];
  approvalRules: ApprovalRule[];
  fallbackApprovers: Record<ApprovalModule, ApprovalRuleStep | null>;
  voucherPrices: MockPricedItem[];
  settings: Settings;
  requests: MockRequest[];
  spendingLimits: MockSpendingLimit[];
  /** What a requisition can ask for. */
  catalogue: CatalogueItem[];
  /** Leave taken before BIG-EMS. Everything since is counted from the requests. */
  openingLeave: MockLeaveBalance[];
  leavePlans: MockLeavePlan[];
  staffRecords: Map<string, StaffRecord>;
  /** Unfinished forms, by person and form. */
  drafts: Map<string, Draft>;
  /** Who looked at masked details, and when. */
  sensitiveViews: { viewerId: string; personId: string; what: string; at: string }[];
  appraisalLibrary: AppraisalLibrary;
  appraisalCycles: AppraisalCycle[];
  appraisals: MockAppraisal[];
  delegations: MockDelegation[];
  notices: MockNotice[];
  corrections: MockCorrection[];
  /** People who asked for text messages. */
  smsPeople: Set<string>;
  /** Events the Super Admin has turned off. */
  disabledEvents: Set<NotificationEvent>;
  notifications: MockNotification[];
  /** The day each person last read the privacy notice. */
  privacyNotices: Map<string, CalendarDate>;
  files: MockFile[];
  uploads: Map<string, MockUpload>;
  /** Short-lived permits to download through an outside link. */
  tickets: Map<string, { token: string; until: number }>;
  accounts: Map<string, MockAccount>;
  accessChanges: MockAccessChange[];
  accessEvents: MockAccessEvent[];
  reviewRounds: MockReviewRound[];
  /** Units and departments that are no longer used. */
  closedNodes: Set<string>;
  audit: MockAuditEntry[];
};

export function createStore(): MockStore {
  const orgNodes = seedOrgNodes();
  const store: MockStore = {
    orgNodes,
    roles: seedRoles(),
    people: seedPeople(orgNodes),
    approvalRules: seedApprovalRules(),
    fallbackApprovers: seedFallbackApprovers(),
    voucherPrices: seedVoucherPrices(),
    settings: seedSettings(),
    requests: [],
    spendingLimits: seedSpendingLimits(orgNodes),
    catalogue: seedCatalogue(),
    openingLeave: [],
    leavePlans: seedLeavePlans(new Date()),
    staffRecords: new Map(),
    drafts: new Map(),
    sensitiveViews: [],
    appraisalLibrary: seedAppraisalLibrary(),
    appraisalCycles: [],
    appraisals: [],
    delegations: [],
    notices: [],
    corrections: [],
    smsPeople: new Set(),
    disabledEvents: new Set(),
    notifications: [],
    privacyNotices: new Map(),
    files: [],
    uploads: new Map(),
    tickets: new Map(),
    accounts: new Map(),
    accessChanges: [],
    accessEvents: [],
    reviewRounds: [],
    closedNodes: new Set(),
    audit: [],
  };
  // These need the people, rules and settings above, and dates close to today.
  const now = new Date();
  for (const rule of store.approvalRules) rule.priority = ruleWeight(rule, depthIn(orgNodes));
  store.accounts = seedAccounts(store, now);
  store.requests = seedRequests(store, now);
  store.openingLeave = seedOpeningLeave(store);
  store.staffRecords = seedStaffRecords(store, now);
  const { cycles, appraisals } = seedAppraisals(store, now);
  store.appraisalCycles = cycles;
  store.appraisals = appraisals;
  store.delegations = seedDelegations(now);
  store.notices = seedNotices(now);
  store.notifications = seedNotifications(now);
  store.files = seedFiles(now);
  store.accessChanges = seedAccessChanges(now);
  store.accessEvents = seedAccessEvents(now);
  store.reviewRounds = seedReviewRounds(store, now);
  store.audit = seedAudit(store, now);
  return store;
}

// On globalThis so changes survive hot reloads and are shared by every route bundle.
const holder = globalThis as typeof globalThis & { __bigEmsMockStore?: MockStore };

export const getStore = (): MockStore => (holder.__bigEmsMockStore ??= createStore());
export const resetStore = (): MockStore => (holder.__bigEmsMockStore = createStore());

export const findNode = (store: MockStore, id: string) =>
  store.orgNodes.find((node) => node.id === id);
export const findPerson = (store: MockStore, id: string) =>
  store.people.find((person) => person.id === id);

export const orgPath = (store: MockStore, id: string) => findNode(store, id)?.path ?? "";

export function toRef(store: MockStore, personId: string | null): OrgRef | null {
  const person = personId === null ? undefined : findPerson(store, personId);
  return person ? { id: person.id, name: person.name } : null;
}

/** The closest node of one of these kinds, going up from `nodeId`. */
export function nearest(store: MockStore, nodeId: string, kinds: string[]): OrgRef | null {
  let node = findNode(store, nodeId);
  while (node && !kinds.includes(node.kind)) {
    node = node.parentId ? findNode(store, node.parentId) : undefined;
  }
  return node ? { id: node.id, name: node.name } : null;
}
