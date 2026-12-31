"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { QueryView } from "@/components/shared/query-view";
import { Skeleton } from "@/components/shared/states";
import { useSession } from "@/components/shell/session-context";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ApiError } from "@/lib/api/client";
import { saveNotificationSettings } from "@/lib/api/notifications";
import { queries } from "@/lib/api/queries";
import type { NotificationEvent, NotificationSetting } from "@/lib/api/types";

const EVENTS: Record<NotificationEvent, { label: string; receiver: string }> = {
  approval_waiting: { label: "A request needs approval", receiver: "The approver, or their deputy" },
  request_decided: { label: "A request is approved, returned or declined", receiver: "The person who sent it" },
  delegation: { label: "A deputy is assigned or ended", receiver: "The approver and the deputy" },
  appraisal_due: { label: "An appraisal task is due", receiver: "The person who has to act" },
  correction_requested: { label: "Someone asks for a correction to their record", receiver: "Group HR, or BIG ICT for university people" },
  leave_update: { label: "Leave is planned, covered, cancelled, cut short or late to end", receiver: "The person on leave, whoever covers for them, their approvers or Group HR" },
  requisition_update: { label: "Items are supplied, or a cash advance is released, due or checked", receiver: "The person who asked, or Group Finance" },
  voucher_update: { label: "A guest voucher is issued, topped up, billed or settled", receiver: "The person who asked, the guest house or Group Finance" },
  file_shared: { label: "A file is shared, commented on or passed on", receiver: "The people it is shared with, or its owner" },
  access_change: { label: "Sensitive access needs approval, or is decided", receiver: "Every Super Admin, and the person whose roles change" },
  notice: { label: "A notice is published", receiver: "Everyone the notice is for" },
};

export function EventsForm() {
  const settings = useQuery(queries.notificationSettings());
  return (
    <QueryView query={settings} skeleton={<Skeleton className="h-96" />}>
      {({ data }) => <Loaded saved={data} />}
    </QueryView>
  );
}

function Loaded({ saved }: { saved: NotificationSetting[] }) {
  const { can } = useSession();
  const canEdit = can("system.settings.edit");
  const queryClient = useQueryClient();
  const [changed, setChanged] = useState<NotificationSetting[] | null>(null);
  const shown = changed ?? saved;
  const isChanged = shown.some((item, index) => item.enabled !== saved[index].enabled);
  const save = useMutation({
    mutationFn: () => saveNotificationSettings(shown),
    onSuccess: (response) => {
      queryClient.setQueryData(queries.notificationSettings().queryKey, response);
      setChanged(null);
    },
  });
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate();
      }}
    >
      {!canEdit && <p>You can view these settings. Only the Super Admin can change them.</p>}
      <fieldset className="rounded-lg border bg-card">
        <legend className="sr-only">Events that notify people</legend>
        <ul className="divide-y">
          {shown.map(({ event, enabled }) => (
            <li key={event} className="px-4 py-2 sm:px-5">
              <Checkbox
                className="w-full"
                checked={enabled}
                disabled={!canEdit || save.isPending}
                onChange={({ target }) => {
                  save.reset();
                  setChanged(shown.map((item) => (item.event === event ? { event, enabled: target.checked } : item)));
                }}
              >
                <span className="min-w-0">
                  <span className="block">{EVENTS[event].label}</span>
                  <span className="type-small block text-muted-foreground">Goes to: {EVENTS[event].receiver}</span>
                </span>
              </Checkbox>
            </li>
          ))}
        </ul>
      </fieldset>
      <p className="text-muted-foreground">Turning an event off stops its notifications for everyone. Requests still wait in the approvals inbox.</p>
      {save.isError && (
        <p role="alert" className="text-destructive">{save.error instanceof ApiError ? save.error.message : "That did not work. Try again in a moment."}</p>
      )}
      {canEdit && (
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={!isChanged || save.isPending}>{save.isPending ? "Saving…" : "Save events"}</Button>
          <p role="status">{save.isSuccess && "The events are saved."}</p>
        </div>
      )}
    </form>
  );
}
