import type { EmploymentType, OrgNode, PersonStatus } from "@/lib/api/types";
import type { CalendarDate } from "@/lib/dates";

export type RoleAssignment = {
  id: string;
  roleId: string;
  /** The node the role applies to. Null means the person's own records only. */
  orgNodeId: string | null;
  from: CalendarDate | null;
  until: CalendarDate | null;
  /** Null for roles from before BIG-EMS. */
  givenById: string | null;
  givenAt: string | null;
  /** Why it was given in spite of a conflict. */
  reason: string | null;
  ended: { byId: string; at: string } | null;
};
type SeedRole = { roleId: string; orgNodeId: string | null; reason?: string };
export const newAssignment = (role: SeedRole & Partial<RoleAssignment>): RoleAssignment => ({
  id: crypto.randomUUID(), from: null, until: null, givenById: null, givenAt: null, reason: null, ended: null, ...role,
});

export type MockPerson = {
  id: string;
  staffNo: string | null;
  name: string;
  email: string | null;
  jobTitle: string;
  org_node_id: string;
  employmentType: EmploymentType | null;
  status: PersonStatus;
  /** Decides annual leave. */
  grade: string | null;
  roles: RoleAssignment[];
  /** Set only for people listed on the demo sign-in page. */
  demoRole?: string;
};

// Invented names. Surnames are made up so that nobody is matched by accident.
const FIRST_NAMES = [
  "Adaora", "Babajide", "Chiamaka", "Damilola", "Ebuka", "Folasade", "Gbenga", "Halima",
  "Ifeoma", "Jibril", "Kelechi", "Lola", "Musa", "Ngozi", "Obinna", "Patience", "Rotimi",
  "Simisola", "Tamuno", "Uche", "Victoria", "Wale", "Yetunde", "Zainab", "Bukola", "Chidi",
  "Ekaette", "Femi", "Hauwa", "Ikenna",
];
const SURNAMES = [
  "Adekorinwa", "Bamidorofe", "Chukwuvale", "Danjumiya", "Ezenwakiri", "Fagbemola-Ire",
  "Garbaniyo", "Ibekwusi", "Jolaoluwemi", "Kalunwere", "Lawanbeki", "Madukorie",
  "Nwachikelu", "Ogundarisi", "Peterukwu", "Salakiyemi", "Tijjanimo",
];
const LONG_NAME = "Oluwadarasimi-Ebunoluwakitan Chukwuemekalisia Adekorinwa-Nwachikelu";

const SAMPLE_GRADES = ["Sample grade A", "Sample grade B", "Sample grade C"];

const EMPLOYMENT_TYPES: EmploymentType[] = [
  "permanent", "contract", "casual", "student_worker", "intern",
];

function createNamer() {
  let index = 0;
  return () => {
    const name = `${FIRST_NAMES[index % FIRST_NAMES.length]} ${SURNAMES[index % SURNAMES.length]}`;
    index += 1;
    return name;
  };
}

const emailFor = (name: string) =>
  `${name.toLowerCase().replace(/[^a-z ]/g, "").replace(/ +/g, ".")}@example.com`;

const own = (roleId: string): SeedRole => ({ roleId, orgNodeId: null });
const at = (roleId: string, orgNodeId: string, reason?: string): SeedRole => ({ roleId, orgNodeId, reason });

