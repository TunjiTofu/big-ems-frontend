"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import { PlusIcon, Trash2Icon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Controller, type Path, useFieldArray, useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { DetailsList } from "@/components/shared/details-list";
import { Field } from "@/components/shared/field";
import { FormProblems, TextField } from "@/components/shared/form-parts";
import { PageHeader } from "@/components/shared/page-header";
import { PersonPicker } from "@/components/shared/person-picker";
import { QueryView } from "@/components/shared/query-view";
import { RadioOption } from "@/components/shared/radio-option";
import { FormSkeleton } from "@/components/shared/states";
import { Stepper } from "@/components/shared/stepper";
import { useSession } from "@/components/shell/session-context";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { fieldId, useSubmit } from "@/hooks/use-submit";
import { addUnit, listAccounts } from "@/lib/api/admin";
import { queries } from "@/lib/api/queries";
import type { PersonChoice, UnitTemplate } from "@/lib/api/types";
import { formatNumber } from "@/lib/format";
import { useAdmin } from "../../messages";

const STEPS = ["Kind of unit", "Name and days", "Departments", "Unit Manager", "Check"];
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const EXAMPLES: Record<UnitTemplate["id"], string> = { Retail: "A shop, like the Supermarket or the Bookshop", "Food service": "A kitchen or canteen, like the Restaurants", Hospitality: "Rooms and events, like the Guest house", Manufacturing: "A factory, like the Water industry" };

type Values = { template: UnitTemplate["id"] | ""; name: string; shiftBased: boolean; workingWeek: number[]; departments: { name: string }[]; managerId: string };
const placeName = (missing: string) => z.string().trim().min(1, missing).max(60, "Shorten the name to 60 characters or fewer.");
const schema = z.object({
  template: z.string().min(1, "Choose the kind of unit."), name: placeName("Enter the name of the unit."), shiftBased: z.boolean(), workingWeek: z.array(z.number()).min(1, "Choose at least one working day."),
  departments: z.array(z.object({ name: placeName("Enter a name, or remove this department.") })).min(1, "Add at least one department.").superRefine((departments, check) => {
    departments.forEach(({ name }, index) => {
      if (name && departments.findIndex((other) => other.name.toLowerCase() === name.toLowerCase()) < index) check.addIssue({ code: "custom", path: [index, "name"], message: "Another department has this name. Change one of them." });
    });
  }), managerId: z.string(),
});
const FIELDS: Path<Values>[][] = [["template"], ["name", "workingWeek"], ["departments"], ["managerId"], []];

export function NewUnitForm() {
  const templates = useQuery(queries.unitTemplates());
  return (
    <div className="flex max-w-[720px] flex-col gap-4 sm:gap-6">
      <PageHeader title="Add a unit" back={{ href: "/admin/organisation", label: "Organisation" }} />
      <QueryView query={templates} skeleton={<FormSkeleton />}>{({ data }) => <Steps templates={data} />}</QueryView>
    </div>
  );
}

