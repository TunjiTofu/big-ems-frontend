"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Controller, type UseFormReturn, useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { FileUpload } from "@/components/shared/file-upload";
import { BoundDateField, DraftStatus, FormProblems, LongTextField, TextField } from "@/components/shared/form-parts";
import { QueryView } from "@/components/shared/query-view";
import { SectionCard } from "@/components/shared/section-card";
import { FormSkeleton } from "@/components/shared/states";
import { SummaryPanel } from "@/components/shared/summary-panel";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useDraft } from "@/hooks/use-draft";
import { fieldId, useSubmit } from "@/hooks/use-submit";
import { recordMeeting, sendSelfReview, shareManagerReview } from "@/lib/api/appraisals";
import { uploadFile } from "@/lib/api/files";
import { queries } from "@/lib/api/queries";
import type { AppraisalDetail, AppraisalSheet, Attachment, Draft, Recommendation } from "@/lib/api/types";
import { dateWithin } from "@/lib/date-limits";
import { todayInLagos } from "@/lib/dates";
import { formatDate, formatNumber } from "@/lib/format";
import { DifferenceMark, RatingField } from "@/modules/appraisals/rating-field";
import { measureHint, RECOMMENDATIONS, RECOMMENDATION_LABELS, kpiResult, parseAmount, scoreSheet, withMeasure } from "@/modules/appraisals/rules";
import type { StageProps } from "./appraisal-screen";
import { FileNames, KpiTable } from "./record";

/** The person's own review, the manager's, or the scores agreed at the meeting. */
export type ReviewMode = "self" | "manager" | "meeting";

type Values = {
  kpis: { id: string; actual: string; evidence: string; comment: string; attachments: Attachment[] }[];
  competencies: { id: string; rating: number | null; comment: string }[];
  heldOn: string | null;
  strengths: string;
  gaps: string;
  developmentPlan: string;
  recommendations: Recommendation[];
  trainingNeed: string;
};

const comment = z.string().trim().max(1000, "Shorten this to 1,000 characters or fewer.");
const written = (message: string) => z.string().trim().min(1, message).max(2000, "Shorten this to 2,000 characters or fewer.");
const free = z.unknown();

/** It has been held, and only after the manager shared the ratings. */
const meetingLimits = ({ sharedOn }: AppraisalDetail) => ({ min: sharedOn, max: todayInLagos() });

function schemaFor(mode: ReviewMode, appraisal: AppraisalDetail) {
  const { kpis, competencies } = appraisal;
  const isMeeting = mode === "meeting";
  return z
    .object({
      kpis: z.array(z.object({ id: z.string(), actual: z.string().trim(), evidence: comment, comment, attachments: z.array(z.any()) })),
      competencies: z.array(z.object({ id: z.string(), rating: z.number().nullable(), comment })),
      heldOn: isMeeting ? dateWithin("Enter the date of the meeting.", meetingLimits(appraisal)) : free,
      strengths: isMeeting ? written("Write at least one strength.") : free,
      gaps: isMeeting ? written("Write what could be better.") : free,
      developmentPlan: isMeeting ? written("Write the development plan.") : free,
      recommendations: free,
      trainingNeed: free,
    })
    .superRefine((values, context) => {
      const add = (path: (string | number)[], message: string) => context.addIssue({ code: "custom", path, message });
      // Each message names its KPI or competency, so that the summary at the top makes sense.
      values.kpis.forEach(({ actual }, index) => {
        const { name } = kpis[index];
        if (!actual) add(["kpis", index, "actual"], `Enter the result for ${name}.`);
        else if (parseAmount(actual) === null) add(["kpis", index, "actual"], `Enter the result for ${name} as a number, for example 95.`);
      });
      values.competencies.forEach(({ rating }, index) => {
        if (!rating) add(["competencies", index, "rating"], `Choose a rating for ${competencies[index].name}.`);
      });
      if (isMeeting && (values.recommendations as string[]).includes("training") && !(values.trainingNeed as string).trim()) add(["trainingNeed"], "Write which training is needed.");
    });
}