export function seedPeople(nodes: OrgNode[]): MockPerson[] {
  const nextName = createNamer();
  const people: MockPerson[] = [];

  const add = (person: {
    id: string;
    jobTitle: string;
    orgNodeId: string;
    roles: SeedRole[];
    demoRole?: string;
    name?: string;
    employmentType?: EmploymentType;
    status?: PersonStatus;
    hasEmail?: boolean;
    isBigStaff?: boolean;
    /** False for an account that holds only the roles listed. */
    hasStaffRole?: boolean;
  }) => {
    const name = person.name ?? nextName();
    const isBigStaff = person.isBigStaff ?? true;
    const count = people.filter((existing) => existing.staffNo !== null).length;
    people.push({
      id: person.id,
      staffNo: isBigStaff ? `BIG-${String(count + 1).padStart(4, "0")}` : null,
      name,
      email: person.hasEmail === false ? null : emailFor(name),
      jobTitle: person.jobTitle,
      org_node_id: person.orgNodeId,
      employmentType: isBigStaff ? (person.employmentType ?? "permanent") : null,
      status: person.status ?? "active",
      grade: isBigStaff ? SAMPLE_GRADES[(count + 1) % SAMPLE_GRADES.length] : null,
      roles: isBigStaff && person.hasStaffRole !== false ? [own("staff"), ...person.roles].map(newAssignment) : person.roles.map(newAssignment),
      demoRole: person.demoRole,
    });
  };

  // Group office and central store: 6 people.
  add({ id: "demo-md", jobTitle: "Group Managing Director", orgNodeId: "group-office", roles: [at("group_md", "big")], demoRole: "Group MD" });
  add({ id: "demo-hr", jobTitle: "Group HR Manager", orgNodeId: "group-office", roles: [at("group_hr", "big")], demoRole: "Group HR" });
  add({ id: "demo-finance", jobTitle: "Group Finance Manager", orgNodeId: "group-office", roles: [at("group_finance", "big", "Everybody can raise their own requisitions. BIG-EMS stops people from paying their own.")], demoRole: "Group Finance" });
  add({ id: "demo-auditor", jobTitle: "Internal Auditor", orgNodeId: "group-office", roles: [at("internal_auditor", "big")], demoRole: "Internal Auditor" });
  add({ id: "demo-admin", jobTitle: "ICT Administrator", orgNodeId: "group-office", roles: [at("super_admin", "big")], demoRole: "Super Admin (BIG ICT)", hasStaffRole: false });
  add({ id: "demo-store", jobTitle: "Central Store Officer", orgNodeId: "central-store", roles: [at("central_store_officer", "big")], demoRole: "Central Store Officer" });

  // Units: a manager each, a supervisor per department, then staff. The sample unit stays empty.
  let staffIndex = 0;
  for (const unit of nodes.filter((node) => node.kind === "unit" && node.id !== "sample-unit")) {
    const isGuestHouse = unit.id === "guest-house";
    const isSupermarket = unit.id === "supermarket";
    add({
      id: isGuestHouse ? "demo-guest-house-manager" : isSupermarket ? "demo-unit-manager" : `manager-${unit.id}`,
      jobTitle: isGuestHouse ? "Guest House Manager" : "Unit Manager",
      orgNodeId: unit.id,
      roles: [
        at("unit_manager", unit.id),
        ...(isGuestHouse ? [at("guest_house_manager", unit.id)] : []),
      ],
      demoRole: isGuestHouse ? "Guest House Manager" : isSupermarket ? "Unit Manager" : undefined,
    });
    for (const [index, dept] of nodes.filter((node) => node.parentId === unit.id).entries()) {
      const isDemoDept = isSupermarket && index === 0;
      add({
        id: isDemoDept ? "demo-supervisor" : `supervisor-${dept.id}`,
        jobTitle: "Supervisor",
        orgNodeId: dept.id,
        roles: [at("supervisor", dept.id)],
        demoRole: isDemoDept ? "Supervisor" : undefined,
      });
      for (let member = 1; member <= 2; member += 1) {
        const isDemoStaff = isDemoDept && member === 1;
        staffIndex += 1;
        add({
          id: isDemoStaff ? "demo-staff" : `staff-${dept.id}-${member}`,
          name: dept.id === "sm-checkout" && member === 1 ? LONG_NAME : undefined,
          jobTitle: "Attendant",
          orgNodeId: dept.id,
          roles: [],
          employmentType: isDemoStaff ? "permanent" : EMPLOYMENT_TYPES[staffIndex % EMPLOYMENT_TYPES.length],
          status: !isDemoStaff && staffIndex % 15 === 0 ? "ended" : "active",
          hasEmail: isDemoStaff || staffIndex % 4 !== 0,
          demoRole: isDemoStaff ? "Staff" : undefined,
        });
      }
    }
  }

  // University people use BIG-EMS for guest vouchers only and have no staff record.
  add({ id: "demo-requester", jobTitle: "Department Secretary", orgNodeId: "sample-dept-a", roles: [at("voucher_requester", "sample-dept-a")], demoRole: "Voucher requester", isBigStaff: false });
  add({ id: "demo-hod", jobTitle: "Head of Department", orgNodeId: "sample-dept-a", roles: [at("head_of_department", "sample-dept-a")], demoRole: "Head of Department", isBigStaff: false });
  add({ id: "hod-dept-b", jobTitle: "Head of Department", orgNodeId: "sample-dept-b", roles: [at("head_of_department", "sample-dept-b")], isBigStaff: false });
  add({ id: "head-admin-office", jobTitle: "Head of Office", orgNodeId: "sample-admin-office", roles: [at("head_of_department", "sample-admin-office")], isBigStaff: false });
  add({ id: "demo-dean", jobTitle: "Dean", orgNodeId: "sample-school", roles: [at("dean", "sample-school")], demoRole: "Dean", isBigStaff: false });
  add({ id: "demo-director", jobTitle: "Director External Affairs, Logistics & Protocol", orgNodeId: "university", roles: [at("director_external_affairs", "university")], demoRole: "Director", isBigStaff: false });
  add({ id: "demo-president", jobTitle: "President/Vice-Chancellor", orgNodeId: "university", roles: [at("president_vice_chancellor", "university")], demoRole: "President/Vice-Chancellor", isBigStaff: false });

  // Last, so that nobody else's name or number changes. Sensitive access needs two Super Admins.
  add({ id: "demo-admin-2", jobTitle: "ICT Systems Officer", orgNodeId: "group-office", roles: [at("super_admin", "big")], demoRole: "Second Super Admin", hasStaffRole: false });

  return people;
}
