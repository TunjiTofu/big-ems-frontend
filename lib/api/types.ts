/** The contract between the screens and the API. The mock and Laravel both answer in these shapes. */
import type { CalendarDate } from "@/lib/dates";
import type { Grant } from "@/lib/permissions";

export type ListMeta = { page: number; perPage: number; total: number };
export type ListResponse<T> = { data: T[]; meta: ListMeta };
export type ItemResponse<T> = { data: T };
export type FieldErrors = Record<string, string[]>;

export type OrgNodeKind =
  | "division"
  | "unit"
  | "office"
  | "department"
  | "university"
  | "school";

export type OrgNode = {
  id: string;
  parentId: string | null;
  /** Ids from the top, joined with dots: `big.guest-house.front-desk`. */
  path: string;
  kind: OrgNodeKind;
  name: string;
  template: "Retail" | "Food service" | "Hospitality" | "Manufacturing" | null;
  /** Shift-based units must name a relief officer on leave requests. */
  shiftBased: boolean;
};

export type OrgRef = { id: string; name: string };

export type EmploymentType = "permanent" | "contract" | "casual" | "student_worker" | "intern";
export type PersonStatus = "active" | "ended";

export type PersonSummary = {
  id: string;
  staffNo: string | null;
  name: string;
  jobTitle: string;
  org_node_id: string;
  department: OrgRef | null;
  unit: OrgRef | null;
  employmentType: EmploymentType | null;
  status: PersonStatus;
};

export type Contact = { name: string; relationship: string; phone: string };
export type StaffDocumentType = "appointment_letter" | "identity" | "certificate" | "guarantor_form" | "contract" | "medical_certificate" | "other";
export type StaffDocument = { id: string; type: StaffDocumentType; name: string; fileName: string; expiresOn: CalendarDate | null; addedAt: string; addedBy: string };
export type StaffChangeType = "transfer" | "promotion" | "grade_change";
export type StaffHistoryType = StaffChangeType | "joined" | "ended" | "correction";
/** Dated entries. None is ever changed or removed. */
export type StaffHistoryEntry = {
  id: string;
  type: StaffHistoryType;
  /** What happened, for example "Moved from Checkout to Stockroom". */
  title: string;
  reason: string | null;
  effectiveDate: CalendarDate;
  recordedBy: string;
  recordedAt: string;
  /** True until the effective date arrives. */
  isPlanned: boolean;
};
/** Bank, tax and pension numbers show only their last four digits until someone asks to see them. */
export type PayDetails = { bankName: string; accountName: string; accountNumber: string; taxId: string; pensionProvider: string; pensionPin: string };
export type ExitTask = { id: string; label: string; done: boolean };
export type StaffExit = { lastDay: CalendarDate; reason: string; tasks: ExitTask[]; hasLeft: boolean };

/** A null section is one the viewer may not see. */
export type StaffDetail = PersonSummary & {
  email: string | null;
  phone: string | null;
  emergencyContact: Contact | null;
  grade: string | null;
  lineManager: OrgRef | null;
  startDate: CalendarDate | null;
  contractEnd: CalendarDate | null;
  hasAccount: boolean;
  personal: { dateOfBirth: CalendarDate | null; address: string; nextOfKin: Contact | null } | null;
  pay: PayDetails | null;
  documents: StaffDocument[] | null;
  history: StaffHistoryEntry[];
  exit: StaffExit | null;
};
export type NewStaffInput = {
  name: string;
  phone: string;
  email: string;
  dateOfBirth: CalendarDate | null;
  address: string;
  nextOfKin: Contact;
  emergencyContact: Contact;
  org_node_id: string;
  jobTitle: string;
  grade: string;
  employmentType: EmploymentType;
  startDate: CalendarDate;
  contractEnd: CalendarDate | null;
  pay: PayDetails;
  documents: StaffDocumentInput[];
  createAccount: boolean;
};
export type StaffDocumentInput = { type: StaffDocumentType; fileId: string; fileName: string; expiresOn: CalendarDate | null };
export type StaffChangeInput = { type: StaffChangeType; effectiveDate: CalendarDate; reason: string; org_node_id?: string; jobTitle?: string; grade?: string };
export type StaffFormInfo = { grades: string[]; sampleGrades: boolean };
export type ExitInfo = { tasks: ExitTask[]; /** Requests that only this person can approve now. */ approvalsWaiting: number; leaveDaysLeft: number };

export type Me = PersonSummary & {
  email: string | null;
  grants: Grant[];
  /** Units this person can work across. The unit switcher shows only when there are several. */
  units: OrgRef[];
  /** Read today, in Lagos time. The notice shows once a day. */
  privacyNoticeAccepted: boolean;
  idleSignOutMinutes: number;
};

export type ShellSummary = {
  approvalsWaiting: number;
  unreadNotifications: number;
  /** Set while a deputy is approving for this person. */
  delegation: { deputyName: string; endDate: CalendarDate } | null;
};

export type ApprovalStepState =
  | "done"
  | "current"
  | "waiting"
  | "returned"
  | "declined"
  | "skipped";

/** One line of an approval trail. The trail holds every step, including those not yet reached. */
export type ApprovalStep = {
  id: string;
  /** "Submitted", "Unit Manager" and so on. */
  role: string;
  person: { id: string; name: string } | null;
  state: ApprovalStepState;
  /** UTC. When the person acted, or null. */
  actedAt: string | null;
  comment: string | null;
  /** Why a step was skipped. */
  reason: string | null;
  /** The approver a deputy signs for. `person` is then the deputy. */
  signedFor: string | null;
  /** UTC. When this step became the current one. */
  waitingSince: string | null;
  /** UTC. */
  deadlineAt: string | null;
};

