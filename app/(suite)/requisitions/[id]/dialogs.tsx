"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";
import { Field } from "@/components/shared/field";
import { BoundDateField, FormDialog, LongTextField, TextField } from "@/components/shared/form-parts";
import { QuantityInput } from "@/components/shared/line-items-editor";
import { fieldId, useSubmit } from "@/hooks/use-submit";
import { recordSupply, releaseAdvance, reviewRetirement } from "@/lib/api/requisitions";
import type { ApprovalDetail, RequisitionDecisionInfo } from "@/lib/api/types";
import { type DateLimits, dateWithin } from "@/lib/date-limits";
import { todayInLagos } from "@/lib/dates";
import { formatMoney, formatNumber } from "@/lib/format";
import { balanceText, spentOf } from "@/modules/requisitions/rules";
import { AdvanceSums } from "./cards";

export type Requisition = ApprovalDetail & { info: RequisitionDecisionInfo };
type DialogProps = { item: Requisition; onClose: () => void; onDone: (item: ApprovalDetail, message: string) => Promise<void> };

/** From the day the last approver signed, up to today. */
function sinceApproval(item: Requisition): { min: string; max: string } {
  const signed = item.steps.map((step) => step.actedAt ?? "").sort().at(-1);
  return { min: todayInLagos(new Date(signed || item.submittedAt)), max: todayInLagos() };
}
const requiredDate = (message: string, limits: DateLimits) => dateWithin(message, limits).nullable().refine(Boolean, message);
const note = z.string().trim().max(500, "Shorten the note to 500 characters or fewer.");

const balanceOf = (line: RequisitionDecisionInfo["lines"][number]) => Math.round((line.quantity - line.supplied) * 1000) / 1000;

type SupplyValues = { date: string | null; note: string; lines: { quantity: number | null }[] };

export function SupplyDialog({ item, onClose, onDone }: DialogProps) {
  const open = item.info.lines.filter((line) => balanceOf(line) > 0);
  const limits = sinceApproval(item);
  const schema = z.object({
    date: requiredDate("Enter the date the items were supplied.", limits),
    note,
    lines: z.array(z.object({ quantity: z.number().nullable() })).superRefine((lines, check) => {
      lines.forEach(({ quantity }, index) => {
        const balance = balanceOf(open[index]);
        if (quantity !== null && quantity > balance) check.addIssue({ code: "custom", path: [index, "quantity"], message: `Only ${formatNumber(balance)} left to supply.` });
      });
      if (!lines.some(({ quantity }) => quantity)) check.addIssue({ code: "custom", path: [0, "quantity"], message: "Enter a quantity for at least one line." });
    }),
  });
  const form = useForm<SupplyValues>({
    resolver: zodResolver(schema) as never, mode: "onTouched", shouldFocusError: false,
    defaultValues: { date: limits.max, note: "", lines: open.map((line) => ({ quantity: balanceOf(line) })) },
  });
  const { submit, ...state } = useSubmit(form, async (values) => {
    const lines = values.lines.map(({ quantity }, index) => ({ lineId: open[index].id, quantity: quantity ?? 0 }));
    const { data } = await recordSupply(item.id, { date: values.date!, note: values.note, lines });
    await onDone(data, data.status === "fulfilled" ? "Everything on this requisition has been supplied." : "The supply is recorded. The rest is still to come.");
  });
  return (
    <FormDialog open onOpenChange={(isOpen) => !isOpen && onClose()} title="Record supply" description={`Enter what ${item.requester.name} received. Lower a quantity if only part of it arrived.`} submitLabel="Record supply" busyLabel="Recording…" onSubmit={submit} {...state}>
      {open.map((line, index) => (
        <Controller
          key={line.id}
          control={form.control}
          name={`lines.${index}.quantity`}
          render={({ field, fieldState }) => (
            <Field id={fieldId(field.name)} label={line.description} hint={`Left to supply: ${formatNumber(balanceOf(line))} (${line.unitOfMeasure})`} error={fieldState.error?.message}>
              {(control) => <QuantityInput control={control} value={field.value} onChange={field.onChange} onBlur={field.onBlur} />}
            </Field>
          )}
        />
      ))}
      <BoundDateField form={form} name="date" label="Date supplied" {...limits} />
      <LongTextField form={form} name="note" label="Note" optional />
    </FormDialog>
  );
}

