"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { DateRangePicker } from "@/components/shared/date-range-picker";
import { FormDialog, FormProblems, LongTextField } from "@/components/shared/form-parts";
import { FilterRow, FilterSelect, UnitFilter } from "@/components/shared/list-filters";
import { Notice, SampleTag } from "@/components/shared/notice";
import { PageHeader } from "@/components/shared/page-header";
import { QueryView } from "@/components/shared/query-view";
import { SectionCard } from "@/components/shared/section-card";
import { DetailSkeleton } from "@/components/shared/states";
import { StatusBadge } from "@/components/shared/status-badge";
import { useSession } from "@/components/shell/session-context";
import { Button } from "@/components/ui/button";
import { useListParams } from "@/hooks/use-list-params";
import { fieldId, messageOf, useSubmit } from "@/hooks/use-submit";
import { addLeavePlan, decideLeavePlan, removeLeavePlan } from "@/lib/api/leave";
import { queries, readUnit } from "@/lib/api/queries";
import type { LeavePlan, LeavePlanEntry } from "@/lib/api/types";
import { dateProblem } from "@/lib/date-limits";
import { todayInLagos } from "@/lib/dates";
import { formatDateRange, formatNumber } from "@/lib/format";
import { plural } from "@/modules/leave/request-rules";
import { planYears, readYear } from "./year";

export function LeavePlanView() {
  const { can, unitId } = useSession();
  const { params, update } = useListParams();
  const year = readYear(params);
  const unit = readUnit(params, unitId);
  const plan = useQuery({ ...queries.leavePlan(year, unit), placeholderData: keepPreviousData });
  const [message, setMessage] = useState<string | null>(null);
  const isManager = can("leave.view");
  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      <PageHeader title="Leave plan" description="Propose the dates you would like. A plan is not a request: ask for the leave itself nearer the time." />
      <FilterRow>
        <FilterSelect label="Year" value={String(year)} options={planYears().years.map((value) => ({ value: String(value), label: String(value) }))} onChange={(value) => update({ year: value })} />
        {isManager && <UnitFilter permission="leave.view" value={unit} onChange={(value) => update({ unit: value })} />}
      </FilterRow>
      {message && <Notice tone="success" takesFocus>{message}</Notice>}
      <QueryView query={plan} skeleton={<DetailSkeleton />}>
        {({ data }) => {
          const mine = data.entries.filter((entry) => entry.isMine);
          const team = data.entries.filter((entry) => !entry.isMine);
          // What needs this person first, then by date.
          const sorted = [...team].sort((a, b) => Number(needsMe(b)) - Number(needsMe(a)) || a.start.localeCompare(b.start));
          return (
            <div className="grid items-start gap-4 sm:gap-6 lg:grid-cols-2">
              {can("leave.create") && <MyPlan plan={data} entries={mine} onDone={setMessage} />}
              {isManager && (
                <SectionCard title="Team plans">
                  {sorted.length === 0 ? <p>Nobody has proposed dates for {data.year} yet.</p> : <ul className="flex flex-col gap-3">{sorted.map((entry) => <PlanEntry key={entry.id} entry={entry} onDone={setMessage} />)}</ul>}
                </SectionCard>
              )}
            </div>
          );
        }}
      </QueryView>
    </div>
  );
}

const needsMe = (entry: LeavePlanEntry) => entry.canDecide && entry.status === "proposed";

function MyPlan({ plan, entries, onDone }: { plan: LeavePlan; entries: LeavePlanEntry[]; onDone: (message: string) => void }) {
  return (
    <SectionCard title="My plan">
      <div className="flex flex-col gap-4">
        <p className="flex flex-wrap items-center gap-2 tabular-nums">
          {plan.annualDays === null ? `${plural(plan.plannedDays, "day")} planned` : `${formatNumber(plan.plannedDays)} of ${plural(plan.annualDays, "annual day")} planned`}
          {plan.sample && plan.annualDays !== null && <SampleTag />}
        </p>
        {entries.length > 0 && <ul className="flex flex-col gap-3">{entries.map((entry) => <PlanEntry key={entry.id} entry={entry} onDone={onDone} />)}</ul>}
        <AddDates onDone={onDone} />
      </div>
    </SectionCard>
  );
}

const schema = z
  .object({ start: z.string({ error: "Enter a start date." }), end: z.string({ error: "Enter an end date." }) })
  .superRefine(({ start }, context) => {
    const problem = dateProblem(start, { min: todayInLagos() });
    if (problem) context.addIssue({ code: "custom", path: ["start"], message: problem });
  })
  .refine(({ start, end }) => end >= start, { path: ["end"], message: "The end date is before the start date. Choose a later end date." });
type Dates = { start: string | null; end: string | null };

