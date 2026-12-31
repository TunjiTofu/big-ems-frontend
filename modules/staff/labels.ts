import type { EmploymentType, PersonStatus, StaffDocumentType } from "@/lib/api/types";
import { type CalendarDate, daysBetween } from "@/lib/dates";
import { formatDate } from "@/lib/format";

export const EMPLOYMENT_TYPES: Record<EmploymentType, string> = {
  permanent: "Permanent", contract: "Contract", casual: "Casual", student_worker: "Student worker", intern: "Intern",
};
export const PERSON_STATUSES: Record<PersonStatus, string> = { active: "Active", ended: "Employment ended" };
export const DOCUMENT_TYPES: Record<StaffDocumentType, string> = {
  appointment_letter: "Appointment letter", identity: "Identity document", certificate: "Certificate", guarantor_form: "Guarantor form",
  contract: "Contract", medical_certificate: "Medical certificate", other: "Other document",
};
export const toOptions = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ value, label }));

const SOON = 30;
/** "Expired 12 Jan 2027", "Expires in 18 days", or the date when it is further off. */
export function expiryOf(date: CalendarDate, today: CalendarDate, words = { past: "Expired", future: "Expires" }): { text: string; tone: "danger" | "warning" | null } {
  const days = daysBetween(today, date);
  if (days < 0) return { text: `${words.past} ${formatDate(date)}`, tone: "danger" };
  if (days === 0) return { text: `${words.future} today`, tone: "warning" };
  if (days <= SOON) return { text: `${words.future} in ${days} ${days === 1 ? "day" : "days"}`, tone: "warning" };
  return { text: `${words.future} ${formatDate(date)}`, tone: null };
}
