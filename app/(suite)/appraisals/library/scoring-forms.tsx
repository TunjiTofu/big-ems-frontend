"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { TextField } from "@/components/shared/form-parts";
import { QueryView } from "@/components/shared/query-view";
import { SettingForm } from "@/components/shared/setting-form";
import { FormSkeleton } from "@/components/shared/states";
import { saveAppraisalSettings } from "@/lib/api/appraisals";
import { queries } from "@/lib/api/queries";
import type { Settings } from "@/lib/api/types";
import { parseAmount } from "@/modules/appraisals/rules";

const PERMISSION = "appraisal.settings.edit";
type Scoring = Settings["appraisal"];
const options = { mode: "onTouched", shouldFocusError: false } as const;
const whole = z.string().trim().regex(/^\d{1,3}$/, "Enter a whole number, for example 60.");
const NUMBER = { inputMode: "numeric", maxLength: 3 } as const;

function useSave() {
  const queryClient = useQueryClient();
  return async (changes: Parameters<typeof saveAppraisalSettings>[0]) => void queryClient.setQueryData(queries.appraisalSettings().queryKey, await saveAppraisalSettings(changes));
}

export function ScoringForms() {
  const settings = useQuery(queries.appraisalSettings());
  return (
    <QueryView query={settings} skeleton={<FormSkeleton fieldCount={8} />}>
      {({ data }) => (
        <div className="flex max-w-[720px] flex-col gap-4 sm:gap-6">
          <PairForm
            title="Parts of a score" hint="How much KPIs and competencies count. Together they make 100%." isSample={data.split.sample}
            first={{ label: "KPIs (%)", value: data.split.value.kpi }} second={{ label: "Competencies (%)", value: data.split.value.competency }} toChanges={(kpi, competency) => ({ split: { kpi, competency } })}
          />
          <PairForm
            title="Annual score" hint="How much the average of the quarters and the annual review count. Together they make 100%." isSample={data.annualSplit.sample}
            first={{ label: "Average of the quarters (%)", value: data.annualSplit.value.quarters }} second={{ label: "Annual review (%)", value: data.annualSplit.value.review }} toChanges={(quarters, review) => ({ annualSplit: { quarters, review } })}
          />
          <ConversionForm setting={data.kpiConversion} />
          <BandsForm setting={data.ratingBands} />
          <DaysForm setting={data.stageDays} />
        </div>
      )}
    </QueryView>
  );
}

const pairSchema = z.object({ first: whole, second: whole }).refine(({ first, second }) => Number(first) + Number(second) === 100, { path: ["second"], message: "The two parts must total 100%." });
type Part = { label: string; value: number };
function PairForm({ title, hint, isSample, first, second, toChanges }: { title: string; hint: string; isSample: boolean; first: Part; second: Part; toChanges: (first: number, second: number) => Parameters<typeof saveAppraisalSettings>[0] }) {
  const save = useSave();
  const form = useForm<z.infer<typeof pairSchema>>({ ...options, resolver: zodResolver(pairSchema) as never, defaultValues: { first: String(first.value), second: String(second.value) } });
  return (
    <SettingForm permission={PERMISSION} title={title} hint={hint} isSample={isSample} form={form} save={(values) => save(toChanges(Number(values.first), Number(values.second)))}>
      <div className="grid grid-cols-2 items-end gap-3 sm:max-w-md">
        <TextField form={form} name="first" label={first.label} {...NUMBER} />
        <TextField form={form} name="second" label={second.label} {...NUMBER} />
      </div>
    </SettingForm>
  );
}