/** The manager starts from the person's results, and the meeting from the manager's. */
function startFrom({ kpis, competencies, self, managerSheet, agreed, meeting, recommendations, trainingNeed }: AppraisalDetail, mode: ReviewMode): Values {
  const base: AppraisalSheet | null = mode === "self" ? null : mode === "manager" ? self : (agreed ?? managerSheet);
  return {
    kpis: kpis.map(({ id }) => ({ id, actual: String(base?.kpis.find((entry) => entry.id === id)?.actual ?? ""), evidence: "", comment: "", attachments: [] })),
    competencies: competencies.map(({ id }) => ({ id, rating: mode === "meeting" ? (base?.competencies.find((entry) => entry.id === id)?.rating ?? null) : null, comment: "" })),
    heldOn: meeting?.heldOn ?? null, strengths: meeting?.strengths ?? "", gaps: meeting?.gaps ?? "", developmentPlan: meeting?.developmentPlan ?? "",
    recommendations: recommendations ?? [], trainingNeed: trainingNeed ?? "",
  };
}

const TEXT = {
  self: { title: "Self-review", button: "Send self-review", busy: "Sending…", total: "Your score so far" },
  manager: { title: "Manager review", button: "Share for the meeting", busy: "Sharing…", total: "Your rating so far" },
  meeting: { title: "Meeting", button: "Send to acknowledge", busy: "Sending…", total: "Agreed score" },
} as const;

type FormProps = StageProps & { mode: ReviewMode };
export function ReviewForm(props: FormProps) {
  const name = `appraisal-${props.appraisal.id}-${props.mode}`;
  const draft = useQuery(queries.draft(name));
  return <QueryView query={draft} skeleton={<FormSkeleton fieldCount={8} />}>{({ data }) => <Form {...props} name={name} draft={data} />}</QueryView>;
}

