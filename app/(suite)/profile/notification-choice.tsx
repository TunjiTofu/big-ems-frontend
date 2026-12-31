"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { QueryView } from "@/components/shared/query-view";
import { SectionCard } from "@/components/shared/section-card";
import { Skeleton } from "@/components/shared/states";
import { useSession } from "@/components/shell/session-context";
import { Checkbox } from "@/components/ui/checkbox";
import { ApiError } from "@/lib/api/client";
import { saveNotificationPreferences } from "@/lib/api/profile";
import { queries } from "@/lib/api/queries";

/** In-app and email are always on. SMS is the one choice. */
export function NotificationChoice() {
  const { me } = useSession();
  const preferences = useQuery(queries.notificationPreferences());
  const addedBy = me.staffNo ? "Group HR" : "BIG ICT";
  return (
    <SectionCard title="How you are notified">
      <div className="flex flex-col gap-4">
        <dl className="divide-y">
          <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-3 py-2 first:pt-0">
            <dt className="text-muted-foreground">In BIG-EMS</dt>
            <dd>Always on</dd>
          </div>
          <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-3 py-2">
            <dt className="text-muted-foreground">Email</dt>
            <dd className="break-words">{me.email ? `Always on, sent to ${me.email}` : `You have no email address in BIG-EMS. Ask ${addedBy} to add one.`}</dd>
          </div>
        </dl>
        <QueryView query={preferences} skeleton={<Skeleton className="h-11" />}>
          {({ data }) => <SmsChoice isOn={data.sms} />}
        </QueryView>
      </div>
    </SectionCard>
  );
}

function SmsChoice({ isOn }: { isOn: boolean }) {
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: (sms: boolean) => saveNotificationPreferences({ sms }),
    onSuccess: (response) => queryClient.setQueryData(queries.notificationPreferences().queryKey, response),
  });
  return (
    <div>
      {/* It saves at once. While saving it shows the new choice, and goes back if that fails. */}
      <Checkbox checked={save.isPending ? save.variables : isOn} onChange={(event) => !save.isPending && save.mutate(event.target.checked)}>
        Also send me text messages (SMS)
      </Checkbox>
      <p role="status">{save.isSuccess && (isOn ? "Saved. You will get text messages." : "Saved. You will not get text messages.")}</p>
      {save.isError && (
        <p role="alert" className="text-destructive">{save.error instanceof ApiError ? save.error.message : "That did not work. Try again in a moment."}</p>
      )}
    </div>
  );
}
