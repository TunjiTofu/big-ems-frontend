"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { Controller, useFieldArray, useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { LongTextField, SelectField, TextField } from "@/components/shared/form-parts";
import { SettingForm } from "@/components/shared/setting-form";
import { useSession } from "@/components/shell/session-context";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { fieldId } from "@/hooks/use-submit";
import { saveCompetency, saveKpi, saveRoleTemplate } from "@/lib/api/appraisals";
import { queries } from "@/lib/api/queries";
import type { AppraisalLibrary, Competency, ItemResponse, Kpi, RoleTemplate, StaffCategory } from "@/lib/api/types";
import { cn } from "@/lib/utils";
import { CATEGORY_LABELS, parseAmount, totalOf, weightProblem } from "@/modules/appraisals/rules";

const PERMISSION = "appraisal.settings.edit";
const options = { mode: "onTouched", shouldFocusError: false } as const;
function useStore() {
  const queryClient = useQueryClient();
  return (response: ItemResponse<AppraisalLibrary>) => queryClient.setQueryData(queries.appraisalLibrary().queryKey, response);
}
const nameField = z.string().trim().min(1, "Enter a name.").max(80, "Shorten the name to 80 characters or fewer.");

const kpiSchema = z.object({
  name: nameField, measure: z.string().trim().min(1, "Enter what it is counted in, for example %.").max(30, "Shorten this to 30 characters or fewer."),
  direction: z.enum(["higher", "lower"], { error: "Choose which result is better." }), active: z.boolean(),
});
export function KpiForm({ kpi, onAdded }: { kpi: Kpi | null; onAdded: () => void }) {
  const store = useStore();
  const form = useForm<z.infer<typeof kpiSchema>>({
    ...options, resolver: zodResolver(kpiSchema) as never,
    defaultValues: { name: kpi?.name ?? "", measure: kpi?.measure ?? "", direction: kpi?.direction ?? "higher", active: kpi?.active ?? true },
  });
  return (
    <SettingForm
      permission={PERMISSION} title={kpi?.name ?? "New KPI"} hint="Managers type the results in by hand." isSample={kpi?.sample ?? false} form={form}
      save={async (values) => {
        store(await saveKpi(kpi?.id ?? null, values));
        if (!kpi) onAdded();
      }}
    >
      <TextField form={form} name="name" label="Name" maxLength={80} />
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <TextField form={form} name="measure" label="Counted in" hint="For example %, hours or complaints" maxLength={30} />
        <SelectField form={form} name="direction" label="Which result is better?" hint="Compared with the target" options={[{ value: "higher", label: "Higher" }, { value: "lower", label: "Lower" }]} />
      </div>
      <Controller
        control={form.control} name="active"
        render={({ field, fieldState }) => (
          <div>
            <Checkbox id={fieldId("active")} checked={field.value} onChange={(event) => field.onChange(event.target.checked)}>In use</Checkbox>
            {fieldState.error && <p className="type-small text-destructive">{fieldState.error.message}</p>}
          </div>
        )}
      />
    </SettingForm>
  );
}

