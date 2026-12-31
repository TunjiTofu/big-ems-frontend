import type { Contact, ExitTask, PayDetails, StaffDocument, StaffDocumentType, StaffHistoryEntry } from "@/lib/api/types";
import { type CalendarDate, addDays, todayInLagos } from "@/lib/dates";
import { type MockStore, findNode } from "@/lib/mock/store";

export type StaffChange = { org_node_id?: string; jobTitle?: string; grade?: string };
/** `change` is set while the effective date is still to come. */
export type MockHistoryEntry = Omit<StaffHistoryEntry, "isPlanned"> & { change: StaffChange | null };
export type StaffRecord = {
  phone: string | null;
  emergencyContact: Contact | null;
  dateOfBirth: CalendarDate | null;
  address: string;
  nextOfKin: Contact | null;
  startDate: CalendarDate;
  contractEnd: CalendarDate | null;
  hasAccount: boolean;
  pay: PayDetails;
  documents: StaffDocument[];
  history: MockHistoryEntry[];
  exit: { lastDay: CalendarDate; reason: string; tasks: ExitTask[] } | null;
};

/** From the blueprint's exit checklist. */
export const EXIT_TASKS: Omit<ExitTask, "done">[] = [
  { id: "items", label: "Uniform, ID card and store items are returned" },
  { id: "store", label: "The store has cleared them" },
  { id: "finance", label: "Finance has cleared them, including loans and advances" },
  { id: "attendance", label: "Final attendance is recorded" },
  { id: "handover", label: "Their work is handed over" },
];

const HOUR = 3_600_000;
const digits = (seed: number, length: number) => String((seed * 7_919 + 1_234_567) % 10 ** Math.min(length, 9)).padStart(length, "0");

/** Invented details. Phone numbers start 0800 000, which no one has. */
export function seedStaffRecords(store: MockStore, now: Date): Map<string, StaffRecord> {
  const today = todayInLagos(now);
  const records = new Map<string, StaffRecord>();
  const phone = (number: number) => `0800 000 ${String(number).padStart(4, "0")}`;
  for (const [index, person] of store.people.filter((item) => item.staffNo !== null).entries()) {
    const startDate = addDays(today, -400 - index * 37);
    const isTemporary = person.employmentType === "contract" || person.employmentType === "intern";
    const document = (type: StaffDocumentType, name: string, expiresOn: CalendarDate | null = null): StaffDocument => ({
      id: `${person.id}-${type}`, type, name, fileName: `sample-${type.replace("_", "-")}.pdf`, expiresOn,
      addedAt: `${startDate}T09:00:00Z`, addedBy: "Group HR",
    });
    const place = findNode(store, person.org_node_id)!;
    const history: MockHistoryEntry[] = [
      { id: `${person.id}-joined`, type: "joined", title: `Joined ${place.name} as ${person.jobTitle}`, reason: null, effectiveDate: startDate, recordedBy: "Group HR", recordedAt: `${startDate}T09:00:00Z`, change: null },
    ];
    if (person.id === "demo-supervisor" || person.id === "demo-staff") {
      const effectiveDate = addDays(today, -210);
      history.push({
        id: `${person.id}-grade`, type: "grade_change", title: `Grade changed to ${person.grade}`, reason: "Yearly review.",
        effectiveDate, recordedBy: "Group HR", recordedAt: `${effectiveDate}T10:30:00Z`, change: null,
      });
    }
    const hasEnded = person.status === "ended";
    if (hasEnded) {
      const lastDay = addDays(today, -30);
      history.push({ id: `${person.id}-ended`, type: "ended", title: "Employment ended", reason: "Resigned.", effectiveDate: lastDay, recordedBy: "Group HR", recordedAt: new Date(now.getTime() - 800 * HOUR).toISOString(), change: null });
    }
    records.set(person.id, {
      phone: index % 9 === 5 ? null : phone(index + 1),
      emergencyContact: { name: `Sample Contact ${index + 1}`, relationship: "Sister", phone: phone(1000 + index) },
      dateOfBirth: `${1970 + (index % 32)}-${String((index % 12) + 1).padStart(2, "0")}-15`,
      address: `${index + 1} Sample Street, Ilishan-Remo`,
      nextOfKin: { name: `Sample Relative ${index + 1}`, relationship: "Parent", phone: phone(2000 + index) },
      startDate,
      contractEnd: isTemporary ? addDays(today, index % 3 === 0 ? 24 : 200) : null,
      hasAccount: !hasEnded,
      pay: { bankName: "Sample Bank", accountName: person.name, accountNumber: digits(index + 1, 10), taxId: digits(index + 90, 12), pensionProvider: "Sample Pension", pensionPin: `PEN${digits(index + 40, 12)}` },
      documents: [
        document("appointment_letter", "Appointment letter"),
        ...(index % 4 !== 3 ? [document("identity", "National ID card", addDays(today, index % 5 === 3 ? 18 : 900))] : []),
        // Food handlers need a current one.
        ...(place.path.includes("restaurants") || place.path.includes("kitchen") || person.id === "demo-staff"
          ? [document("medical_certificate", "Medical certificate", addDays(today, index % 2 === 0 ? -12 : 21))]
          : []),
      ],
      history,
      exit: hasEnded ? { lastDay: addDays(today, -30), reason: "Resigned.", tasks: EXIT_TASKS.map((task, position) => ({ ...task, done: position < 3 })) } : null,
    });
  }
  return records;
}