export type DemoPerson = {
  id: string;
  name: string;
  /** What this person demonstrates, for example "Unit Manager". For display only. */
  demoRole: string;
  place: string;
};

export type ApprovalModule = "leave" | "requisition" | "voucher";

export type ApprovalAction = "approve" | "return" | "decline";
export type RequestStatus =
  | "awaiting_approval"
  | "awaiting_room_check"
  | "awaiting_signatures"
  | "returned"
  | "approved"
  | "declined"
  | "expired"
  | "checked_in"
  | "awaiting_settlement"
  | "settled"
  | "cancelled"
  | "on_leave"
  | "awaiting_resumption"
  | "completed"
  | "being_fulfilled"
  | "partly_fulfilled"
  | "fulfilled"
  | "released"
  | "retirement_submitted"
  | "retired"
  | "overdue";

/** One request in a list, whichever module it comes from. The id is its reference number. */
export type ApprovalItem = {
  id: string;
  module: ApprovalModule;
  org_node_id: string;
  unit: OrgRef | null;
  requester: { id: string; name: string };
  submittedAt: string;
  status: RequestStatus;
  /** Kobo. Null for requests without an amount, such as leave. */
  amount: number | null;
  dates: { start: CalendarDate; end: CalendarDate } | null;
  steps: ApprovalStep[];
};

export type LeaveAction = "edit" | "cancel" | "resume" | "recall" | "letter";
export type Attachment = { id: string; name: string };
/** What happens at the end of leave. Null until the leave is approved. */
export type LeaveReturn = {
  /** The first working day after the leave, or after a recall. */
  expectedOn: CalendarDate;
  returnedOn: CalendarDate | null;
  confirmedBy: string | null;
  /** Working days late, so far or in the end. */
  lateDays: number;
};
export type LeaveRecall = { by: string; at: string; returnOn: CalendarDate; reason: string; creditedDays: number };

export type LeaveDecisionInfo = {
  kind: "leave";
  typeId: string;
  leaveType: string;
  days: { calendarDays: number; nonWorkingDays: number; holidays: number; workingDays: number };
  /** Null when no balance is kept for this type. */
  balance: { before: number; after: number } | null;
  reason: string | null;
  reliefOfficer: string | null;
  /** As a picker shows them. Only for the requester, to change a returned request. */
  reliefOfficerChoice: PersonChoice | null;
  contact: string | null;
  /** Null when files are attached that this person may not see. */
  attachments: Attachment[] | null;
  resumption: LeaveReturn | null;
  recall: LeaveRecall | null;
  /** What the signed-in person may do to this request, apart from deciding it. */
  actions: LeaveAction[];
  /** For the QR code on the approval letter. Null until the leave is approved. */
  verifyToken: string | null;
  /** Others in the department who are already away. Never says which type of leave. */
  clashes: { name: string; start: CalendarDate; end: CalendarDate }[];
  /** Days on which approving would leave too few people. A warning only. */
  staffing: { minimum: number; shortDates: CalendarDate[] };
};
export type RequisitionTypeId = "store" | "purchase" | "advance" | "service";
export type RequisitionAction = "edit" | "cancel" | "start" | "fulfil" | "release" | "retire" | "review";
/** One thing asked for. Costs are in kobo. `itemId` is null for an item that is not in the catalogue. */
export type RequisitionLine = { id: string; itemId: string | null; description: string; quantity: number; unitOfMeasure: string; unitCost: number; supplied: number };
/** One delivery. It can cover part of the request. */
export type Supply = { id: string; date: CalendarDate; note: string | null; by: string; at: string; lines: { lineId: string; quantity: number }[] };
export type Receipt = { id: string; date: CalendarDate; description: string; amount: number };
export type Retirement = { receipts: Receipt[]; note: string | null; attachments: Attachment[]; submittedAt: string };
export type CashAdvance = {
  retireBy: CalendarDate;
  released: { on: CalendarDate; by: string; reference: string | null } | null;
  /** The newest one sent. `returned` says that Finance sent it back. */
  retirement: Retirement | null;
  returned: { by: string; at: string; comment: string } | null;
  accepted: { by: string; at: string } | null;
  daysOverdue: number;
};
export type RequisitionDecisionInfo = {
  kind: "requisition";
  typeId: RequisitionTypeId;
  requisitionType: string;
  purpose: string;
  neededBy: CalendarDate;
  budgetLine: string;
  /** Empty for a cash advance. */
  lines: RequisitionLine[];
  attachments: Attachment[];
  /** What Finance has left for this unit and budget line. Null when no limit is set. */
  limit: { budgetLine: string; remaining: number; /** True once this request is counted in it. */ isReserved: boolean } | null;
  supplies: Supply[];
  started: { by: string; at: string } | null;
  /** Null for every other type. */
  advance: CashAdvance | null;
  /** What the signed-in person may do to this request, apart from deciding it. */
  actions: RequisitionAction[];
};
export type VoucherPayer = "department" | "central";
export type VoucherAction = "edit" | "change" | "cancel" | "check_rooms" | "check_in" | "charge" | "top_up" | "check_out" | "settle" | "print";
/** What the organising department asks for. The API works out every amount from it. */
export type VoucherRequest = {
  org_node_id: string;
  guests: string[];
  checkIn: CalendarDate;
  checkOut: CalendarDate;
  /** `count` is rooms, people or items. */
  rooms: { itemId: string; count: number }[];
  halls: { itemId: string; start: CalendarDate; end: CalendarDate }[];
  meals: { itemId: string; count: number; days: number }[];
  kitchen: { itemId: string; count: number }[];
  /** An estimate in kobo, or a quantity where the item has a price. */
  other: { itemId: string; count: number | null; amount: number | null }[];
  payer: VoucherPayer;
};
export type VoucherSection = { id: PriceSection; name: string; subtotal: number; lines: { description: string; working: string | null; amount: number }[] };
export type VoucherCharge = {
  id: string;
  section: PriceSection;
  description: string;
  working: string | null;
  amount: number;
  /** True when the guest paid it, so that it is not on the bill. */
  paidByGuest: boolean;
  by: string;
  at: string;
  /** Charged at check-in for the approved nights. Check-out corrects it. */
  isRoom: boolean;
  removed: { by: string; at: string; reason: string } | null;
};
export type VoucherTopUp = { id: string; amount: number; reason: string; by: string; at: string; state: "waiting" | "approved" | "returned" | "declined" | "withdrawn" };
export type VoucherStay = {
  checkedInOn: CalendarDate;
  checkedInBy: string;
  roomNumbers: string | null;
  checkedOutOn: CalendarDate | null;
  checkedOutBy: string | null;
};
export type VoucherSettlement = { amount: number; on: CalendarDate; reference: string; by: string; at: string };
export type VoucherDecisionInfo = {
  kind: "voucher";
  guests: string[];
  department: string;
  /** In words: the department's name, or the university's central account. */
  payer: string;
  nights: number;
  sections: VoucherSection[];
  /** Only for the requester, to change it. */
  request: VoucherRequest | null;
  /** Null until the guest arrives. */
  stay: VoucherStay | null;
  charges: VoucherCharge[];
  /** Kobo charged to the voucher so far. After check-out it is the bill. */
  charged: number;
  /** What is left of the approved total. */
  balance: number;
  topUps: VoucherTopUp[];
  settlement: VoucherSettlement | null;
  /** What the signed-in person may do to this voucher, apart from signing it. */
  actions: VoucherAction[];
  /** For the QR code. Null until the voucher is approved. */
  verifyToken: string | null;
};

