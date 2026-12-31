import type { NotificationEvent, NotificationSetting } from "@/lib/api/types";
import type { MockStore } from "@/lib/mock/store";

const EVENTS: NotificationEvent[] = ["approval_waiting", "request_decided", "delegation", "appraisal_due", "correction_requested", "leave_update", "requisition_update", "voucher_update", "file_shared", "access_change", "notice"];

export const notificationSettings = (store: MockStore): NotificationSetting[] =>
  EVENTS.map((event) => ({ event, enabled: !store.disabledEvents.has(event) }));

/**
 * Notifies a person, unless the Super Admin has turned the event off. The real API also sends an
 * email to everyone, and an SMS to those who asked for it. The mock sends neither.
 */
export function notify(store: MockStore, personId: string, event: NotificationEvent, title: string, href: string) {
  if (store.disabledEvents.has(event)) return;
  store.notifications.push({
    id: `N-${String(store.notifications.length + 1).padStart(4, "0")}`,
    personId, event, title, href, read: false, at: new Date().toISOString(),
  });
}
