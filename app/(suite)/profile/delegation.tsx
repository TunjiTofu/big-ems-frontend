"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { DateRangePicker } from "@/components/shared/date-range-picker";
import { Field, FormErrorSummary, focusFirstProblem } from "@/components/shared/field";
import { type PersonOption, PersonPicker } from "@/components/shared/person-picker";
import { QueryView } from "@/components/shared/query-view";
import { SectionCard } from "@/components/shared/section-card";
import { Skeleton } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ApiError } from "@/lib/api/client";
import { addDelegation, endDelegation, findApprovers, findDeputies } from "@/lib/api/profile";
import { queries } from "@/lib/api/queries";
import type { ApprovalModule, ApproverChoice, Delegation as DelegationRecord } from "@/lib/api/types";
import { todayInLagos } from "@/lib/dates";
import { formatDate, formatDateRange } from "@/lib/format";
import { requestName } from "@/modules/registry";

const refreshed = [["delegations"], ["approvals"], ["shell-summary"], ["notifications"]];

/** An approver sees who stands in for them. Only Group HR and the Group MD can change it. */
export function MyDeputy() {
  const delegations = useQuery(queries.myDelegations());
  return (
    <SectionCard title="Deputy for approvals" id="deputy">
      <div className="flex flex-col gap-4">
        <p>When you are away, a deputy can approve for you. Ask Group HR or the Group MD to assign, change or end one.</p>
        <QueryView query={delegations} skeleton={<Skeleton className="h-16" />}>
          {({ data }) =>
            data.length === 0 ? (
              <p>You have no deputy.</p>
            ) : (
              <ul className="flex flex-col gap-3">
                {data.map((item) => <DelegationRow key={item.id} item={item} />)}
              </ul>
            )
          }
        </QueryView>
      </div>
    </SectionCard>
  );
}