export type ApprovalDetail = ApprovalItem & {
  info: LeaveDecisionInfo | RequisitionDecisionInfo | VoucherDecisionInfo;
  /** The approval steps from before the request was returned, changed and sent again. */
  earlierSteps: ApprovalStep[];
  /** What has happened to the step that was this person's to decide, or null. */
  outcome: { action: ApprovalAction; person: { id: string; name: string }; at: string } | null;
};

export type InboxTab = "waiting" | "done" | "delegated";
export type InboxResponse = { data: ApprovalItem[]; meta: ListMeta & { counts: Record<InboxTab, number> } };

/** A person as a picker shows them. */
export type PersonChoice = { id: string; name: string; staffNo: string | null; jobTitle: string; unit: string };

/** Someone who can be given a deputy, with the types of request they approve. */
export type ApproverChoice = PersonChoice & { modules: ApprovalModule[] };

export type Delegation = {
  id: string;
  /** The approver the deputy stands in for. */
  approver: { id: string; name: string; jobTitle: string };
  deputy: { id: string; name: string; jobTitle: string };
  startDate: CalendarDate;
  endDate: CalendarDate;
  modules: ApprovalModule[];
  state: "active" | "planned";
};
export type DelegationInput = { approverId: string; deputyId: string; startDate: CalendarDate; endDate: CalendarDate; modules: ApprovalModule[] };

export type NotificationEvent =
  | "approval_waiting"
  | "request_decided"
  | "delegation"
  | "appraisal_due"
  | "correction_requested"
  | "leave_update"
  | "requisition_update"
  | "voucher_update"
  | "file_shared"
  | "access_change"
  | "notice";
export type Notification = {
  id: string;
  event: NotificationEvent;
  title: string;
  /** UTC. */
  at: string;
  read: boolean;
  /** The address of the record it is about. */
  href: string;
};
/** The Super Admin decides which events notify people. */
export type NotificationSetting = { event: NotificationEvent; enabled: boolean };
/** In-app and email are always on, so SMS is the only choice a person has. */
export type NotificationPreferences = { sms: boolean };

export type CorrectionRequest = { id: string; field: string; details: string; sentAt: string; sentTo: string };

export type Notice = { id: string; title: string; body: string; publishedAt: string; audience: string };