function AddDates({ onDone }: { onDone: (message: string) => void }) {
  const queryClient = useQueryClient();
  const calendar = useQuery(queries.calendarSettings()).data?.data;
  const [round, setRound] = useState(0);
  const form = useForm<Dates>({ resolver: zodResolver(schema) as never, mode: "onTouched", shouldFocusError: false, defaultValues: { start: null, end: null } });
  const [start, end] = useWatch({ control: form.control, name: ["start", "end"] });
  const { errors, isSubmitted, isSubmitting } = form.formState;
  const { submit, problems, failure } = useSubmit(form, async (dates) => {
    const { data } = await addLeavePlan({ start: dates.start!, end: dates.end! });
    await queryClient.invalidateQueries({ queryKey: ["leave", "plan"] });
    form.reset();
    setRound((count) => count + 1);
    onDone(`${formatDateRange(data.start, data.end)} is in your plan. ${data.clashes.length > 0 ? "It clashes with a colleague's dates, which your manager settles." : "Your manager agrees it or asks for other dates."}`);
  });
  return (
    <form noValidate onSubmit={submit} aria-label="Propose dates" className="flex flex-col gap-4 border-t pt-4">
      <h3 className="font-medium">Propose dates</h3>
      <FormProblems problems={problems.length > 1 ? problems : []} failure={failure} />
      <DateRangePicker
        key={round}
        min={todayInLagos()}
        startId={fieldId("start")}
        endId={fieldId("end")}
        startError={errors.start?.message}
        error={errors.end?.message}
        holidays={calendar?.publicHolidays.value}
        value={{ start, end }}
        onChange={(dates) => {
          form.setValue("start", dates.start, { shouldValidate: isSubmitted });
          form.setValue("end", dates.end, { shouldValidate: isSubmitted });
        }}
      />
      <Button type="submit" variant="outline" className="w-fit" disabled={isSubmitting}>{isSubmitting ? "Adding…" : "Add to my plan"}</Button>
    </form>
  );
}

function PlanEntry({ entry, onDone }: { entry: LeavePlanEntry; onDone: (message: string) => void }) {
  const queryClient = useQueryClient();
  const [isAsking, setIsAsking] = useState(false);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["leave", "plan"] });
  const dates = formatDateRange(entry.start, entry.end);
  const act = useMutation({
    mutationFn: async (action: "agree" | "remove") => {
      if (action === "agree") await decideLeavePlan(entry.id, { action, comment: "" });
      else await removeLeavePlan(entry.id);
      await refresh();
      return action === "agree" ? `The plan of ${entry.person.name} for ${dates} is agreed.` : `${dates} is out of your plan.`;
    },
    onSuccess: onDone,
  });
  const isYourTurn = needsMe(entry) || (entry.isMine && entry.status === "change_requested");
  return (
    <li className="flex flex-col gap-2 rounded-md border p-3">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <div className="min-w-0">
          {!entry.isMine && <p className="font-medium break-words">{entry.person.name}</p>}
          <p className={entry.isMine ? "font-medium tabular-nums" : "tabular-nums"}>{dates}</p>
          <p className="type-small text-muted-foreground">{!entry.isMine && `${entry.department}, `}{plural(entry.workingDays, "working day")}</p>
        </div>
        <StatusBadge status={entry.status} isYourTurn={isYourTurn} />
      </div>
      {entry.comment && <p className="break-words">{entry.decidedBy}: {entry.comment}</p>}
      {entry.clashes.length > 0 && entry.status !== "change_requested" && (
        <Notice tone="warning">
          <p className="font-medium">Same dates as:</p>
          <ul>{entry.clashes.map((clash) => <li key={`${clash.name}-${clash.start}`} className="tabular-nums">{clash.name}, {formatDateRange(clash.start, clash.end)}</li>)}</ul>
          {entry.shortDates.length > 0 && <p>{plural(entry.shortDates.length, "day")} would have fewer people than the department needs.</p>}
        </Notice>
      )}
      {act.isError && <p role="alert" className="text-destructive">{messageOf(act.error)}</p>}
      <div className="flex flex-wrap gap-2 empty:hidden">
        {entry.canDecide && entry.status !== "agreed" && <Button disabled={act.isPending} aria-label={`Agree: ${entry.person.name}, ${dates}`} onClick={() => act.mutate("agree")}>Agree</Button>}
        {entry.canDecide && entry.status !== "change_requested" && <Button variant="outline" disabled={act.isPending} aria-label={`Ask for other dates: ${entry.person.name}, ${dates}`} onClick={() => setIsAsking(true)}>Ask for other dates</Button>}
        {entry.isMine && <Button variant="outline" disabled={act.isPending} aria-label={`Remove ${dates}`} onClick={() => act.mutate("remove")}>Remove</Button>}
      </div>
      {isAsking && (
        <AskForDates
          entry={entry}
          onClose={() => setIsAsking(false)}
          onAsked={async () => {
            await refresh();
            setIsAsking(false);
            onDone(`${entry.person.name} is asked to choose other dates than ${dates}.`);
          }}
        />
      )}
    </li>
  );
}

const askSchema = z.object({ comment: z.string().trim().min(1, "Write a comment that says why, or which dates would work.").max(500, "Shorten the comment to 500 characters or fewer.") });

function AskForDates({ entry, onClose, onAsked }: { entry: LeavePlanEntry; onClose: () => void; onAsked: () => Promise<void> }) {
  const form = useForm<z.infer<typeof askSchema>>({ resolver: zodResolver(askSchema) as never, mode: "onTouched", shouldFocusError: false, defaultValues: { comment: "" } });
  const { submit, ...state } = useSubmit(form, async ({ comment }) => {
    await decideLeavePlan(entry.id, { action: "ask_change", comment });
    await onAsked();
  });
  return (
    <FormDialog open onOpenChange={(open) => !open && onClose()} title="Ask for other dates?" description={`${entry.person.name} proposed ${formatDateRange(entry.start, entry.end)}.`} submitLabel="Ask for other dates" busyLabel="Sending…" onSubmit={submit} {...state}>
      <LongTextField form={form} name="comment" label="Comment" />
    </FormDialog>
  );
}