function Steps({ templates }: { templates: UnitTemplate[] }) {
  const router = useRouter();
  const { can } = useSession();
  const { done } = useAdmin();
  const [step, setStep] = useState(0);
  const [manager, setManager] = useState<PersonChoice | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const isFirst = useRef(true);
  useEffect(() => {
    if (isFirst.current) isFirst.current = false;
    else heading.current?.focus();
  }, [step]);
  const form = useForm<Values>({ resolver: zodResolver(schema) as never, mode: "onTouched", shouldFocusError: false, defaultValues: { template: "", name: "", shiftBased: false, workingWeek: [1, 2, 3, 4, 5], departments: [], managerId: "" } });
  const departments = useFieldArray({ control: form.control, name: "departments" });
  const values = useWatch({ control: form.control }) as Values;
  // "Continue" checks a step before anybody left its fields, so check again as soon as something is put right.
  const { trigger, getFieldState } = form;
  useEffect(() => {
    const wrong = FIELDS[step].filter((name) => getFieldState(name).invalid);
    if (wrong.length > 0) void trigger(wrong);
  }, [step, trigger, getFieldState, values.name, values.workingWeek, values.departments]);
  const template = templates.find(({ id }) => id === values.template);
  const { submit, problems, failure, isBusy } = useSubmit(form, async (sent) => {
    const { data } = await addUnit({ template: sent.template as UnitTemplate["id"], name: sent.name, shiftBased: sent.shiftBased, workingWeek: sent.workingWeek, departments: sent.departments.map(({ name }) => name), managerId: sent.managerId || null });
    done(`${data.name} is added, with ${data.manager ? `${data.manager.name} as its Unit Manager` : "no Unit Manager yet"}.`, "/admin/organisation");
    router.push(`/admin/organisation?place=${encodeURIComponent(data.id)}`);
  });
  const next = async () => {
    if (await form.trigger(FIELDS[step])) setStep(step + 1);
    else document.querySelector<HTMLElement>("form [aria-invalid=true], form [data-first]")?.focus();
  };
  const { errors } = form.formState;
  const choose = ({ id, shiftBased, departments: names }: UnitTemplate) => {
    form.setValue("template", id, { shouldValidate: true });
    form.setValue("shiftBased", shiftBased);
    form.setValue("workingWeek", shiftBased ? [1, 2, 3, 4, 5, 6, 7] : [1, 2, 3, 4, 5]);
    departments.replace(names.map((name) => ({ name })));
  };
  const isLast = step === STEPS.length - 1;
  return (
    <form
      noValidate aria-label="Add a unit" className="flex flex-col gap-4 sm:gap-6"
      onSubmit={(event) => {
        if (isLast) return void submit(event);
        event.preventDefault();
        void next();
      }}
    >
      <Stepper label="Steps" steps={STEPS} current={step} />
      <FormProblems problems={isLast ? problems : []} failure={failure} />
      <section aria-labelledby="unit-step" className="flex flex-col gap-4 rounded-lg border bg-card p-4 sm:p-5">
        <h2 id="unit-step" ref={heading} tabIndex={-1} className="type-section-title outline-none">{STEPS[step]}</h2>
        {step === 0 && (
          <fieldset aria-describedby={errors.template && "template-error"}>
            <legend className="sr-only">Kind of unit</legend>
            <div className="divide-y overflow-hidden rounded-lg border">
              {templates.map((option) => (
                <RadioOption key={option.id} name="template" isChosen={values.template === option.id} onChoose={() => choose(option)}>
                  <span className="font-medium">{option.id}</span>
                  <span className="type-small block text-muted-foreground">{EXAMPLES[option.id]}. Comes with {formatNumber(option.departments.length)} departments and {formatNumber(option.kpis)} KPIs.</span>
                </RadioOption>
              ))}
            </div>
            {errors.template && <p id="template-error" role="alert" className="type-small mt-1.5 text-destructive">{errors.template.message}</p>}
          </fieldset>
        )}
        {step === 1 && (
          <>
            <TextField form={form} name="name" label="Name of the unit" />
            <Controller
              control={form.control} name="workingWeek"
              render={({ field }) => (
                <fieldset>
                  <legend className="mb-1 font-medium">Working days</legend>
                  <div className="flex flex-wrap gap-x-5">
                    {DAYS.map((day, index) => (
                      <Checkbox key={day} checked={field.value.includes(index + 1)} onChange={(event) => field.onChange(event.target.checked ? [...field.value, index + 1] : field.value.filter((other) => other !== index + 1))}>{day}</Checkbox>
                    ))}
                  </div>
                  {errors.workingWeek && <p role="alert" className="type-small text-destructive">{errors.workingWeek.message}</p>}
                </fieldset>
              )}
            />
            <Controller control={form.control} name="shiftBased" render={({ field }) => <Checkbox checked={field.value} onChange={(event) => field.onChange(event.target.checked)}>People work in shifts, so leave requests need a relief officer</Checkbox>} />
          </>
        )}
        {step === 2 && (
          <>
            <p className="text-muted-foreground">These come with the template. Change, add or remove what you need.</p>
            {departments.fields.map((item, index) => (
              <div key={item.id} className="flex items-start gap-2">
                <div className="min-w-0 flex-1"><TextField form={form} name={`departments.${index}.name`} label={`Department ${index + 1}`} /></div>
                <Button variant="ghost" size="icon" className="mt-7" aria-label={`Remove department ${index + 1}`} onClick={() => departments.remove(index)}><Trash2Icon aria-hidden /></Button>
              </div>
            ))}
            {(errors.departments?.message || errors.departments?.root?.message) && <p role="alert" className="type-small text-destructive">{errors.departments.message ?? errors.departments.root?.message}</p>}
            <Button variant="outline" className="w-fit" onClick={() => departments.append({ name: "" })}><PlusIcon aria-hidden />Add a department</Button>
          </>
        )}
        {step === 3 && (can("admin.users.edit") ? (
          <>
            <Field id={fieldId("managerId")} label="Unit Manager" optional hint="This person gets the Unit Manager role for the new unit. Requests from the unit go to them.">
              {(control) => (
                <PersonPicker
                  control={control} source="accounts" value={manager} onChange={(person) => { setManager(person); form.setValue("managerId", person?.id ?? ""); }}
                  search={async (search, signal) => (await listAccounts({ search, perPage: 10 }, { signal })).data.filter(({ staffNo }) => staffNo !== null).map(({ id, name, staffNo, jobTitle, place }) => ({ id, name, staffNo, jobTitle, unit: place }))}
                />
              )}
            </Field>
            {!manager && <p className="text-muted-foreground">You can leave this empty. Nobody in the unit can send a request until it has a Unit Manager.</p>}
          </>
        ) : <p>Somebody who may give roles has to choose the Unit Manager. You can go on without one.</p>)}
        {isLast && (
          <DetailsList
            rows={[
              ["Kind of unit", values.template], ["Name", values.name], ["Working days", DAYS.filter((_, index) => values.workingWeek.includes(index + 1)).join(", ")], ["Works in shifts", values.shiftBased ? "Yes" : "No"],
              ["Departments", values.departments.map(({ name }) => name).join(", ")], ["Unit Manager", <span key="manager" id={fieldId("managerId")} tabIndex={-1}>{manager?.name ?? "Nobody yet"}</span>], ["KPIs from the library", template && formatNumber(template.kpis)],
            ]}
          />
        )}
      </section>
      <div className="flex flex-wrap gap-3">
        {step > 0 && <Button variant="outline" disabled={isBusy} onClick={() => setStep(step - 1)}>Back</Button>}
        <Button type="submit" disabled={isBusy}>{isBusy ? "Adding…" : isLast ? "Add unit" : "Continue"}</Button>
      </div>
    </form>
  );
}