/** Days in working days. `pending` days are in requests that nobody has decided yet; they are still part of `remaining`. */
export type LeaveBalance = { typeId: string; name: string; entitled: number; taken: number; pending: number; remaining: number; sample: boolean };
export type LeaveItem = ApprovalItem & { leaveType: string; workingDays: number; resumption: LeaveReturn | null };
export type LeaveInput = {
  typeId: string;
  start: CalendarDate;
  end: CalendarDate;
  reason: string;
  reliefOfficerId: string | null;
  contact: string;
  attachments: Attachment[];
};
/** Everything the request form needs to show its working and check itself. */
export type LeaveFormInfo = {
  types: LeaveType[];
  balances: LeaveBalance[];
  isReliefRequired: boolean;
  certificateAfterDays: number;
  sample: boolean;
  workingWeek: number[];
  holidays: PublicHoliday[];
  /** Dates of the person's own open and approved requests. */
  booked: { id: string; start: CalendarDate; end: CalendarDate }[];
};
export type LeaveCalendar = { place: string; workingWeek: number[]; holidays: PublicHoliday[]; people: AwayPerson[] };
export type LeavePlanStatus = "proposed" | "agreed" | "change_requested";
export type LeavePlanEntry = {
  id: string;
  person: OrgRef;
  department: string;
  start: CalendarDate;
  end: CalendarDate;
  workingDays: number;
  status: LeavePlanStatus;
  comment: string | null;
  decidedBy: string | null;
  /** Others in the department whose plans or approved leave share dates. */
  clashes: { name: string; start: CalendarDate; end: CalendarDate }[];
  /** Days that would leave the department short of people. */
  shortDates: CalendarDate[];
  isMine: boolean;
  /** True when the signed-in person agrees the plan. */
  canDecide: boolean;
};
export type LeavePlan = { year: number; entries: LeavePlanEntry[]; plannedDays: number; annualDays: number | null; sample: boolean };
export type TeamLeaveBalance = OrgRef & { department: string; unit: string; balances: LeaveBalance[]; takenDays: number };
export type LeaveTaken = { unit: OrgRef; typeId: string; leaveType: string; requests: number; days: number };
export type LeaveLiability = { unit: OrgRef; people: number; days: number };
export type AwayPerson = { id: string; name: string; unit: string; start: CalendarDate; end: CalendarDate };
export type AppraisalStage = "goals" | "self_review" | "manager_review" | "meeting" | "second_level_review" | "calibration" | "outcome";
/** A person's kind of work. It decides their KPIs and their competencies. */
export type StaffCategory = "frontline" | "supervisor" | "manager";
export type KpiDirection = "higher" | "lower";
export type Kpi = {
  id: string;
  name: string;
  /** For example "%" or "complaints". */
  measure: string;
  /** Whether a higher or a lower result is better. */
  direction: KpiDirection;
  /** False once HR stops using it. Appraisals that have it keep it. */
  active: boolean;
  sample: boolean;
};
export type RoleTemplate = {
  id: string;
  name: string;
  category: StaffCategory;
  /** The kind of unit it is for, for example "Retail". */
  unitTemplate: string;
  kpis: { kpiId: string; target: number; weight: number }[];
  sample: boolean;
};
export type Competency = {
  id: string;
  name: string;
  /** What each rating from 1 to 5 looks like. */
  levels: string[];
  categories: StaffCategory[];
  sample: boolean;
};
export type AppraisalLibrary = { kpis: Kpi[]; templates: RoleTemplate[]; competencies: Competency[] };

/** The figures in force when a cycle was opened. Later changes never alter its scores. */
export type AppraisalRules = {
  split: { kpi: number; competency: number };
  kpiConversion: { fromPercent: number; score: number }[];
  ratingBands: { from: number; label: string }[];
  annualSplit: { quarters: number; review: number };
};
export type AppraisalCycleType = "quarterly" | "annual";
export type AppraisalCycle = {
  id: string;
  name: string;
  type: AppraisalCycleType;
  start: CalendarDate;
  end: CalendarDate;
  status: "open" | "closed";
  rules: AppraisalRules;
};
export type AppraisalCycleSummary = AppraisalCycle & { people: number; finished: number; overdue: number; openAppeals: number };

export type AppraisalKpi = Pick<Kpi, "id" | "name" | "measure" | "direction"> & { target: number; weight: number };
export type KpiEntry = { id: string; actual: number; evidence: string; comment: string; attachments: Attachment[] };
export type CompetencyEntry = { id: string; rating: number; comment: string };
/** One set of results and ratings: the person's own, the manager's, or the agreed one. */
export type AppraisalSheet = { kpis: KpiEntry[]; competencies: CompetencyEntry[] };

export type Recommendation = "increment" | "promotion" | "training" | "improvement_plan";
/** Who a stage waits for. */
export type AppraisalActor = "person" | "manager" | "second" | "hr" | "appeal";
export type AppraisalAction =
  | "set_goals" | "decide_goals" | "self_review" | "manager_review" | "record_meeting" | "respond" | "second_review" | "appeal" | "decide_appeal";

export type AppraisalTask = {
  id: string;
  cycle: string;
  person: OrgRef;
  stage: AppraisalStage;
  /** The due date of this stage. */
  dueDate: CalendarDate;
  /** Null once the appraisal is finished. */
  waitsOn: { actor: AppraisalActor; role: string; name: string | null } | null;
  /** True when the signed-in person has to act on this stage. */
  isYourTurn: boolean;
};
export type TeamAppraisal = AppraisalTask & { unit: OrgRef | null; department: string };
/** A finished appraisal. */
export type PastAppraisal = { id: string; cycle: string; score: number | null; band: string | null };
export type PersonAppraisals = { current: AppraisalTask[]; past: PastAppraisal[] };

