"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { Field } from "@/components/shared/field";
import { FormProblems, MoneyField, SelectField, WholeNumberField } from "@/components/shared/form-parts";
import { OrgPicker } from "@/components/shared/org-picker";
import { PersonPicker } from "@/components/shared/person-picker";
import { SectionCard } from "@/components/shared/section-card";
import { useSession } from "@/components/shell/session-context";
import { Button } from "@/components/ui/button";
import { fieldId, messageOf } from "@/hooks/use-submit";
import { listAccounts, testRule } from "@/lib/api/admin";
import type { ApprovalModule, ApprovalPreview, OrgNode, PersonChoice, RuleBook } from "@/lib/api/types";
import { formatNumber } from "@/lib/format";

/** Under one name, so that its fields never share an id with those of the rule dialog. */
type Values = { test: { module: ApprovalModule; org_node_id: string; requestType: string; itemCategory: string; amount: number | null; days: number | null } };
const schema = z.object({ test: z.object({ module: z.string(), org_node_id: z.string().min(1, "Choose a unit or department."), requestType: z.string(), itemCategory: z.string(), amount: z.number().nullable(), days: z.number().nullable() })
  .refine(({ module: kind, amount }) => kind !== "requisition" || amount !== null, { path: ["amount"], message: "Enter an amount.", when: () => true }) });
const everywhere = () => true;

/** Shows who would approve a request, without sending anything. */
export function TestRequest({ book, nodes }: { book: RuleBook; nodes: OrgNode[] }) {
  const { can } = useSession();
  const form = useForm<Values>({ resolver: zodResolver(schema) as never, mode: "onTouched", shouldFocusError: false, defaultValues: { test: { module: "requisition", org_node_id: "", requestType: "", itemCategory: "", amount: null, days: null } } });
  const kind = useWatch({ control: form.control, name: "test.module" });
  const [person, setPerson] = useState<PersonChoice | null>(null);
  const [state, setState] = useState<{ isBusy: boolean; route: ApprovalPreview | null; failure: string | null }>({ isBusy: false, route: null, failure: null });
  const showRoute = form.handleSubmit(async ({ test: values }) => {
    setState({ isBusy: true, route: null, failure: null });
    try {
      const { data } = await testRule({
        module: values.module, org_node_id: values.org_node_id, requestType: values.requestType || undefined, itemCategory: values.module === "requisition" ? values.itemCategory || undefined : undefined, amount: values.module === "requisition" ? values.amount! : undefined,
        days: values.module === "leave" ? (values.days ?? 1) : undefined, requesterId: person?.id,
      });
      setState({ isBusy: false, route: data, failure: null });
    } catch (error) {
      setState({ isBusy: false, route: null, failure: messageOf(error) });
    }
  }, () => document.querySelector<HTMLElement>("form[aria-label='Test a request'] [aria-invalid=true]")?.focus());
  const types = book.requestTypes[kind];
  return (
    <SectionCard title="Test a request">
      <form noValidate onSubmit={showRoute} aria-label="Test a request" className="flex flex-col gap-4">
        <p className="text-muted-foreground">See who would approve it. Nothing is sent.</p>
        <FormProblems problems={[]} failure={state.failure} />
        <SelectField form={form} name="test.module" label="Type of request" options={[{ value: "leave", label: "Leave request" }, { value: "requisition", label: "Requisition" }, { value: "voucher", label: "Guest voucher" }]} />
        {types.length > 0 && <SelectField key={kind} form={form} name="test.requestType" label={kind === "leave" ? "Type of leave" : "What is needed"} optional placeholder="Any" options={types.map(({ id, name }) => ({ value: id, label: name }))} />}
        {kind === "requisition" && <SelectField form={form} name="test.itemCategory" label="Category" optional placeholder="Any" options={book.itemCategories.map(({ id, name }) => ({ value: id, label: name }))} />}
        <Controller
          control={form.control} name="test.org_node_id"
          render={({ field, fieldState }) => <Field id={fieldId("test.org_node_id")} label="From" error={fieldState.error?.message}>{(control) => <OrgPicker control={control} nodes={nodes} isInScope={everywhere} value={field.value || null} onChange={(id) => field.onChange(id ?? "")} />}</Field>}
        />
        {kind === "requisition" && <MoneyField form={form} name="test.amount" label="Amount" />}
        {kind === "leave" && <WholeNumberField form={form} name="test.days" label="Working days" optional />}
        {can("admin.users.view") && (
          <Field label="Sent by" optional hint="Leave it empty to test it as yourself.">
            {(control) => <PersonPicker control={control} source="accounts" value={person} onChange={setPerson} search={async (search, signal) => (await listAccounts({ search, perPage: 10 }, { signal })).data.map(({ id, name, staffNo, jobTitle, place }) => ({ id, name, staffNo, jobTitle, unit: place }))} />}
          </Field>
        )}
        <Button type="submit" variant="outline" disabled={state.isBusy} className="w-fit">{state.isBusy ? "Testing…" : "Show the route"}</Button>
      </form>
      <div role="status" className="mt-4 empty:hidden">
        {state.route && (
          <div className="flex flex-col gap-2 border-t pt-4">
            <h3 className="font-medium">It goes to</h3>
            <ol className="flex flex-col gap-2">
              {state.route.steps.map((step) => (
                <li key={step.sequence} className="flex gap-2">
                  <span aria-hidden className="w-5 shrink-0 text-muted-foreground tabular-nums">{step.sequence}.</span>
                  <span className="min-w-0"><span className={step.state === "skipped" ? "text-muted-foreground line-through" : "font-medium"}>{step.label}</span>{step.person && step.state !== "skipped" && <>, {step.person.name}</>}<span className="type-small block text-muted-foreground">{step.reason ?? `Within ${formatNumber(step.deadlineHours)} hours`}</span></span>
                </li>
              ))}
            </ol>
            {state.route.problem && <p className="text-destructive">{state.route.problem}</p>}
          </div>
        )}
      </div>
    </SectionCard>
  );
}
