"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { Controller, useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { DetailsList } from "@/components/shared/details-list";
import { Field } from "@/components/shared/field";
import { BoundDateField, FormProblems, LongTextField, SelectField, TextField } from "@/components/shared/form-parts";
import { Notice } from "@/components/shared/notice";
import { OrgPicker } from "@/components/shared/org-picker";
import { PageHeader } from "@/components/shared/page-header";
import { QueryView } from "@/components/shared/query-view";
import { SectionCard } from "@/components/shared/section-card";
import { FormSkeleton } from "@/components/shared/states";
import { useSession } from "@/components/shell/session-context";
import { Button } from "@/components/ui/button";
import { fieldId, useSubmit } from "@/hooks/use-submit";
import { queries } from "@/lib/api/queries";
import { changeEmployment } from "@/lib/api/staff";
import type { StaffChangeInput, StaffChangeType, StaffDetail } from "@/lib/api/types";
import { dateProblem } from "@/lib/date-limits";
import { todayInLagos } from "@/lib/dates";
import { formatDate } from "@/lib/format";

const KINDS: Record<StaffChangeType, string> = { transfer: "Transfer to another unit or department", promotion: "Promotion", grade_change: "Grade change" };

const schemaFor = (startDate: string | null) => z
  .object({ type: z.string().min(1, "Choose what changes."), org_node_id: z.string().nullable(), jobTitle: z.string().trim(), grade: z.string(), effectiveDate: z.string().nullable(), reason: z.string().trim().min(1, "Write a reason.").max(500, "Shorten the reason to 500 characters or fewer.") })
  .superRefine((values, context) => {
    const missing = (path: string, message: string) => context.addIssue({ code: "custom", path: [path], message });
    if (values.type === "transfer" && !values.org_node_id) missing("org_node_id", "Choose a unit or department.");
    if (values.type === "promotion" && !values.jobTitle) missing("jobTitle", "Enter the new job title.");
    if (values.type === "grade_change" && !values.grade) missing("grade", "Choose the new grade.");
    const problem = values.effectiveDate ? dateProblem(values.effectiveDate, { min: startDate }) : "Enter the date the change takes effect.";
    if (problem) missing("effectiveDate", problem);
  });
type Values = z.infer<ReturnType<typeof schemaFor>>;

export function ChangeForm({ id }: { id: string }) {
  const person = useQuery(queries.staffMember(id));
  return <QueryView query={person} skeleton={<FormSkeleton />}>{({ data }) => <Form person={data} />}</QueryView>;
}

function Form({ person }: { person: StaffDetail }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { can } = useSession();
  const nodes = useQuery(queries.orgNodes()).data?.data ?? [];
  const info = useQuery(queries.staffForm()).data?.data;
  const form = useForm<Values>({
    resolver: zodResolver(schemaFor(person.startDate)) as never, mode: "onTouched", shouldFocusError: false,
    defaultValues: { type: "", org_node_id: null, jobTitle: "", grade: "", effectiveDate: null, reason: "" },
  });
  const [type, effectiveDate] = useWatch({ control: form.control, name: ["type", "effectiveDate"] });
  const back = `/staff/${person.id}`;
  const { submit, problems, failure, isBusy } = useSubmit(form, async (values) => {
    // Only what belongs to this kind of change is sent.
    const input: StaffChangeInput = {
      type: values.type as StaffChangeType, effectiveDate: values.effectiveDate!, reason: values.reason,
      ...(type === "transfer" ? { org_node_id: values.org_node_id! } : {}),
      ...(type === "promotion" ? { jobTitle: values.jobTitle, grade: values.grade || undefined } : {}),
      ...(type === "grade_change" ? { grade: values.grade } : {}),
    };
    const response = await changeEmployment(person.id, input);
    queryClient.setQueryData(queries.staffMember(person.id).queryKey, response);
    void queryClient.invalidateQueries({ queryKey: ["staff", "list"] });
    router.push(`${back}?tab=history&saved=1`);
  });
  const grades = (info?.grades ?? []).map((grade) => ({ value: grade, label: grade }));

  return (
    <div className="flex max-w-[720px] flex-col gap-4 sm:gap-6">
      <PageHeader title="Change employment" back={{ href: back, label: person.name }} description="The change is added to the history. What was true before stays there." />
      <SectionCard title="Now">
        <DetailsList rows={[["Name", person.name], ["Job title", person.jobTitle], ["Unit", person.unit?.name], ["Department", person.department?.name], ["Grade", person.grade]]} />
      </SectionCard>
      {person.status === "ended" ? (
        <Notice tone="info">This person&apos;s employment has ended, so it cannot be changed.</Notice>
      ) : (
        <form noValidate onSubmit={submit} aria-label="Change employment" className="flex flex-col gap-4 rounded-lg border bg-card p-4 sm:p-5">
          <FormProblems problems={problems} failure={failure} />
          <SelectField form={form} name="type" label="What changes?" options={Object.entries(KINDS).map(([value, label]) => ({ value, label }))} />
          {type === "transfer" && (
            <Controller
              control={form.control}
              name="org_node_id"
              render={({ field, fieldState }) => (
                <Field id={fieldId("org_node_id")} label="New unit or department" error={fieldState.error?.message}>
                  {(control) => <OrgPicker control={control} nodes={nodes} isInScope={(node) => node.kind !== "division" && can("staff.edit", { orgPath: node.path })} value={field.value} onChange={field.onChange} />}
                </Field>
              )}
            />
          )}
          {type === "promotion" && <TextField form={form} name="jobTitle" label="New job title" />}
          {(type === "promotion" || type === "grade_change") && <SelectField form={form} name="grade" label="New grade" optional={type === "promotion"} placeholder={type === "promotion" ? "Same grade" : "Choose one"} options={grades} />}
          <BoundDateField form={form} name="effectiveDate" label="Takes effect on" min={person.startDate} hint="This can be in the past or the future." />
          {effectiveDate && effectiveDate > todayInLagos() && <p>Nothing changes until {formatDate(effectiveDate)}. BIG-EMS then makes the change by itself.</p>}
          <LongTextField form={form} name="reason" label="Reason" />
          {(type === "transfer" || type === "promotion") && <p className="type-small text-muted-foreground">This does not change what they can approve. Ask BIG ICT to change their role if it should.</p>}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={isBusy}>{isBusy ? "Saving…" : "Save change"}</Button>
            <Button variant="outline" disabled={isBusy} onClick={() => router.push(back)}>Go back</Button>
          </div>
        </form>
      )}
    </div>
  );
}
