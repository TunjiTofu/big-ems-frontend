"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { RequestDetail } from "@/components/approvals/request-detail";
import { currentStepOf } from "@/components/approvals/request-text";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DetailsList } from "@/components/shared/details-list";
import { BoundDateField, FormDialog, LongTextField } from "@/components/shared/form-parts";
import { Notice } from "@/components/shared/notice";
import { SectionCard } from "@/components/shared/section-card";
import { useSession } from "@/components/shell/session-context";
import { Button, buttonVariants } from "@/components/ui/button";
import { useSubmit } from "@/hooks/use-submit";
import { cancelLeave, confirmReturn, recallFromLeave } from "@/lib/api/leave";
import { queries } from "@/lib/api/queries";
import type { ApprovalDetail, LeaveAction, LeaveDecisionInfo } from "@/lib/api/types";
import { type DateLimits, dateWithin } from "@/lib/date-limits";
import { addDays, todayInLagos } from "@/lib/dates";
import { formatDate, formatDateRange, formatDateTime } from "@/lib/format";
import { plural } from "@/modules/leave/request-rules";

type Leave = ApprovalDetail & { info: LeaveDecisionInfo };
const isLeave = (item: ApprovalDetail): item is Leave => item.info.kind === "leave";

export function LeaveDetail({ id }: { id: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { me, can } = useSession();
  const wasSent = useSearchParams().get("sent") !== null;
  const [open, setOpen] = useState<{ action: LeaveAction; item: Leave } | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const apply = async (item: ApprovalDetail, text: string) => {
    queryClient.setQueryData(queries.approval(id).queryKey, { data: item });
    setOpen(null);
    setMessage(text);
    await queryClient.invalidateQueries({ predicate: ({ queryKey }) => queryKey[0] !== "draft" && !(queryKey[1] === "one" && queryKey[2] === id) });
  };

  return (
    <>
      <RequestDetail
        id={id}
        variant="page"
        back={can("leave.create") ? { href: "/leave", label: "My leave" } : { href: "/leave/team", label: "Team leave" }}
        extras={(item) => {
          if (!isLeave(item)) return {};
          const { actions } = item.info;
          const isOwn = item.requester.id === me.id;
          const has = (action: LeaveAction) => actions.includes(action);
          const step = currentStepOf(item);
          return {
            notice: message ? (
              <Notice tone="success" takesFocus>{message}</Notice>
            ) : (
              wasSent && isOwn && step?.person && <Notice tone="success" takesFocus>{`Sent to ${step.person.name}, ${step.role}.`}</Notice>
            ),
            primaryAction: has("edit") ? (
              <Link href={`/leave/${item.id}/edit`} className={buttonVariants()}>Change and send again</Link>
            ) : has("resume") ? (
              <Button onClick={() => setOpen({ action: "resume", item })}>Confirm return</Button>
            ) : (
              has("recall") && <Button variant="outline" onClick={() => setOpen({ action: "recall", item })}>Recall from leave</Button>
            ),
            menu: [
              ...(has("letter") ? [{ label: "Print approval letter", onSelect: () => router.push(`/leave/${item.id}/letter`) }] : []),
              ...(has("cancel") ? [{ label: "Cancel request", destructive: true, onSelect: () => setOpen({ action: "cancel", item }) }] : []),
            ],
            details: <ReturnCard item={item} />,
          };
        }}
      />
      {open?.action === "resume" && <ReturnDialog item={open.item} onClose={() => setOpen(null)} onDone={apply} />}
      {open?.action === "recall" && <RecallDialog item={open.item} onClose={() => setOpen(null)} onDone={apply} />}
      <ConfirmDialog
        open={open?.action === "cancel"}
        onOpenChange={(isOpen) => !isOpen && setOpen(null)}
        title={`Cancel leave request ${id}?`}
        confirmLabel="Cancel request"
        cancelLabel="Keep request"
        onConfirm={async () => apply((await cancelLeave(id)).data, "The request is cancelled. The days are back in your balance.")}
      >
        {open && `This ends your request for ${datesOf(open.item)}${open.item.status === "approved" ? ", which is already approved. Your approvers and relief officer are told" : ""}. It cannot be undone.`}
      </ConfirmDialog>
    </>
  );
}

const datesOf = (item: Leave) => formatDateRange(item.dates!.start, item.dates!.end);

/** Shows once there is a return to talk about. */
function ReturnCard({ item }: { item: Leave }) {
  const { resumption, recall } = item.info;
  if (!resumption) return null;
  const { expectedOn, returnedOn, confirmedBy, lateDays } = resumption;
  return (
    <SectionCard title="Return to work">
      <div className="flex flex-col gap-3">
        {lateDays > 0 && <Notice tone="warning">{plural(lateDays, "working day")} late{returnedOn ? "." : " so far. Group HR can see this."}</Notice>}
        <DetailsList
          rows={[
            ["Expected back", formatDate(expectedOn)],
            ["Came back", returnedOn && formatDate(returnedOn)],
            ["Confirmed by", confirmedBy],
            ["Recalled by", recall && `${recall.by}, ${formatDateTime(recall.at)}`],
            ["Reason", recall?.reason],
            ["Days given back", recall && plural(recall.creditedDays, "working day")],
          ]}
        />
      </div>
    </SectionCard>
  );
}

type DialogProps = { item: Leave; onClose: () => void; onDone: (item: ApprovalDetail, message: string) => Promise<void> };

const returnSchema = (limits: DateLimits) => z.object({ returnedOn: dateWithin("Enter the first day back at work.", limits).nullable().refine(Boolean, "Enter the first day back at work.") });

function ReturnDialog({ item, onClose, onDone }: DialogProps) {
  const { me } = useSession();
  const isOwn = item.requester.id === me.id;
  const { expectedOn } = item.info.resumption!;
  const today = todayInLagos();
  const { end } = item.dates!;
  const recall = item.info.recall;
  const limits = { min: recall?.returnOn ?? addDays(end, 1), max: today };
  const form = useForm<{ returnedOn: string | null }>({
    resolver: zodResolver(returnSchema(limits)) as never, mode: "onTouched", shouldFocusError: false,
    defaultValues: { returnedOn: expectedOn <= today ? expectedOn : null },
  });
  const { submit, ...state } = useSubmit(form, async ({ returnedOn }) => {
    const { data } = await confirmReturn(item.id, returnedOn!);
    await onDone(data, `${isOwn ? "Your return" : `The return of ${item.requester.name}`} on ${formatDate(returnedOn!)} is confirmed.`);
  });
  return (
    <FormDialog open onOpenChange={(open) => !open && onClose()} title="Confirm return to work" description={`${isOwn ? "You were" : `${item.requester.name} was`} expected back on ${formatDate(expectedOn)}. A later date is passed on to Group HR.`} submitLabel="Confirm return" busyLabel="Confirming…" onSubmit={submit} {...state}>
      <BoundDateField form={form} name="returnedOn" label="First day back at work" {...limits} />
    </FormDialog>
  );
}

const recallSchema = (limits: DateLimits) => z.object({
  returnOn: dateWithin("Enter the day they return to work.", limits).nullable().refine(Boolean, "Enter the day they return to work."),
  reason: z.string().trim().min(1, "Write why they are needed back.").max(500, "Shorten the reason to 500 characters or fewer."),
});

function RecallDialog({ item, onClose, onDone }: DialogProps) {
  const limits = { min: addDays(todayInLagos(), 1), max: item.dates!.end };
  const form = useForm<{ returnOn: string | null; reason: string }>({
    resolver: zodResolver(recallSchema(limits)) as never, mode: "onTouched", shouldFocusError: false, defaultValues: { returnOn: null, reason: "" },
  });
  const { submit, ...state } = useSubmit(form, async ({ returnOn, reason }) => {
    const { data } = await recallFromLeave(item.id, { returnOn: returnOn!, reason });
    const credited = data.info.kind === "leave" ? (data.info.recall?.creditedDays ?? 0) : 0;
    await onDone(data, `${item.requester.name} is asked back on ${formatDate(returnOn!)}. ${plural(credited, "working day")} went back to their balance.`);
  });
  return (
    <FormDialog open onOpenChange={(open) => !open && onClose()} title={`Recall ${item.requester.name} from leave?`} description={`Their leave runs until ${formatDate(item.dates!.end)}. The unused days go back to their balance, and they are told at once.`} submitLabel="Recall from leave" busyLabel="Recalling…" onSubmit={submit} {...state}>
      <BoundDateField form={form} name="returnOn" label="Day they return to work" {...limits} hint={`From ${formatDate(limits.min)} to ${formatDate(limits.max)}`} />
      <LongTextField form={form} name="reason" label="Reason" hint="They can read this." />
    </FormDialog>
  );
}