const conversionSchema = z.object({ steps: z.array(z.object({ from: whole })) }).superRefine(({ steps }, context) => {
  steps.forEach(({ from }, index) => {
    if (index > 0 && Number(from) <= Number(steps[index - 1].from)) context.addIssue({ code: "custom", path: ["steps", index, "from"], message: `Score ${index + 1} must start above score ${index}.` });
    if (Number(from) > 200) context.addIssue({ code: "custom", path: ["steps", index, "from"], message: "Enter 200 or fewer." });
  });
});
function ConversionForm({ setting }: { setting: Scoring["kpiConversion"] }) {
  const save = useSave();
  const form = useForm<z.infer<typeof conversionSchema>>({ ...options, resolver: zodResolver(conversionSchema) as never, defaultValues: { steps: setting.value.map(({ fromPercent }) => ({ from: String(fromPercent) })) } });
  return (
    <SettingForm permission={PERMISSION} title="From results to KPI scores" hint="The share of the target that a person has to reach for each score. Below score 2, the score is 1." isSample={setting.sample} form={form} save={({ steps }) => save({ kpiConversion: steps.map(({ from }, index) => ({ fromPercent: Number(from), score: index + 1 })) })}>
      <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-4">
        {setting.value.slice(1).map(({ score }, index) => <TextField key={score} form={form} name={`steps.${index + 1}.from`} label={`Score ${score}: from (%)`} {...NUMBER} />)}
      </div>
    </SettingForm>
  );
}

const bandsSchema = z.object({ bands: z.array(z.object({ from: z.string().trim(), label: z.string().trim().min(1, "Enter a name for this band.").max(60, "Shorten the name to 60 characters or fewer.") })) }).superRefine(({ bands }, context) => {
  bands.forEach(({ from }, index) => {
    const value = parseAmount(from);
    if (value === null || value < 1 || value > 5) context.addIssue({ code: "custom", path: ["bands", index, "from"], message: "Enter a score from 1 to 5." });
    else if (index > 0 && value <= (parseAmount(bands[index - 1].from) ?? 0)) context.addIssue({ code: "custom", path: ["bands", index, "from"], message: "Start above the band before it." });
  });
});
function BandsForm({ setting }: { setting: Scoring["ratingBands"] }) {
  const save = useSave();
  const form = useForm<z.infer<typeof bandsSchema>>({ ...options, resolver: zodResolver(bandsSchema) as never, defaultValues: { bands: setting.value.map(({ from, label }) => ({ from: String(from), label })) } });
  return (
    <SettingForm permission={PERMISSION} title="Rating bands" hint="The name a person sees for their final score. The first band starts at 1." isSample={setting.sample} form={form} save={({ bands }) => save({ ratingBands: bands.map(({ from, label }) => ({ from: parseAmount(from)!, label })) })}>
      {setting.value.map((band, index) => (
        <div key={index} role="group" aria-label={`Band ${index + 1}`} className="grid grid-cols-[6rem_minmax(0,1fr)] items-start gap-3">
          {index === 0 ? <div className="flex flex-col gap-1.5"><p className="font-medium">From</p><p className="flex min-h-11 items-center tabular-nums sm:min-h-9">1</p></div> : <TextField form={form} name={`bands.${index}.from`} label="From" inputMode="decimal" maxLength={4} />}
          <TextField form={form} name={`bands.${index}.label`} label="Name" maxLength={60} />
        </div>
      ))}
    </SettingForm>
  );
}

const daysSchema = z.object({ days: whole.refine((value) => Number(value) >= 1 && Number(value) <= 90, "Enter 1 to 90 days.") });
function DaysForm({ setting }: { setting: Scoring["stageDays"] }) {
  const save = useSave();
  const form = useForm<z.infer<typeof daysSchema>>({ ...options, resolver: zodResolver(daysSchema) as never, defaultValues: { days: String(setting.value) } });
  return (
    <SettingForm permission={PERMISSION} title="Time for each stage" hint="A stage is overdue after this. This one also applies to open cycles, for every stage that starts from now on." isSample={setting.sample} form={form} save={({ days }) => save({ stageDays: Number(days) })}>
      <div className="max-w-40"><TextField form={form} name="days" label="Days" {...NUMBER} /></div>
    </SettingForm>
  );
}