function Form({ appraisal, mode, onDone, name, draft }: FormProps & { name: string; draft: Draft | null }) {
  const text = TEXT[mode];
  const { person, rules } = appraisal;
  const form = useForm<Values>({
    resolver: zodResolver(schemaFor(mode, appraisal)) as never, mode: "onTouched", shouldFocusError: false,
    defaultValues: { ...startFrom(appraisal, mode), ...(draft?.values as Partial<Values> | undefined) },
  });
  const saver = useDraft(name, form, draft?.savedAt ?? null);
  const { submit, problems, failure, isBusy } = useSubmit(form, async (values) => {
    saver.stop();
    try {
      const sheet: AppraisalSheet = {
        kpis: values.kpis.map((kpi) => ({ ...kpi, actual: parseAmount(kpi.actual)! })),
        competencies: values.competencies.map((entry) => ({ ...entry, rating: entry.rating! })),
      };
      const { data } =
        mode === "self" ? await sendSelfReview(appraisal.id, sheet)
        : mode === "manager" ? await shareManagerReview(appraisal.id, sheet)
        : await recordMeeting(appraisal.id, { ...sheet, heldOn: values.heldOn!, strengths: values.strengths, gaps: values.gaps, developmentPlan: values.developmentPlan, recommendations: values.recommendations, trainingNeed: values.trainingNeed });
      await saver.clear();
      await onDone(
        data,
        mode === "self" ? `Self-review sent to ${appraisal.manager?.name ?? "your manager"}.`
        : mode === "manager" ? `${person.name} can now see your ratings. Record the agreed scores after you have met.`
        : `Agreed scores sent to ${person.name} to acknowledge.`,
      );
    } catch (error) {
      saver.resume();
      throw error;
    }
  });
  const values = useWatch({ control: form.control }) as Values;
  const entries = { kpis: values.kpis.map(({ id, actual }) => ({ id, actual: parseAmount(actual) })), competencies: values.competencies };
  const score = scoreSheet(appraisal.kpis, entries, rules);
  const missing = entries.kpis.filter(({ actual }) => actual === null).length + entries.competencies.filter(({ rating }) => !rating).length;

  return (
    <form noValidate onSubmit={submit} aria-label={text.title} className="flex min-w-0 flex-col gap-4 sm:gap-6">
      <FormProblems problems={problems} failure={failure} />
      {mode !== "self" && !appraisal.self && <p>There is no self-review to compare with.</p>}
      <SectionCard title={mode === "meeting" ? "Agreed results" : "Results against targets"}>
        <div className="flex max-w-[720px] flex-col gap-6">
          <p className="text-muted-foreground">
            {mode === "self" ? "Enter what you achieved for each KPI, with the evidence for it." : mode === "manager" ? "Start from the results in the self-review. Correct any that are wrong." : "Start from your own ratings. Change what you both agreed at the meeting."}
          </p>
          {appraisal.kpis.map((kpi, index) => {
            const actual = parseAmount(values.kpis[index].actual);
            const result = actual === null ? null : kpiResult(kpi, actual, rules);
            const own = appraisal.self?.kpis.find((entry) => entry.id === kpi.id);
            const managers = appraisal.managerSheet?.kpis.find((entry) => entry.id === kpi.id);
            return (
              <div key={kpi.id} role="group" aria-label={kpi.name} className="flex flex-col gap-3 border-t pt-4 first-of-type:border-t-0 first-of-type:pt-0">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <h3 className="font-medium">{kpi.name}</h3>
                  {mode !== "self" && <DifferenceMark from={own && kpiResult(kpi, own.actual, rules).score} to={mode === "manager" ? result?.score : managers && kpiResult(kpi, managers.actual, rules).score} />}
                </div>
                <p className="tabular-nums">Target: {withMeasure(formatNumber(kpi.target), kpi.measure)}{kpi.direction === "lower" && " or less"}. Weight: {kpi.weight}%.</p>
                {mode !== "self" && <KpiTable kpi={kpi} appraisal={appraisal} hideAgreed />}
                <div className="max-w-60">
                  <TextField form={form} name={`kpis.${index}.actual`} label={mode === "meeting" ? "Agreed result" : "Actual result"} hint={measureHint(kpi.measure)} inputMode="decimal" maxLength={18} />
                </div>
                <p className="min-h-5 tabular-nums" aria-live="polite">{result && `${formatNumber(result.percent)}% of target: score ${result.score} of 5.`}</p>
                {mode === "self" && (
                  <>
                    <LongTextField form={form} name={`kpis.${index}.evidence`} label="Evidence" optional hint="What shows this result, for example a report." />
                    <EvidenceFiles form={form} index={index} kpi={kpi.name} />
                  </>
                )}
                {mode !== "meeting" && <LongTextField form={form} name={`kpis.${index}.comment`} label="Comment" optional />}
              </div>
            );
          })}
        </div>
      </SectionCard>

      <SectionCard title="Competencies">
        <div className="flex max-w-[720px] flex-col gap-6">
          <p className="text-muted-foreground">Choose the description that fits best.</p>
          {appraisal.competencies.map((competency, index) => {
            const own = appraisal.self?.competencies.find((entry) => entry.id === competency.id);
            const managers = appraisal.managerSheet?.competencies.find((entry) => entry.id === competency.id);
            return (
              <div key={competency.id} className="flex flex-col gap-3">
                <Controller
                  control={form.control}
                  name={`competencies.${index}.rating`}
                  render={({ field, fieldState }) => (
                    <RatingField
                      id={fieldId(field.name)} competency={competency} value={field.value} onChange={field.onChange} onBlur={field.onBlur} error={fieldState.error?.message}
                      others={mode === "self" ? undefined : { "Self-rating": own?.rating, ...(mode === "meeting" && { "Manager rating": managers?.rating }) }}
                    />
                  )}
                />
                {mode !== "self" && <DifferenceMark from={own?.rating} to={mode === "manager" ? values.competencies[index].rating : managers?.rating} />}
                {mode === "manager" && own?.comment && <p className="border-l-2 pl-3">Their comment: {own.comment}</p>}
                {mode !== "meeting" && <LongTextField form={form} name={`competencies.${index}.comment`} label={`Comment on ${competency.name.toLowerCase()}`} optional />}
              </div>
            );
          })}
        </div>
      </SectionCard>

      {mode === "meeting" && <MeetingFields form={form} limits={meetingLimits(appraisal)} isTraining={values.recommendations.includes("training")} personName={person.name} />}

      <SummaryPanel
        title="Score"
        pinned={false}
        rows={score ? [
          { label: `KPIs (${rules.split.kpi}% of the score)`, value: formatNumber(score.kpi) },
          { label: `Competencies (${rules.split.competency}% of the score)`, value: formatNumber(score.competency) },
        ] : []}
        total={{ label: text.total, value: score ? `${formatNumber(score.overall)} of 5` : `${missing} left to fill in` }}
      />
      <p>
        {mode === "self" && `Only you can see this until you send it. ${appraisal.manager?.name ?? "Your manager"} reviews it next.`}
        {mode === "manager" && `${person.name} cannot see your ratings until you share them. After that you cannot take them back, but you can agree other scores at the meeting.`}
        {mode === "meeting" && `${person.name} reads the agreed scores and then acknowledges them, or disagrees with a comment.`}
      </p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button type="submit" disabled={isBusy}>{isBusy ? text.busy : text.button}</Button>
        <DraftStatus savedAt={saver.savedAt} hasFailed={saver.hasFailed} />
      </div>
    </form>
  );
}