const templateSchema = z.object({
  kpis: z.array(z.object({
    kpiId: z.string().min(1, "Choose a KPI."),
    target: z.string().trim().refine((value) => (parseAmount(value) ?? 0) > 0, "Enter a target above zero."),
    weight: z.string().trim().refine((value) => /^\d{1,3}$/.test(value) && Number(value) >= 1 && Number(value) <= 100, "Enter a whole number from 1 to 100."),
  })),
}).superRefine(({ kpis }, context) => {
  kpis.forEach(({ kpiId }, index) => {
    if (kpiId && kpis.findIndex((other) => other.kpiId === kpiId) !== index) context.addIssue({ code: "custom", path: ["kpis", index, "kpiId"], message: "This KPI is already in the list." });
  });
  const problem = weightProblem(totalOf(kpis.map(({ weight }) => ({ weight: Number(weight) }))));
  if (problem) context.addIssue({ code: "custom", path: ["weights"], message: problem });
});
export function TemplateForm({ template, library }: { template: RoleTemplate; library: AppraisalLibrary }) {
  const store = useStore();
  const { can } = useSession();
  const canEdit = can(PERMISSION);
  const form = useForm<z.infer<typeof templateSchema> & { weights?: never }>({
    ...options, resolver: zodResolver(templateSchema) as never,
    defaultValues: { kpis: template.kpis.map(({ kpiId, target, weight }) => ({ kpiId, target: String(target), weight: String(weight) })) },
  });
  const list = useFieldArray({ control: form.control, name: "kpis", keyName: "key" });
  const kpis = useWatch({ control: form.control, name: "kpis" });
  const problem = weightProblem(kpis.reduce((sum, { weight }) => sum + (Number(weight) || 0), 0));
  useEffect(() => {
    if (!problem) form.clearErrors("weights");
  }, [problem, form]);
  const choices = library.kpis.filter(({ active }) => active).map(({ id, name, measure }) => ({ value: id, label: `${name} (${measure})` }));
  return (
    <SettingForm
      permission={PERMISSION} title={template.name} hint="Goals start from these KPIs, targets and weights. Each person can then agree other targets and weights with their manager." isSample={template.sample} form={form}
      save={async (values) => void store(await saveRoleTemplate(template.id, values.kpis.map(({ kpiId, target, weight }) => ({ kpiId, target: parseAmount(target)!, weight: Number(weight) }))))}
    >
      {list.fields.map((item, index) => (
        <div key={item.key} role="group" aria-label={library.kpis.find(({ id }) => id === kpis[index]?.kpiId)?.name ?? "New KPI"} className="grid grid-cols-2 items-start gap-3 border-b pb-4 sm:grid-cols-[minmax(0,1fr)_7rem_6rem_auto]">
          <div className="max-sm:col-span-2"><SelectField form={form} name={`kpis.${index}.kpiId`} label="KPI" options={choices} /></div>
          <TextField form={form} name={`kpis.${index}.target`} label="Target" inputMode="decimal" maxLength={15} />
          <TextField form={form} name={`kpis.${index}.weight`} label="Weight (%)" inputMode="numeric" maxLength={3} />
          {canEdit && list.fields.length > 1 && <Button variant="ghost" className="w-fit sm:mt-6.5" aria-label={`Remove KPI ${index + 1}`} onClick={() => list.remove(index)}>Remove</Button>}
        </div>
      ))}
      {canEdit && <Button variant="outline" className="w-fit" onClick={() => list.append({ kpiId: "", target: "", weight: "" })}>Add a KPI</Button>}
      <p id={fieldId("weights")} tabIndex={-1} role="status" className={cn("rounded-md p-3 font-medium outline-none tabular-nums", problem ? "bg-danger text-danger-foreground" : "bg-success text-success-foreground")}>{problem ?? "The weights total 100%."}</p>
    </SettingForm>
  );
}

const competencySchema = z.object({
  name: nameField,
  levels: z.array(z.string().trim().min(1, "Describe this level.").max(300, "Shorten this to 300 characters or fewer.")),
  categories: z.array(z.string()).min(1, "Choose at least one group of staff."),
});
export function CompetencyForm({ competency, onAdded }: { competency: Competency | null; onAdded: () => void }) {
  const store = useStore();
  const form = useForm<z.infer<typeof competencySchema>>({
    ...options, resolver: zodResolver(competencySchema) as never,
    defaultValues: { name: competency?.name ?? "", levels: competency?.levels ?? ["", "", "", "", ""], categories: competency?.categories ?? [] },
  });
  return (
    <SettingForm
      permission={PERMISSION} title={competency?.name ?? "New competency"} hint="People see these descriptions beside each rating." isSample={competency?.sample ?? false} form={form}
      save={async (values) => {
        store(await saveCompetency(competency?.id ?? null, { ...values, categories: values.categories as StaffCategory[] }));
        if (!competency) onAdded();
      }}
    >
      <TextField form={form} name="name" label="Name" maxLength={80} />
      <Controller
        control={form.control} name="categories"
        render={({ field, fieldState }) => (
          <fieldset id={fieldId("categories")} tabIndex={-1} className="flex min-w-0 flex-col outline-none">
            <legend className="font-medium">Used for</legend>
            <div className="flex flex-wrap gap-x-5">
              {(Object.keys(CATEGORY_LABELS) as StaffCategory[]).map((category) => (
                <Checkbox key={category} checked={field.value.includes(category)} onChange={(event) => field.onChange(event.target.checked ? [...field.value, category] : field.value.filter((other) => other !== category))}>{CATEGORY_LABELS[category]}</Checkbox>
              ))}
            </div>
            {fieldState.error && <p className="type-small text-destructive">{fieldState.error.message}</p>}
          </fieldset>
        )}
      />
      {[0, 1, 2, 3, 4].map((index) => <LongTextField key={index} form={form} name={`levels.${index}`} label={`What a rating of ${index + 1} looks like`} />)}
    </SettingForm>
  );
}