export type AppraisalMeeting = { heldOn: CalendarDate; strengths: string; gaps: string; developmentPlan: string };
export type AppraisalDetail = AppraisalTask & {
  type: AppraisalCycleType;
  period: { start: CalendarDate; end: CalendarDate };
  isOpen: boolean;
  jobTitle: string;
  department: string;
  manager: OrgRef | null;
  secondReviewer: OrgRef | null;
  rules: AppraisalRules;
  kpis: AppraisalKpi[];
  competencies: Competency[];
  self: AppraisalSheet | null;
  /** Null for the person until the manager shares it for the meeting. */
  managerSheet: AppraisalSheet | null;
  agreed: AppraisalSheet | null;
  /** Annual only: the scores of the finished quarters in the same year. */
  quarters: { cycle: string; score: number }[];
  meeting: AppraisalMeeting | null;
  /** The day the manager shared their ratings. The meeting is on that day or later. Null before then. */
  sharedOn: CalendarDate | null;
  response: { choice: "acknowledged" | "disagreed"; comment: string; at: string } | null;
  /** The manager proposes them at the meeting. Null for the person until the outcome. */
  recommendations: Recommendation[] | null;
  trainingNeed: string | null;
  calibration: { score: number; reason: string; by: string; at: string } | null;
  /** Null until the outcome. */
  outcome: { score: number; band: string } | null;
  /** Why it came back, for the people who have to know. */
  note: { by: string; text: string; at: string } | null;
  appeal: { reason: string; at: string; decision: "review_again" | "keep" | null; comment: string | null; by: string | null } | null;
  history: { id: string; title: string; person: string; at: string }[];
  actions: AppraisalAction[];
};

export type AppraisalCompletion = { unit: OrgRef; people: number; stages: Partial<Record<AppraisalStage, number>>; finished: number; overdue: number };
export type RatingSpread = { unit: OrgRef; people: number; average: number; bands: { label: string; count: number }[] };
export type KpiAchievement = { unit: OrgRef; kpiId: string; kpi: string; people: number; averagePercent: number };
export type TrainingNeed = { id: string; person: string; unit: OrgRef; need: string };
export type CalibrationRow = { id: string; person: string; unit: OrgRef; manager: string | null; agreedScore: number; change: AppraisalDetail["calibration"]; score: number; band: string };
export type SettlementSummary = { count: number; total: number; oldest: { id: string; payer: string; amount: number }[] };

export type ApprovalRuleStep = {
  role: string;
  label: string;
  deadlineHours: number;
};

export type ApprovalRule = {
  id: string;
  module: ApprovalModule;
  /** Null means any unit. */
  org_node_id: string | null;
  /** Null means any request type. */
  requestType: string | null;
  itemCategory: string | null;
  /** Kobo, inclusive. Null means no limit. */
  minAmount: number | null;
  maxAmount: number | null;
  maxDays: number | null;
  /** The highest matching priority wins. */
  priority: number;
  steps: ApprovalRuleStep[];
  /** True while the figures are placeholders and not BIG policy. */
  sample: boolean;
};

export type ApprovalPreviewInput = {
  module: ApprovalModule;
  org_node_id: string;
  requestType?: string;
  itemCategory?: string;
  /** Kobo. */
  amount?: number;
  days?: number;
  /** Defaults to the signed-in person. */
  requesterId?: string;
};

export type ApprovalPreviewStep = {
  sequence: number;
  role: string;
  label: string;
  person: { id: string; name: string } | null;
  state: "waiting" | "skipped" | "unassigned";
  reason: string | null;
  deadlineHours: number;
};

export type ApprovalPreview = {
  ruleId: string;
  steps: ApprovalPreviewStep[];
  /** False when nobody is left to approve, or a step has no approver. */
  canSubmit: boolean;
  problem: string | null;
};

export type PriceSection = "A" | "B" | "C" | "D" | "E";
export type PriceBasis = "per_night" | "per_day" | "per_person" | "per_item" | "estimate";
export type PriceChange = {
  /** Kobo. */
  amount: number;
  validFrom: CalendarDate;
  changedBy: string;
  /** UTC timestamp. */
  changedAt: string;
};

export type PricedItem = {
  id: string;
  org_node_id: string;
  section: PriceSection;
  name: string;
  basis: PriceBasis;
  active: boolean;
  /** Price in force today, in kobo. Null means "No price set". */
  price: number | null;
  /** Present only for people allowed to see price history. */
  history?: PriceChange[];
};

/** `sample` marks a placeholder that BIG has not confirmed. Show it as "Sample". */
export type Setting<T> = { value: T; sample: boolean };

export type PublicHoliday = { date: CalendarDate; name: string };
export type LeaveType = {
  id: string;
  name: string;
  /** Where the yearly days come from: the person's grade, one figure for everybody, or no balance at all. */
  balance: "grade" | "fixed" | "none";
  /** Only with a fixed balance. */
  yearlyDays: number | null;
  allowsOverBalance: boolean;
  needsReason: boolean;
  /** Over the number of days set for all of these types. */
  needsCertificate: boolean;
  /** For leave that nobody can plan, such as sick leave. */
  allowsPastDates: boolean;
};

export type Settings = {
  calendar: {
    /** ISO weekdays, by unit id. `default` covers every other unit. */
    workingWeek: Setting<Record<string, number[]>>;
    publicHolidays: Setting<PublicHoliday[]>;
  };
  leave: {
    types: Setting<LeaveType[]>;
    entitlements: Setting<{ grade: string; annualDays: number }[]>;
    carryOverDays: Setting<number>;
    certificateAfterDays: Setting<number>;
    /** People each department needs on any day. `default` covers every other department. */
    minimumStaffing: Setting<Record<string, number>>;
  };
  appraisal: {
    split: Setting<{ kpi: number; competency: number }>;
    /** Percentage of target achieved, from this value up, gives this score. */
    kpiConversion: Setting<{ fromPercent: number; score: number }[]>;
    ratingBands: Setting<{ from: number; label: string }[]>;
    /** How the quarters and the annual review make the annual score. */
    annualSplit: Setting<{ quarters: number; review: number }>;
    /** Days to finish each stage. */
    stageDays: Setting<number>;
  };
  vouchers: { nextNumber: Setting<string> };
  system: {
    idleSignOutMinutes: Setting<number>;
    recycleBinDays: Setting<number>;
    storagePerPersonMb: Setting<number>;
    storagePerUnitMb: Setting<number>;
    /** Links for people outside BIG. Off until the Super Admin turns it on. */
    outsideSharing: Setting<boolean>;
    accessReviewMonths: Setting<number>;
  };
};
export type SettingsGroup = keyof Settings;

