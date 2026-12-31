import type { ApprovalModule, ApprovalRule, ApprovalRuleStep } from "@/lib/api/types";

/** Decided by the project owner: docs/DECISIONS.md. */
const DEADLINE_HOURS = 48;

const step = (role: string, label: string): ApprovalRuleStep => ({
  role,
  label,
  deadlineHours: DEADLINE_HOURS,
});

const SUPERVISOR = step("supervisor", "Supervisor");
const UNIT_MANAGER = step("unit_manager", "Unit Manager");
const GROUP_HR = step("group_hr", "Group HR");
const GROUP_FINANCE = step("group_finance", "Group Finance");
const GROUP_MD = step("group_md", "Group MD");
const CENTRAL_STORE = step("central_store_officer", "Central Store");

const ANY = {
  org_node_id: null,
  requestType: null,
  itemCategory: null,
  minAmount: null,
  maxAmount: null,
  maxDays: null,
  priority: 0,
  sample: true,
} as const;

/**
 * Offices have no Supervisor or Unit Manager, so the Group MD stands in for both, once.
 * The Group MD is not asked a second time on larger requisitions.
 */
const officeRules = (officeId: string): ApprovalRule[] => [
  {
    ...ANY,
    id: `leave-${officeId}`,
    module: "leave",
    org_node_id: officeId,
    priority: 10,
    sample: false,
    steps: [GROUP_MD, GROUP_HR],
  },
  {
    ...ANY,
    id: `requisition-${officeId}`,
    module: "requisition",
    org_node_id: officeId,
    minAmount: 0,
    priority: 10,
    sample: false,
    steps: [GROUP_MD, GROUP_FINANCE],
  },
];

/** Who approves when every step was skipped. Null means the request stays blocked. */
export const seedFallbackApprovers = (): Record<ApprovalModule, ApprovalRuleStep | null> => ({
  leave: GROUP_HR,
  requisition: GROUP_FINANCE,
  voucher: null,
});

/**
 * Blueprint section 4, "Example rules", with the owner's decisions from docs/DECISIONS.md.
 * Amounts are placeholders, in kobo.
 */
export const seedApprovalRules = (): ApprovalRule[] => [
  {
    // The blueprint states this chain for annual leave. The owner extended it to every type.
    ...ANY,
    id: "leave-standard",
    module: "leave",
    sample: false,
    steps: [SUPERVISOR, UNIT_MANAGER, GROUP_HR],
  },
  {
    ...ANY,
    id: "leave-guest-house-short-casual",
    module: "leave",
    org_node_id: "guest-house",
    requestType: "casual",
    maxDays: 2,
    priority: 10,
    steps: [UNIT_MANAGER],
  },
  {
    ...ANY,
    id: "requisition-up-to-100k",
    module: "requisition",
    minAmount: 0,
    maxAmount: 100_000_00,
    steps: [UNIT_MANAGER, GROUP_FINANCE],
  },
  {
    ...ANY,
    id: "requisition-100k-to-1m",
    module: "requisition",
    minAmount: 100_000_01,
    maxAmount: 1_000_000_00,
    steps: [UNIT_MANAGER, GROUP_FINANCE, GROUP_MD],
  },
  {
    ...ANY,
    id: "requisition-above-1m",
    module: "requisition",
    minAmount: 1_000_000_01,
    steps: [UNIT_MANAGER, GROUP_FINANCE, GROUP_MD],
  },
  {
    ...ANY,
    id: "requisition-block-raw-materials",
    module: "requisition",
    org_node_id: "block-industry",
    itemCategory: "raw_materials",
    minAmount: 0,
    maxAmount: 1_000_000_00,
    priority: 10,
    steps: [UNIT_MANAGER, CENTRAL_STORE, GROUP_FINANCE],
  },
  {
    // Departs from the blueprint, which stops at Group Finance for any amount.
    ...ANY,
    id: "requisition-block-raw-materials-above-1m",
    module: "requisition",
    org_node_id: "block-industry",
    itemCategory: "raw_materials",
    minAmount: 1_000_000_01,
    priority: 10,
    steps: [UNIT_MANAGER, CENTRAL_STORE, GROUP_FINANCE, GROUP_MD],
  },
  ...officeRules("group-office"),
  ...officeRules("central-store"),
  {
    // From the paper form. The guest house confirms rooms before this chain starts.
    ...ANY,
    id: "voucher-standard",
    module: "voucher",
    sample: false,
    steps: [
      step("head_of_department", "Head of Department"),
      step("dean", "Dean"),
      step("director_external_affairs", "Director External Affairs, Logistics & Protocol"),
      step("president_vice_chancellor", "President/Vice-Chancellor"),
    ],
  },
];
