"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { PlusIcon, Trash2Icon } from "lucide-react";
import { Controller, useFieldArray, useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { Field } from "@/components/shared/field";
import { FormDialog, MoneyField, SelectField, WholeNumberField } from "@/components/shared/form-parts";
import { OrgPicker } from "@/components/shared/org-picker";
import { RadioOption } from "@/components/shared/radio-option";
import { Button } from "@/components/ui/button";
import { fieldId, useSubmit } from "@/hooks/use-submit";
import { addRule, changeRule } from "@/lib/api/admin";
import type { ApprovalModule, ApprovalRule, OrgNode, RuleBook, RuleInput } from "@/lib/api/types";
import { formatMoney } from "@/lib/format";

type Values = { module: ApprovalModule; org_node_id: string; requestType: string; itemCategory: string; minAmount: number | null; maxAmount: number | null; maxDays: number | null; steps: { role: string; deadlineHours: number | null }[] };
const schema = z.object({
  module: z.string(), org_node_id: z.string(), requestType: z.string(), itemCategory: z.string(), minAmount: z.number().nullable(), maxAmount: z.number().nullable(), maxDays: z.number().min(1, "Enter 1 or more.").nullable(),
  steps: z.array(z.object({ role: z.string().min(1, "Choose who approves."), deadlineHours: z.number({ error: "Enter the hours." }).min(1, "Enter 1 or more.").max(720, "Enter 720 or less.") })).superRefine((steps, check) => {
    steps.forEach(({ role }, index) => {
      if (role && steps.findIndex((other) => other.role === role) < index) check.addIssue({ code: "custom", path: [index, "role"], message: "This role approves already. Choose another one." });
    });
  }),
}).superRefine(({ minAmount, maxAmount }, check) => {
  if (maxAmount !== null && maxAmount < (minAmount ?? 0)) check.addIssue({ code: "custom", path: ["maxAmount"], message: `Enter ${formatMoney(minAmount ?? 0)} or more.` });
});
const MODULES: { value: ApprovalModule; label: string }[] = [{ value: "leave", label: "Leave request" }, { value: "requisition", label: "Requisition" }, { value: "voucher", label: "Guest voucher" }];
const everywhere = () => true;

/** The sentence of a rule, one control for each part an admin can choose. */
export function RuleDialog({ rule, startWith, book, nodes, onClose, onDone }: { rule: ApprovalRule | null; startWith: ApprovalModule; book: RuleBook; nodes: OrgNode[]; onClose: () => void; onDone: (text: string) => void }) {
  const form = useForm<Values>({
    resolver: zodResolver(schema) as never, mode: "onTouched", shouldFocusError: false,
    defaultValues: {
      module: rule?.module ?? startWith, org_node_id: rule?.org_node_id ?? "", requestType: rule?.requestType ?? "", itemCategory: rule?.itemCategory ?? "", minAmount: rule?.minAmount ?? null, maxAmount: rule?.maxAmount ?? null, maxDays: rule?.maxDays ?? null,
      steps: rule?.steps.map(({ role, deadlineHours }) => ({ role, deadlineHours })) ?? [{ role: "", deadlineHours: 48 }],
    },
  });
  const module_ = useWatch({ control: form.control, name: "module" });
  const steps = useFieldArray({ control: form.control, name: "steps" });
  const roles = book.roles[module_].map(({ id, name, hasPeople }) => ({ value: id, label: hasPeople ? name : `${name} (nobody holds it)` }));
  const types = book.requestTypes[module_].map(({ id, name }) => ({ value: id, label: name }));
  const { submit, ...state } = useSubmit(form, async (values) => {
    const input: RuleInput = {
      module: values.module, org_node_id: values.org_node_id || null, requestType: values.requestType || null, itemCategory: values.itemCategory || null, minAmount: values.minAmount, maxAmount: values.maxAmount, maxDays: values.maxDays,
      steps: values.steps.map((step) => ({ role: step.role, label: "", deadlineHours: step.deadlineHours! })),
    };
    const { data } = await (rule ? changeRule(rule.id, input) : addRule(input));
    onDone(`The rule is ${rule ? "changed" : "added"}. It counts for requests sent from now on.${data.warnings.length > 0 ? " There are warnings below." : ""}`);
  });
  return (
    <FormDialog open onOpenChange={(isOpen) => !isOpen && onClose()} title={rule ? "Change this rule" : "Add a rule"} description="Read it from top to bottom as one sentence." submitLabel={rule ? "Save rule" : "Add rule"} busyLabel="Saving…" onSubmit={submit} {...state}>
      {rule ? <p><span className="font-medium">When a </span>{MODULES.find(({ value }) => value === module_)!.label.toLowerCase()}</p> : (
        <Controller
          control={form.control} name="module"
          render={({ field }) => (
            <fieldset>
              <legend className="mb-1.5 font-medium">When a</legend>
              <div className="divide-y overflow-hidden rounded-lg border">
                {MODULES.map(({ value, label }) => (
                  <RadioOption
                    key={value} name="module" isChosen={field.value === value}
                    onChoose={() => {
                      field.onChange(value);
                      // What belongs to the other kind of request has no meaning here.
                      form.reset({ ...form.getValues(), module: value, requestType: "", itemCategory: "", minAmount: null, maxAmount: null, maxDays: null, steps: [{ role: "", deadlineHours: 48 }] });
                    }}
                  >{label}</RadioOption>
                ))}
              </div>
            </fieldset>
          )}
        />
      )}
      {types.length > 0 && <SelectField form={form} name="requestType" label="of this type" optional placeholder="Any type" options={types} />}
      {module_ === "requisition" && <SelectField form={form} name="itemCategory" label="with items from" optional placeholder="Any category" options={book.itemCategories.map(({ id, name }) => ({ value: id, label: name }))} />}
      <Controller
        control={form.control} name="org_node_id"
        render={({ field, fieldState }) => (
          <Field id={fieldId("org_node_id")} label="from" optional hint="Leave it empty for any unit." error={fieldState.error?.message}>{(control) => <OrgPicker control={control} nodes={nodes} isInScope={everywhere} value={field.value || null} onChange={(id) => field.onChange(id ?? "")} />}</Field>
        )}
      />
      {module_ === "requisition" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <MoneyField form={form} name="minAmount" label="is between" optional hint="Empty means zero." onChanged={() => void (form.formState.errors.maxAmount && form.trigger("maxAmount"))} />
          <MoneyField form={form} name="maxAmount" label="and" optional hint="Empty means no limit." />
        </div>
      )}
      {module_ === "leave" && <WholeNumberField form={form} name="maxDays" label="for this many days or fewer" optional hint="Empty means any number of days." />}
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1.5 font-medium">it goes to</legend>
        <p id={fieldId("steps")} tabIndex={-1} className="sr-only">Approvers, in order</p>
        {steps.fields.map((step, index) => (
          <div key={step.id} className="flex items-start gap-2 rounded-lg border p-3">
            <div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-[minmax(0,1fr)_8rem]">
              <SelectField form={form} name={`steps.${index}.role`} label={index === 0 ? "First" : `Then, step ${index + 1}`} placeholder="Choose a role" options={roles} />
              <WholeNumberField form={form} name={`steps.${index}.deadlineHours`} label="Within hours" />
            </div>
            {steps.fields.length > 1 && <Button variant="ghost" size="icon" className="mt-7" aria-label={`Remove step ${index + 1}`} onClick={() => steps.remove(index)}><Trash2Icon aria-hidden /></Button>}
          </div>
        ))}
        {form.formState.errors.steps?.message && <p role="alert" className="type-small text-destructive">{form.formState.errors.steps.message}</p>}
        {steps.fields.length < 8 && <Button variant="outline" className="w-fit" onClick={() => steps.append({ role: "", deadlineHours: 48 })}><PlusIcon aria-hidden />Add a step</Button>}
      </fieldset>
    </FormDialog>
  );
}