/** A form that is not finished. Kept by the API, never in the browser. */
export type Draft = { values: Record<string, unknown>; savedAt: string };

// ---- Requisitions

export type RequisitionItem = ApprovalItem & { typeId: RequisitionTypeId; requisitionType: string; budgetLine: string; purpose: string; neededBy: CalendarDate; advance: CashAdvance | null };
export type CatalogueItem = { id: string; name: string; unitOfMeasure: string; /** Kobo, for one. */ estimate: number; category: string | null };
/** A budget line of the person's unit, with what is left of its limit. `pending` is asked for but not approved, and still part of `remaining`. */
export type BudgetChoice = { budgetLine: string; category: string | null; amount: number; remaining: number; pending: number; sample: boolean };
export type RequisitionFormInfo = {
  unit: OrgRef;
  place: string;
  catalogue: CatalogueItem[];
  budgets: BudgetChoice[];
  /** An advance of this person that is past its date. It blocks another one. */
  overdueAdvance: { id: string; retireBy: CalendarDate } | null;
};
export type RequisitionInput = {
  typeId: RequisitionTypeId;
  budgetLine: string;
  neededBy: CalendarDate;
  purpose: string;
  lines: Pick<RequisitionLine, "id" | "itemId" | "description" | "quantity" | "unitOfMeasure" | "unitCost">[];
  /** Kobo. For a cash advance only, like `retireBy`. */
  amount: number | null;
  retireBy: CalendarDate | null;
  attachments: Attachment[];
};
export type RequisitionDraft = { typeId: RequisitionTypeId; savedAt: string };
export type RetirementInput = { receipts: Receipt[]; note: string; attachments: Attachment[] };

export type AdvanceTab = "mine" | "release" | "review" | "overdue" | "unretired" | "all";
export type AdvanceList = ListResponse<RequisitionItem> & { meta: ListMeta & { counts: Record<AdvanceTab, number> } };

export type OpenRequisition = RequisitionItem & { ageDays: number };
export type ApprovalTime = { unit: OrgRef; approved: number; averageHours: number; longestHours: number };
export type RequisitionSpend = { id: string; unit: OrgRef; item: string; unitOfMeasure: string; quantity: number; requests: number; amount: number };

export type SpendingLimit = {
  id: string;
  unit: OrgRef;
  budgetLine: string;
  amount: number;
  used: number;
  pending: number;
  remaining: number;
  sample: boolean;
  /** Newest first. */
  history: { at: string; by: string; from: number | null; to: number; reason: string }[];
};
export type SpendingLimits = ListResponse<SpendingLimit> & { meta: ListMeta & { budgetLines: string[] } };

// ---- Guest vouchers

export type VoucherItem = ApprovalItem & Pick<VoucherDecisionInfo, "guests" | "department" | "payer" | "nights" | "stay" | "charged" | "balance" | "settlement"> & {
  /** For example "2 × Senior deluxe". */
  rooms: string[];
};
export type VoucherGroup = "all" | "signing" | "returned" | "approved" | "checked_in" | "to_settle" | "settled" | "ended";
export type VoucherList = ListResponse<VoucherItem> & { meta: ListMeta & { counts: Record<VoucherGroup, number>; /** Departments with a voucher in the list. */ departments: OrgRef[] } };
export type VoucherFormInfo = {
  /** Departments this person can raise a voucher for. */
  departments: OrgRef[];
  /** Everything on offer. While a sent voucher is changed, it keeps the prices it was sent with. */
  items: PricedItem[];
};
export type FrontDesk = { arriving: VoucherItem[]; staying: VoucherItem[] };
export type PayerTotal = { payer: string; name: string; bills: number; amount: number; oldest: CalendarDate };
export type SettlementList = ListResponse<VoucherItem> & { meta: ListMeta & { counts: { waiting: number; settled: number }; /** Bills that are still open, by payer. */ payers: PayerTotal[] } };

export type VoucherSpend = { id: string; name: string; vouchers: number; nights: number; approved: number; actual: number };
export type VoucherComparison = { id: string; guests: string[]; department: string; checkedOutOn: CalendarDate; approved: number; actual: number };
export type SignatoryLoad = { id: string; name: string; role: string; vouchers: number; amount: number; oldest: string };
export type PriceChangeRow = { id: string; item: string; section: PriceSection; previous: number | null; price: number; validFrom: CalendarDate; changedBy: string; changedAt: string };

/** What the public check page says. Never a name or an amount. */
export type Verification = { kind: "voucher" | "leave"; reference: string; isValid: boolean; /** Why it is not valid. */ reason: string | null; start: CalendarDate; end: CalendarDate };

// ---- Files