/** Hands an approver's requests to a deputy for set dates. */
export function AssignDeputies() {
  const queryClient = useQueryClient();
  const delegations = useQuery(queries.delegations());
  const [isAdding, setIsAdding] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const refresh = () => Promise.all(refreshed.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
  return (
    <SectionCard title="Assign deputies" id="deputy">
      <div className="flex flex-col gap-4">
        <p>When an approver is away, a deputy can approve for them. Every request the deputy signs shows both names.</p>
        {message && <p role="status" className="rounded-lg bg-success p-3 text-success-foreground">{message}</p>}
        <QueryView query={delegations} skeleton={<Skeleton className="h-16" />}>
          {({ data }) =>
            data.length === 0 ? (
              <p>Nobody has a deputy now.</p>
            ) : (
              <ul className="flex flex-col gap-3">
                {data.map((item) => (
                  <DelegationRow
                    key={item.id}
                    item={item}
                    onEnded={async () => {
                      await refresh();
                      setMessage(`${item.deputy.name} is no longer the deputy for ${item.approver.name}.`);
                    }}
                  />
                ))}
              </ul>
            )
          }
        </QueryView>
        {isAdding ? (
          <DelegationForm
            onCancel={() => setIsAdding(false)}
            onSaved={async (saved) => {
              await refresh();
              setIsAdding(false);
              setMessage(
                saved.state === "active"
                  ? `${saved.deputy.name} is now approving for ${saved.approver.name}, until ${formatDate(saved.endDate)}.`
                  : `${saved.deputy.name} will approve for ${saved.approver.name} on ${formatDateRange(saved.startDate, saved.endDate)}.`,
              );
            }}
          />
        ) : (
          <Button
            variant="outline"
            className="w-fit"
            onClick={() => {
              setMessage(null);
              setIsAdding(true);
            }}
          >
            Assign a deputy
          </Button>
        )}
      </div>
    </SectionCard>
  );
}

/** With `onEnded`, the row names the approver and can be ended. */
function DelegationRow({ item, onEnded }: { item: DelegationRecord; onEnded?: () => Promise<void> }) {
  const [isWorking, setIsWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isActive = item.state === "active";
  const end = async () => {
    setIsWorking(true);
    setError(null);
    try {
      await endDelegation(item.id);
      await onEnded?.();
    } catch (problem) {
      setError(problem instanceof ApiError ? problem.message : "That did not work. Try again in a moment.");
      setIsWorking(false);
    }
  };
  return (
    <li className="flex flex-wrap items-start justify-between gap-3 rounded-md border p-3">
      <div className="min-w-0 flex-1 basis-52">
        <p className="font-medium break-words">{item.deputy.name}</p>
        <p className="type-small text-muted-foreground">{item.deputy.jobTitle}</p>
        {onEnded && <p className="break-words">For {item.approver.name}, {item.approver.jobTitle}</p>}
        <p className="tabular-nums">{isActive ? "Approving now, " : "Planned, "}{formatDateRange(item.startDate, item.endDate)}</p>
        <p>{item.modules.map((module) => `${requestName(module)}s`).join(", ")}</p>
        {error && <p role="alert" className="text-destructive">{error}</p>}
      </div>
      {onEnded && (
        <Button variant="outline" disabled={isWorking} onClick={end} aria-label={`${isActive ? "End now" : "Cancel"}: ${item.deputy.name} for ${item.approver.name}`}>
          {isWorking ? "Working…" : isActive ? "End now" : "Cancel"}
        </Button>
      )}
    </li>
  );
}

const schema = z
  .object({
    approverId: z.string({ error: "Choose the approver who needs a deputy." }).min(1, "Choose the approver who needs a deputy."),
    deputyId: z.string({ error: "Choose a deputy." }).min(1, "Choose a deputy."),
    startDate: z.string({ error: "Enter a start date." }),
    endDate: z.string({ error: "Enter an end date." }),
    modules: z.array(z.enum(["leave", "requisition", "voucher"])).min(1, "Choose at least one type of request."),
  })
  .superRefine(({ startDate, endDate }, context) => {
    const today = todayInLagos();
    if (startDate < today) context.addIssue({ code: "custom", path: ["startDate"], message: `The start date is in the past. Choose ${formatDate(today)} or later.` });
    if (endDate < startDate) context.addIssue({ code: "custom", path: ["endDate"], message: "The end date is before the start date. Choose a later end date." });
  });
type Output = z.output<typeof schema>;
type Input = { approverId: string | null; deputyId: string | null; startDate: string | null; endDate: string | null; modules: ApprovalModule[] };

const searchApprovers = async (query: string, signal: AbortSignal) => (await findApprovers(query, { signal })).data;
const FIELDS = ["approverId", "deputyId", "startDate", "endDate", "modules"] as const;

function DelegationForm({ onCancel, onSaved }: { onCancel: () => void; onSaved: (saved: DelegationRecord) => Promise<void> }) {
  const prefix = useId();
  const [approver, setApprover] = useState<ApproverChoice | null>(null);
  const [deputy, setDeputy] = useState<PersonOption | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [showSummary, setShowSummary] = useState(false);
  const form = useForm<Input, unknown, Output>({
    resolver: zodResolver(schema) as never,
    mode: "onTouched",
    // The summary takes the person to the first problem.
    shouldFocusError: false,
    defaultValues: { approverId: null, deputyId: null, startDate: null, endDate: null, modules: [] },
  });
  const { errors, isSubmitting } = form.formState;
  const [start, end] = useWatch({ control: form.control, name: ["startDate", "endDate"] });
  const fieldId = (name: string) => `${prefix}-${name}`;
  const problemsIn = (found: Partial<Record<(typeof FIELDS)[number], { message?: string }>>) =>
    // The types show once there is an approver, so until then there is nothing to link to.
    FIELDS.filter((name) => name !== "modules" || approver).flatMap((name) => (found[name]?.message ? [{ fieldId: fieldId(name), message: found[name].message }] : []));

  const submit = form.handleSubmit(
    async (values) => {
      setFailure(null);
      try {
        const { data } = await addDelegation(values);
        await onSaved(data);
      } catch (problem) {
        const known = problem instanceof ApiError ? problem : null;
        const named = FIELDS.filter((name) => known?.errors[name]);
        for (const name of named) form.setError(name, { message: known!.errors[name][0] });
        setShowSummary(named.length > 0);
        if (named[0]) document.getElementById(fieldId(named[0]))?.focus();
        else setFailure(known?.message ?? "That did not work. Try again in a moment.");
      }
    },
    (found) => {
      setShowSummary(true);
      focusFirstProblem(problemsIn(found));
    },
  );

  return (
    <form noValidate onSubmit={submit} aria-label="Assign a deputy" className="flex flex-col gap-4 border-t pt-4">
      {showSummary && <FormErrorSummary problems={problemsIn(errors)} />}
      <Controller
        control={form.control}
        name="approverId"
        render={({ field }) => (
          <Field id={fieldId("approverId")} label="Approver who is away" error={errors.approverId?.message}>
            {(control) => (
              <PersonPicker
                control={control}
                source="approvers"
                search={searchApprovers}
                value={approver}
                onChange={(person) => {
                  setApprover(person);
                  field.onChange(person?.id ?? null);
                  form.setValue("modules", person?.modules ?? []);
                  form.clearErrors("modules");
                  // Who may be the deputy depends on the approver.
                  setDeputy(null);
                  form.setValue("deputyId", null);
                }}
              />
            )}
          </Field>
        )}
      />
      <Controller
        control={form.control}
        name="deputyId"
        render={({ field }) => (
          <Field id={fieldId("deputyId")} label="Deputy" hint={approver ? undefined : "Choose the approver first."} error={errors.deputyId?.message}>
            {(control) => (
              <PersonPicker
                // Clears the typed name when the approver changes.
                key={approver?.id ?? "none"}
                control={control}
                source={`deputies-${approver?.id ?? "none"}`}
                search={async (query, signal) => (approver ? (await findDeputies(approver.id, query, { signal })).data : [])}
                value={deputy}
                onChange={(person) => {
                  setDeputy(person);
                  field.onChange(person?.id ?? null);
                }}
              />
            )}
          </Field>
        )}
      />
      <DateRangePicker
        min={todayInLagos()}
        startId={fieldId("startDate")}
        endId={fieldId("endDate")}
        startError={errors.startDate?.message}
        error={errors.endDate?.message}
        value={{ start, end }}
        onChange={(dates) => {
          const options = { shouldValidate: form.formState.isSubmitted };
          form.setValue("startDate", dates.start, options);
          form.setValue("endDate", dates.end, options);
        }}
      />
      <Controller
        control={form.control}
        name="modules"
        render={({ field }) => (
          <fieldset aria-describedby={approver && errors.modules ? `${fieldId("modules")}-error` : undefined} className="flex flex-col">
            <legend className="font-medium">Requests the deputy can approve</legend>
            {!approver && <p className="type-small text-muted-foreground">Choose the approver first.</p>}
            {(approver?.modules ?? []).map((type, index) => (
              <Checkbox
                key={type}
                id={index === 0 ? fieldId("modules") : undefined}
                checked={field.value.includes(type)}
                onChange={(event) => field.onChange(event.target.checked ? [...field.value, type] : field.value.filter((other) => other !== type))}
              >
                {requestName(type)}s
              </Checkbox>
            ))}
            {approver && errors.modules && <p id={`${fieldId("modules")}-error`} className="type-small text-destructive">{errors.modules.message}</p>}
          </fieldset>
        )}
      />
      <p className="type-small text-muted-foreground">
        Between these dates, new and waiting requests go to the deputy instead. A deputy never approves their own request; that one stays with the approver.
      </p>
      {failure && <p role="alert" className="text-destructive">{failure}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={isSubmitting}>{isSubmitting ? "Saving…" : "Save deputy"}</Button>
        <Button variant="outline" disabled={isSubmitting} onClick={onCancel}>Go back</Button>
      </div>
    </form>
  );
}
