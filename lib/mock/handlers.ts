import { z } from "zod";
import type {
  DemoPerson,
  Me,
  OrgRef,
  PersonSummary,
  SettingsGroup,
} from "@/lib/api/types";
import { todayInLagos } from "@/lib/dates";
import { type Permission, isWithin } from "@/lib/permissions";
import { SESSION_COOKIE } from "@/lib/session/shared";
import { previewRoute } from "@/lib/mock/approval-engine";
import {
  type Context,
  type MockRoute,
  type PublicContext,
  type Result,
  forbidden,
  grantsFor,
  invalid,
  notFound,
  paginate,
  parse,
  text,
} from "@/lib/mock/http";
import type { MockPerson } from "@/lib/mock/seed/people";
import { leaveRoutes } from "@/lib/mock/leave-handlers";
import { appraisalRoutes } from "@/lib/mock/appraisal-handlers";
import { applyDueChanges, staffRoutes, toSummary } from "@/lib/mock/staff-handlers";
import { requisitionRoutes } from "@/lib/mock/requisition-handlers";
import { adminRoutes } from "@/lib/mock/admin-handlers";
import { fileRoutes } from "@/lib/mock/file-handlers";
import { voucherRoutes } from "@/lib/mock/voucher-handlers";
import { inboxRoutes } from "@/lib/mock/inbox-handlers";
import { personalRoutes } from "@/lib/mock/personal-handlers";
import { type MockStore, findNode, findPerson, orgPath, resetStore } from "@/lib/mock/store";

function unitsInScope(store: MockStore, person: MockPerson): OrgRef[] {
  const scopes = grantsFor(store, person).flatMap(({ scopePath }) => scopePath ?? []);
  return store.orgNodes
    .filter((node) => node.kind === "unit" && scopes.some((scope) => isWithin(node.path, scope)))
    .map(({ id, name }) => ({ id, name }));
}

const toMe = (store: MockStore, person: MockPerson): Me => ({
  ...toSummary(store, person),
  email: person.email,
  grants: grantsFor(store, person),
  units: unitsInScope(store, person),
  privacyNoticeAccepted: store.privacyNotices.get(person.id) === todayInLagos(),
  idleSignOutMinutes: store.settings.system.idleSignOutMinutes.value,
});

const acceptPrivacyNotice = ({ store, session }: Context): Result => {
  store.privacyNotices.set(session.person.id, todayInLagos());
  return { status: 204 };
};

// ---- Session (demo only)

const listDemoPeople = ({ store, query }: PublicContext): Result => {
  const people = store.people.flatMap<DemoPerson>((person) =>
    person.demoRole
      ? [
          {
            id: person.id,
            name: person.name,
            demoRole: person.demoRole,
            place: findNode(store, person.org_node_id)?.name ?? "",
          },
        ]
      : [],
  );
  return { body: paginate(people, query) };
};