/** What somebody may do with a file or folder. Each level includes the ones before it. */
export type FileLevel = "view" | "comment" | "edit" | "manage";
export type ShareLevel = Exclude<FileLevel, "manage">;
export type ScanState = "checking" | "clean" | "infected";
export type FileKind = "folder" | "pdf" | "image" | "word" | "excel" | "other";
/** `mine` is a person's private space. The others belong to a place in the organisation. */
export type FileSpace = {
  /** `me` for the person's own space, else the id of the unit, office or department. */
  id: string;
  kind: "mine" | "unit" | "department";
  name: string;
  canAdd: boolean;
  /** Bytes. */
  used: number;
  limit: number;
  sample: boolean;
};
export type FileLock = { by: string; at: string; isMine: boolean };
export type FileItem = {
  id: string;
  kind: FileKind;
  name: string;
  owner: OrgRef;
  updatedAt: string;
  /** Bytes. Null for a folder. */
  size: number | null;
  isShared: boolean;
  lock: FileLock | null;
  /** Null for a folder. */
  scan: ScanState | null;
  /** An official record that has to be kept. */
  isOfficial: boolean;
  /** Where it is, in words: "Guest house › Policies". */
  place: string;
};
export type FileCrumb = { id: string | null; name: string; /** Set on the first crumb, which is a space. */ spaceId: string | null };
export type FileListing = ListResponse<FileItem> & { meta: ListMeta & { crumbs: FileCrumb[]; canAdd: boolean; /** The open folder, or null at the top of a space. */ folder: { id: string; actions: FileAction[] } | null } };
export type FileAction = "download" | "comment" | "new_version" | "rename" | "move" | "tag" | "link" | "check_out" | "release" | "restore_version" | "share" | "share_outside" | "delete";
export type FileVersion = { id: string; number: number; size: number; by: string; at: string; note: string | null; scan: ScanState; isCurrent: boolean };
export type ShareTargetKind = "person" | "role" | "department" | "unit";
export type FileAccess = {
  id: string;
  kind: ShareTargetKind | "space" | "owner";
  name: string;
  level: FileLevel;
  endDate: CalendarDate | null;
  /** The folder it comes from, when it was shared with that folder. */
  from: string | null;
  canRemove: boolean;
};
export type FileEvent = { id: string; title: string; person: string; at: string };
export type FileComment = { id: string; by: string; at: string; text: string };
export type LinkedRecord = { id: string; kind: "leave" | "requisition" | "voucher" | "staff"; name: string; href: string };
export type OutsideLink = { id: string; address: string; expiresOn: CalendarDate; by: string; opened: number };
export type FileDetail = FileItem & {
  crumbs: FileCrumb[];
  level: FileLevel;
  /** True when the person can open it only because they oversee every private file. */
  isOversight: boolean;
  tags: string[];
  actions: FileAction[];
  access: FileAccess[];
  versions: FileVersion[];
  activity: FileEvent[];
  comments: FileComment[];
  links: LinkedRecord[];
  official: { reason: string; keepUntil: CalendarDate } | null;
  /** How it can be shown. Null means that it can only be downloaded. */
  preview: { kind: "pdf" | "image"; /** The words in it, for people who cannot see the pages. */ text: string } | null;
  outsideLinks: OutsideLink[];
  outsideSharingAllowed: boolean;
};
export type DeletedFile = Pick<FileItem, "id" | "kind" | "name" | "owner" | "size" | "place"> & { deletedAt: string; deletedBy: string; /** Then it is gone for good. */ goneOn: CalendarDate };
export type DeletedFileList = ListResponse<DeletedFile> & { meta: ListMeta & { days: number; sample: boolean } };
export type FileQuery = { view?: "folder" | "shared" | "recent" | "search"; space?: string; folder?: string; /** Words in names, tags and text. */ search?: string; kind?: FileKind; sort?: string; page?: number; perPage?: number };
export type FileDestination = { id: string; spaceId: string; folderId: string | null; name: string };
export type UploadStart = {
  id: string;
  /** Bytes in one part. */
  partSize: number;
  received: number;
  /** A file with this name is already there. */
  clash: { id: string; name: string; /** False when the person may not change that file, or it is locked. */ canAddVersion: boolean } | null;
};
export type ShareInput = { kind: ShareTargetKind; targetId: string; level: ShareLevel; endDate: CalendarDate | null };
export type SharePreview = { name: string; people: number };
export type OversightPerson = PersonChoice & { files: number; size: number; hasLeft: boolean };
export type FileReports = {
  storage: { id: string; name: string; files: number; used: number; limit: number }[];
  outside: { id: string; name: string; owner: string; expiresOn: CalendarDate; opened: number }[];
  mostUsed: { id: string; name: string; place: string; opened: number }[];
  pastRetention: { id: string; name: string; place: string; keepUntil: CalendarDate }[];
};
/** What somebody outside BIG sees after the right password. */
export type OutsideFile = { name: string; size: number; expiresOn: CalendarDate; /** Works for a few minutes. */ downloadPath: string };

// ---- Admin

export type OrgNodeDetail = OrgNode & {
  people: number;
  manager: OrgRef | null;
  isClosed: boolean;
  /** Why it cannot be closed now, or null. */
  closeProblem: string | null;
};
export type UnitTemplate = { id: NonNullable<OrgNode["template"]>; departments: string[]; shiftBased: boolean; kpis: number };
export type NewUnitInput = { template: UnitTemplate["id"]; name: string; shiftBased: boolean; workingWeek: number[]; departments: string[]; managerId: string | null };