export function ReleaseDialog({ item, onClose, onDone }: DialogProps) {
  const limits = sinceApproval(item);
  const schema = z.object({ on: requiredDate("Enter the date the money was released.", limits), reference: z.string().trim().max(100, "Shorten the reference to 100 characters or fewer.") });
  const form = useForm<{ on: string | null; reference: string }>({ resolver: zodResolver(schema) as never, mode: "onTouched", shouldFocusError: false, defaultValues: { on: limits.max, reference: "" } });
  const { submit, ...state } = useSubmit(form, async ({ on, reference }) => {
    const { data } = await releaseAdvance(item.id, { on: on!, reference });
    await onDone(data, `${formatMoney(item.amount ?? 0)} is marked as released to ${item.requester.name}.`);
  });
  return (
    <FormDialog open onOpenChange={(isOpen) => !isOpen && onClose()} title="Mark as released" description={`Pay ${formatMoney(item.amount ?? 0)} to ${item.requester.name} first. BIG-EMS records the payment. It does not send money.`} submitLabel="Mark as released" busyLabel="Saving…" onSubmit={submit} {...state}>
      <BoundDateField form={form} name="on" label="Date released" {...limits} />
      <TextField form={form} name="reference" label="Payment reference" optional />
    </FormDialog>
  );
}

export function AcceptDialog({ item, onClose, onDone }: DialogProps) {
  const spent = spentOf(item.info.advance!.retirement!.receipts);
  const { amount, label } = balanceText(item.amount ?? 0, spent);
  const form = useForm({ defaultValues: {} });
  const { submit, ...state } = useSubmit(form, async () => {
    const { data } = await reviewRetirement(item.id, { action: "accept", comment: "" });
    await onDone(data, "The receipts are accepted. The advance is retired.");
  });
  const settle = amount === 0 ? "Nothing is left to settle." : label === "Balance to return" ? `Collect ${formatMoney(amount)} from ${item.requester.name} first.` : `Pay ${formatMoney(amount)} to ${item.requester.name} first.`;
  return (
    <FormDialog open onOpenChange={(isOpen) => !isOpen && onClose()} title="Accept these receipts?" description={`${settle} Accepting retires the advance and cannot be undone.`} submitLabel="Accept receipts" busyLabel="Accepting…" onSubmit={submit} {...state}>
      <AdvanceSums advance={item.amount ?? 0} spent={spent} />
    </FormDialog>
  );
}

const returnSchema = z.object({ comment: z.string().trim().min(1, "Write a comment that says what needs to change.").max(1000, "Shorten the comment to 1,000 characters or fewer.") });
export function ReturnDialog({ item, onClose, onDone }: DialogProps) {
  const form = useForm<{ comment: string }>({ resolver: zodResolver(returnSchema) as never, mode: "onTouched", shouldFocusError: false, defaultValues: { comment: "" } });
  const { submit, ...state } = useSubmit(form, async ({ comment }) => {
    const { data } = await reviewRetirement(item.id, { action: "return", comment });
    await onDone(data, `The receipts are back with ${item.requester.name}.`);
  });
  return (
    <FormDialog open onOpenChange={(isOpen) => !isOpen && onClose()} title="Return these receipts?" description={`${item.requester.name} can change them and send them again.`} submitLabel="Return receipts" busyLabel="Returning…" onSubmit={submit} {...state}>
      <LongTextField form={form} name="comment" label="Comment" hint="Say what needs to change." />
    </FormDialog>
  );
}