function EvidenceFiles({ form, index, kpi }: { form: UseFormReturn<Values>; index: number; kpi: string }) {
  const name = `kpis.${index}.attachments` as const;
  const files = useWatch({ control: form.control, name });
  // Files from the draft. The upload box lists only what is added now.
  const [keptIds] = useState(() => new Set(form.getValues(name).map((file) => file.id)));
  const kept = files.filter((file) => keptIds.has(file.id));
  return (
    <div className="flex flex-col gap-2">
      {kept.length > 0 && <FileNames files={kept} onRemove={(id) => form.setValue(name, form.getValues(name).filter((file) => file.id !== id), { shouldDirty: true })} />}
      <FileUpload
        label={`Files for ${kpi.toLowerCase()}`} optional types={["pdf", "jpg", "png"]} maxMegabytes={10} maxFiles={3} upload={uploadFile}
        onChange={(added) => form.setValue(name, [...form.getValues(name).filter((file) => keptIds.has(file.id)), ...added], { shouldDirty: true })}
      />
    </div>
  );
}

function MeetingFields({ form, limits, isTraining, personName }: { form: UseFormReturn<Values>; limits: ReturnType<typeof meetingLimits>; isTraining: boolean; personName: string }) {
  return (
    <>
      <SectionCard title="What you agreed">
        <div className="flex max-w-[720px] flex-col gap-5">
          <BoundDateField form={form} name="heldOn" label="Date of the meeting" {...limits} hint={limits.min ? `From ${formatDate(limits.min)}, when you shared your ratings, to today` : "Today or earlier"} />
          <LongTextField form={form} name="strengths" label="Strengths" />
          <LongTextField form={form} name="gaps" label="Gaps" hint="What could be better." />
          <LongTextField form={form} name="developmentPlan" label="Development plan" hint="What will be done, by whom and by when." />
        </div>
      </SectionCard>
      <SectionCard title="Your recommendation">
        <div className="flex max-w-[720px] flex-col gap-4">
          <Controller
            control={form.control}
            name="recommendations"
            render={({ field }) => (
              <fieldset className="flex min-w-0 flex-col">
                <legend className="font-medium">Recommend <span className="font-normal text-muted-foreground">(optional)</span></legend>
                <p className="type-small text-muted-foreground">{personName} sees this with the outcome, not before.</p>
                <div className="mt-1 grid sm:grid-cols-2">
                  {RECOMMENDATIONS.map((item) => (
                    <Checkbox key={item} checked={field.value.includes(item)} onChange={(event) => field.onChange(event.target.checked ? [...field.value, item] : field.value.filter((other) => other !== item))}>
                      {RECOMMENDATION_LABELS[item]}
                    </Checkbox>
                  ))}
                </div>
              </fieldset>
            )}
          />
          {isTraining && <TextField form={form} name="trainingNeed" label="Training needed" maxLength={200} />}
        </div>
      </SectionCard>
    </>
  );
}