export type AccountState = "active" | "invited" | "blocked" | "none";
export type AccountSummary = {
  id: string;
  name: string;
  email: string | null;
  staffNo: string | null;
  jobTitle: string;
  place: string;
  state: AccountState;
  roles: string[];
  hasSensitive: boolean;
  lastSignInAt: string | null;
};
export type RoleGrant = {
  id: string;
  role: OrgRef;
  /** Null means the person's own records only. */
  place: OrgRef | null;
  from: CalendarDate | null;
  until: CalendarDate | null;
  state: "current" | "planned" | "ended" | "waiting";
  givenBy: string | null;
  givenAt: string | null;
  /** Why it was given in spite of a conflict. */
  reason: string | null;
};
export type PersonConflict = { id: string; explanation: string; roles: [string, string]; reason: string | null };
/** One permission of one person, and every role that gives it. */
export type EffectiveAccess = { permission: string; sources: { role: string; place: string }[] };
export type AccountDetail = AccountSummary & {
  blocked: { reason: string; by: string; at: string } | null;
  grants: RoleGrant[];
  access: EffectiveAccess[];
  conflicts: PersonConflict[];
  history: { id: string; title: string; person: string; at: string }[];
  lastReview: { decision: "keep" | "change"; by: string; at: string } | null;
  /** Why the signed-in admin cannot change this account, or null. */
  changeProblem: string | null;
};
export type AccountCounts = Record<"all" | AccountState, number>;
export type AccountList = ListResponse<AccountSummary> & { meta: ListMeta & { counts: AccountCounts } };
export type RoleGrantInput = { roleId: string; orgNodeId: string | null; from: CalendarDate | null; until: CalendarDate | null; reason: string };
/** What would happen, before anything is saved. */
export type RoleGrantCheck = { conflicts: { id: string; explanation: string; roles: [string, string] }[]; sensitive: string[]; needsApproval: boolean };

export type RoleSummary = { id: string; name: string; description: string; permissions: string[]; people: number; hasSensitive: boolean; retired: boolean };
export type RoleDetail = RoleSummary & {
  holders: { id: string; name: string; place: string | null }[];
  /** Approval rules that send requests to this role. */
  rules: number;
  changeProblem: string | null;
  retireProblem: string | null;
  canDelete: boolean;
  /** A change that waits for a second Super Admin. */
  waitingChange: string | null;
  history: { id: string; title: string; person: string; at: string }[];
};
export type RoleInput = { name: string; description: string; permissions: string[] };
/** What a changed role would mean for the people who hold it, before anything is saved. */
export type RoleChangeCheck = { added: string[]; removed: string[]; people: number; sensitive: string[]; needsApproval: boolean; conflicts: { person: string; explanation: string }[] };
export type InviteInput = { name: string; email: string; jobTitle: string; orgNodeId: string; roleId: string; until: CalendarDate | null; reason: string };

export type AccessChangeState = "waiting" | "approved" | "declined" | "withdrawn";
/** Sensitive access that a second Super Admin has to approve. */
export type AccessChange = {
  id: string;
  title: string;
  /** For example the role's new permissions, in words. */
  details: string[];
  sensitive: string[];
  reason: string | null;
  askedBy: OrgRef;
  askedAt: string;
  state: AccessChangeState;
  decidedBy: string | null;
  decidedAt: string | null;
  comment: string | null;
  canDecide: boolean;
  canWithdraw: boolean;
  /** Why the signed-in Super Admin cannot decide it. */
  problem: string | null;
};
export type AccessChangeList = ListResponse<AccessChange> & { meta: ListMeta & { counts: { waiting: number; decided: number }; /** False when there is nobody else to approve. */ hasSecondAdmin: boolean } };
/** Saved at once, or waiting for a second Super Admin. */
export type AccessResult<T> = { data: T; meta: { waitingFor: string | null } };

export type AccessReviewRow = { id: string; name: string; jobTitle: string; place: string; roles: string[]; conflicts: { explanation: string; reason: string | null }[]; hasSensitive: boolean; decision: "keep" | "change" | null; decidedBy: string | null; decidedAt: string | null; note: string | null; isMe: boolean };
export type AccessReviewTab = "open" | "sensitive" | "conflicts" | "done";
export type AccessReviewList = ListResponse<AccessReviewRow> & { meta: ListMeta & { counts: Record<AccessReviewTab, number>; round: { name: string; startedOn: CalendarDate; dueOn: CalendarDate; total: number; isOverdue: boolean } } };

export type RuleInput = Omit<ApprovalRule, "id" | "priority" | "sample">;
export type RuleRole = OrgRef & { hasPeople: boolean };
export type RuleWarning = { kind: "gap" | "overlap" | "missing"; message: string; ruleIds: string[] };
export type RuleBook = { rules: ApprovalRule[]; warnings: RuleWarning[]; /** Roles that may approve each type of request. */ roles: Record<ApprovalModule, RuleRole[]>; requestTypes: Record<ApprovalModule, OrgRef[]>; itemCategories: OrgRef[] };

export type AuditModule = "account" | "staff" | "leave" | "appraisal" | "requisition" | "voucher" | "file" | "access" | "organisation" | "approval_rule" | "settings";
export type AuditEntry = {
  id: string;
  at: string;
  person: OrgRef | null;
  module: AuditModule;
  /** For example "Leave request approved". */
  action: string;
  /** The reference number or name of the record. */
  record: string | null;
  ip: string;
  changes: { field: string; before: string | null; after: string | null }[];
};
export type AuditQuery = { search?: string; module?: AuditModule; personId?: string; from?: CalendarDate; to?: CalendarDate; page?: number; perPage?: number };
export type SystemSettingsInput = { idleSignOutMinutes: number; recycleBinDays: number; storagePerPersonMb: number; storagePerUnitMb: number; outsideSharing: boolean };
