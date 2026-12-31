"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { BoundDateField, FormProblems, LongTextField } from "@/components/shared/form-parts";
import { Notice } from "@/components/shared/notice";
import { PageHeader } from "@/components/shared/page-header";
import { QueryView } from "@/components/shared/query-view";
import { FormSkeleton } from "@/components/shared/states";
import { useSession } from "@/components/shell/session-context";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useSubmit } from "@/hooks/use-submit";
import { queries } from "@/lib/api/queries";
import { endEmployment } from "@/lib/api/staff";
import type { ExitInfo, StaffDetail } from "@/lib/api/types";
import { dateWithin } from "@/lib/date-limits";
import { todayInLagos } from "@/lib/dates";
import { formatDate } from "@/lib/format";
import { plural } from "@/modules/leave/request-rules";

const schemaFor = (startDate: string | null) => z.object({
  lastDay: dateWithin("Enter the last working day.", { min: startDate }).nullable().refine(Boolean, "Enter the last working day."),
  reason: z.string().trim().min(1, "Write a reason."),
  done: z.array(z.string()),
});
type Values = z.infer<ReturnType<typeof schemaFor>>;

export function ExitForm({ id }: { id: string }) {
  const person = useQuery(queries.staffMember(id));
  const info = useQuery(queries.exitInfo(id));
  return (
    <QueryView query={person} skeleton={<FormSkeleton />}>
      {({ data }) => <QueryView query={info} skeleton={<FormSkeleton />}>{(exit) => <Form person={data} info={exit.data} />}</QueryView>}
    </QueryView>
  );
}

function Form({ person, info }: { person: StaffDetail; info: ExitInfo }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { me } = useSession();
  const [checked, setChecked] = useState<Values | null>(null);
  const form = useForm<Values>({ resolver: zodResolver(schemaFor(person.startDate)) as never, mode: "onTouched", shouldFocusError: false, defaultValues: { lastDay: null, reason: "", done: [] } });
  const back = `/staff/${person.id}`;

  const send = useSubmit(form, async ({ lastDay, reason, done }) => {
    const response = await endEmployment(person.id, { lastDay: lastDay!, reason, done });
    queryClient.setQueryData(queries.staffMember(person.id).queryKey, response);
    void queryClient.invalidateQueries({ queryKey: ["staff", "list"] });
    router.push(`${back}?saved=1`);
  });
  const review = useSubmit(form, async (values) => setChecked({ ...values }));
  const closesNow = checked?.lastDay ? checked.lastDay < todayInLagos() : false;
  const blocked = person.id === me.id ? "You cannot end your own employment. Ask another person in Group HR." : person.exit ? "The end of this employment is already recorded." : null;

  return (
    <div className="flex max-w-[720px] flex-col gap-4 sm:gap-6">
      <PageHeader title="End employment" back={{ href: back, label: person.name }} description={`${person.name}, ${person.staffNo}`} />
      {blocked ? (
        <Notice tone="info">{blocked}</Notice>
      ) : (
        <form noValidate onSubmit={review.submit} aria-label="End employment" className="flex flex-col gap-4 rounded-lg border bg-card p-4 sm:p-5">
          <FormProblems problems={send.problems.length > 0 ? send.problems : review.problems} failure={send.failure} />
          <Notice tone="warning">
            After the last day, their BIG-EMS account closes for every module: leave, appraisals, requisitions, vouchers and files. Their record and history stay.
          </Notice>
          {info.approvalsWaiting > 0 && (
            <Notice tone="warning">{plural(info.approvalsWaiting, "request waits", "requests wait")} for them to decide. Assign a deputy in Profile first.</Notice>
          )}
          {info.leaveDaysLeft > 0 && <p>They have {plural(info.leaveDaysLeft, "day")} of annual leave left.</p>}
          <BoundDateField form={form} name="lastDay" label="Last working day" min={person.startDate} />
          <LongTextField form={form} name="reason" label="Reason" />
          <Controller
            control={form.control}
            name="done"
            render={({ field }) => (
              <fieldset className="flex flex-col">
                <legend className="font-medium">Exit checklist</legend>
                <p className="type-small text-muted-foreground">Tick what is already done. You can finish the rest on their record.</p>
                {info.tasks.map((task) => (
                  <Checkbox key={task.id} checked={field.value.includes(task.id)} onChange={(event) => field.onChange(event.target.checked ? [...field.value, task.id] : field.value.filter((id) => id !== task.id))}>{task.label}</Checkbox>
                ))}
              </fieldset>
            )}
          />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="destructive" disabled={send.isBusy}>{send.isBusy ? "Ending…" : "End employment"}</Button>
            <Button variant="outline" disabled={send.isBusy} onClick={() => router.push(back)}>Go back</Button>
          </div>
        </form>
      )}
      <ConfirmDialog
        open={checked !== null}
        onOpenChange={(open) => !open && setChecked(null)}
        title={`End the employment of ${person.name}?`}
        confirmLabel="End employment"
        cancelLabel="Go back"
        onConfirm={async () => {
          await send.submit();
        }}
      >
        {closesNow ? "Their account closes for every module now." : `Their last day is ${checked?.lastDay ? formatDate(checked.lastDay) : "set"}. Their account closes for every module after that day.`} This cannot be undone.
      </ConfirmDialog>
    </div>
  );
}