const sessionCookie = (value: string, maxAge: number) =>
  `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;

const startSession = ({ store, body }: PublicContext): Result => {
  const { personId } = parse(z.object({ personId: text("Choose a demo person.") }), body);
  const person = findPerson(store, personId);
  if (!person?.demoRole || person.status !== "active") {
    throw invalid({ personId: ["This demo person does not exist. Choose another one."] });
  }
  const account = store.accounts.get(person.id);
  if (account?.blocked) throw invalid({ personId: ["This account is blocked. Ask BIG ICT for help."] });
  if (account) Object.assign(account, { state: "active", lastSignInAt: new Date().toISOString() });
  return {
    body: { data: toMe(store, person) },
    actorId: person.id,
    audit: { module: "account", action: "Signed in", record: null, changes: [] },
    headers: { "Set-Cookie": sessionCookie(person.id, 8 * 60 * 60) },
  };
};

const endSession = (): Result => ({ status: 204, headers: { "Set-Cookie": sessionCookie("", 0) } });

// ---- Staff

const SORTS = {
  name: (a: PersonSummary, b: PersonSummary) => a.name.localeCompare(b.name),
  staffNo: (a: PersonSummary, b: PersonSummary) =>
    (a.staffNo ?? "").localeCompare(b.staffNo ?? ""),
};

const listStaff = ({ store, session, query }: Context): Result => {
  if (!session.can("staff.view")) throw forbidden();
  applyDueChanges(store);
  const search = query.get("search")?.trim().toLowerCase();
  const nodeId = query.get("orgNodeId");
  const nodePath = nodeId ? findNode(store, nodeId)?.path : undefined;
  if (nodeId && !nodePath) throw invalid({ orgNodeId: ["Choose a unit or department."] });
  const type = query.get("employmentType");
  const status = query.get("status");

  const sort = query.get("sort") ?? "name";
  const descending = sort.startsWith("-");
  const key = sort.replace(/^-/, "");
  if (key !== "name" && key !== "staffNo") throw invalid({ sort: ["Sort by name or staff number."] });

  const people = store.people
    .filter((person) => {
      const path = orgPath(store, person.org_node_id);
      return (
        person.staffNo !== null &&
        session.can("staff.view", { orgPath: path }) &&
        (!nodePath || isWithin(path, nodePath)) &&
        (!type || person.employmentType === type) &&
        (!status || person.status === status) &&
        (!search ||
          person.name.toLowerCase().includes(search) ||
          person.staffNo.toLowerCase().includes(search))
      );
    })
    .map((person) => toSummary(store, person))
    .sort((a, b) => SORTS[key](a, b) * (descending ? -1 : 1));
  return { body: paginate(people, query) };
};

// ---- Approval rules

const previewSchema = z.object({
  module: z.enum(["leave", "requisition", "voucher"], { error: "Choose a type of request." }),
  org_node_id: text("Choose a unit or department."),
  requestType: z.string().optional(),
  itemCategory: z.string().optional(),
  amount: z.int({ error: "Enter the amount in whole kobo." }).nonnegative("Enter an amount of zero or more.").optional(),
  days: z.number().nonnegative("Enter a number of days of zero or more.").optional(),
  requesterId: z.string().optional(),
});

const previewApproval = ({ store, session, body }: Context): Result => {
  const input = parse(previewSchema, body);
  const node = findNode(store, input.org_node_id);
  if (!node) throw invalid({ org_node_id: ["Choose a unit or department."] });
  const requesterId = input.requesterId ?? session.person.id;
  if (!findPerson(store, requesterId)) {
    throw invalid({ requesterId: ["Choose a person from the list."] });
  }
  if (!session.can("approval_rules.view")) {
    // Everyone may preview their own request, for the place they work in.
    const ownPath = orgPath(store, session.person.org_node_id);
    const isOwnPlace = isWithin(ownPath, node.path) || isWithin(node.path, ownPath);
    if (requesterId !== session.person.id || !isOwnPlace) throw forbidden();
  }
  const preview = previewRoute(store, {
    module: input.module,
    orgNodeId: node.id,
    requesterId,
    requestType: input.requestType,
    itemCategory: input.itemCategory,
    amount: input.amount,
    days: input.days,
  });
  if (!preview) {
    throw invalid({ form: ["No approval rule covers this request. Ask BIG ICT to add one."] });
  }
  return { body: { data: preview } };
};

// ---- Settings

const SETTINGS_ACCESS: Record<SettingsGroup, Permission | null> = {
  calendar: null,
  leave: "leave.settings.view",
  appraisal: "appraisal.settings.view",
  vouchers: "system.settings.view",
  system: "system.settings.view",
};

const getSettings = ({ store, session, params }: Context): Result => {
  if (!Object.hasOwn(SETTINGS_ACCESS, params.group)) throw notFound();
  const group = params.group as SettingsGroup;
  const needed = SETTINGS_ACCESS[group];
  if (needed && !session.can(needed)) throw forbidden();
  return { body: { data: store.settings[group] } };
};

export const routes: MockRoute[] = [
  { method: "GET", path: "/health", public: true, handle: () => ({ body: { data: { status: "ok" } } }) },
  {
    method: "POST",
    path: "/dev/reset",
    public: true,
    devOnly: true,
    handle: () => {
      resetStore();
      return { status: 204 };
    },
  },
  { method: "GET", path: "/session/people", public: true, handle: listDemoPeople },
  { method: "POST", path: "/session", public: true, handle: startSession },
  { method: "DELETE", path: "/session", public: true, handle: endSession },
  {
    method: "GET",
    path: "/me",
    handle: ({ store, session }) => ({ body: { data: toMe(store, session.person) } }),
  },
  { method: "POST", path: "/me/privacy-notice", handle: acceptPrivacyNotice },
  {
    method: "GET",
    path: "/org-nodes",
    handle: ({ store, query }) => ({ body: paginate(store.orgNodes.filter(({ id }) => !store.closedNodes.has(id)), query) }),
  },
  { method: "GET", path: "/staff", handle: listStaff },
  {
    method: "GET",
    path: "/approval-rules",
    handle: ({ store, session, query }) => {
      if (!session.can("approval_rules.view")) throw forbidden();
      return { body: paginate(store.approvalRules, query) };
    },
  },
  { method: "POST", path: "/approval-rules/preview", handle: previewApproval },
  { method: "GET", path: "/settings/:group", handle: getSettings },
  ...appraisalRoutes,
  ...staffRoutes,
  ...leaveRoutes,
  ...requisitionRoutes,
  ...voucherRoutes,
  ...fileRoutes,
  ...adminRoutes,
  ...inboxRoutes,
  ...personalRoutes,
];
