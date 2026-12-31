"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { DetailsList } from "@/components/shared/details-list";
import { BoundDateField, FormDialog, LongTextField, MoneyField, SelectField, TextField, WholeNumberField } from "@/components/shared/form-parts";
import { Money } from "@/components/shared/money";
import { Button } from "@/components/ui/button";
import { messageOf, useSubmit } from "@/hooks/use-submit";
import { queries } from "@/lib/api/queries";
import type { ApprovalDetail, PricedItem, VoucherCharge, VoucherDecisionInfo } from "@/lib/api/types";
import { addCharge, askTopUp, checkIn, checkOut, removeCharge, settleVoucher } from "@/lib/api/vouchers";
import { type DateLimits, dateWithin } from "@/lib/date-limits";
import { daysBetween, todayInLagos } from "@/lib/dates";
import { formatDate, formatMoney } from "@/lib/format";
import { applyCharge } from "@/modules/vouchers/pricing";
import { BASIS_NAMES, MAX_COUNT, checkInLimits, hasPrice, isEstimate, nightsToCharge, plural, workOut } from "@/modules/vouchers/rules";

export type Voucher = ApprovalDetail & { info: VoucherDecisionInfo };
export const isVoucher = (item: ApprovalDetail): item is Voucher => item.info.kind === "voucher";
type DialogProps = { item: Voucher; onClose: () => void; onDone: (item: ApprovalDetail, message: string) => Promise<void> };

const requiredDate = (message: string, limits: DateLimits) => dateWithin(message, limits).nullable().refine(Boolean, message);
const options = { mode: "onTouched", shouldFocusError: false } as const;
const closing = (onClose: () => void) => (isOpen: boolean) => !isOpen && onClose();

export function CheckInDialog({ item, onClose, onDone }: DialogProps) {
  const limits = checkInLimits(item.dates!.start, todayInLagos());
  const schema = z.object({ on: requiredDate("Enter the date the guest arrived.", limits), roomNumbers: z.string().trim().max(60, "Shorten this to 60 characters or fewer.") });
  const form = useForm<{ on: string | null; roomNumbers: string }>({ ...options, resolver: zodResolver(schema) as never, defaultValues: { on: limits.max, roomNumbers: "" } });
  const { submit, ...state } = useSubmit(form, async ({ on, roomNumbers }) => {
    const { data } = await checkIn(item.id, { on: on!, roomNumbers });
    await onDone(data, `${item.info.guests[0]} is checked in.`);
  });
  const hasRooms = item.info.sections.some(({ id }) => id === "A");
  return (
    <FormDialog open onOpenChange={closing(onClose)} title="Check in" description={hasRooms ? `The rooms are charged now for ${plural(item.info.nights, "night")}. Nights that are not used come off at check-out.` : "This voucher has no rooms."} submitLabel="Check in" busyLabel="Checking in…" onSubmit={submit} {...state}>
      <BoundDateField form={form} name="on" label="Arrived on" {...limits} />
      {hasRooms && <TextField form={form} name="roomNumbers" label="Room numbers" optional hint="For example 11 and 12." />}
    </FormDialog>
  );
}

type ChargeValues = { itemId: string; count: number | null; times: number | null; amount: number | null };
/** What the voucher already planned for an item, so that the usual charge needs no typing. */
function plannedFor(item: PricedItem, { sections }: VoucherDecisionInfo): Partial<ChargeValues> {
  const line = sections.find(({ id }) => id === item.section)?.lines.find(({ description }) => description === item.name);
  if (!line) return {};
  if (isEstimate(item)) return { amount: line.amount };
  const [count, times] = (line.working ?? "").split(" × ").slice(1).map((part) => Number.parseInt(part.replace(/,/g, ""), 10));
  return { count: count || null, times: times || null };
}
const COUNT_LABELS = { A: "Rooms", B: "Days", C: "People", D: "Quantity", E: "Quantity" } as const;

export function ChargeDialog({ item, onClose, onDone, onTopUp }: DialogProps & { /** Opens the top-up form with the amount that is missing. */ onTopUp: (amount: number) => void }) {
  const prices = useQuery(queries.voucherPrices());
  const items = (prices.data?.data ?? []).filter((priced) => priced.active && hasPrice(priced));
  const [refused, setRefused] = useState<{ shortBy: number; values: ChargeValues } | null>(null);
  const [isPaying, setIsPaying] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const balance = item.info.balance;
  const whole = z.number().int().min(1, "Enter 1 or more.").max(MAX_COUNT, "Enter 1,000 or fewer.").nullable();
  const schema = z.object({ itemId: z.string(), count: whole, times: whole, amount: z.number().nullable() }).superRefine((values, check) => {
    const add = (path: string, message: string) => check.addIssue({ code: "custom", path: [path], message });
    const chosen = items.find(({ id }) => id === values.itemId);
    if (!chosen) return add("itemId", "Choose what to charge.");
    if (isEstimate(chosen)) {
      if (values.amount === null) add("amount", "Enter an amount.");
      else if (values.amount <= 0) add("amount", "Enter an amount above zero.");
      return;
    }
    if (values.count === null) add("count", "Enter a number.");
    if ((chosen.section === "A" || chosen.section === "C") && values.times === null) add("times", "Enter a number.");
  });
  const form = useForm<ChargeValues>({ ...options, resolver: zodResolver(schema) as never, defaultValues: { itemId: "", count: null, times: null, amount: null } });
  const values = useWatch({ control: form.control }) as ChargeValues;
  const chosen = items.find(({ id }) => id === values.itemId);
  const line = chosen && workOut(chosen, values);

  const send = async (sent: ChargeValues, paidByGuest: boolean) => {
    const { data } = await addCharge(item.id, { ...sent, paidByGuest });
    const left = isVoucher(data) ? formatMoney(data.info.balance) : "";
    await onDone(data, paidByGuest ? `${chosen!.name} is marked as paid by the guest. ${left} is still left.` : `${chosen!.name} is charged. ${left} is left.`);
  };
  const { submit, isBusy, ...state } = useSubmit(form, async (sent) => {
    const { amount } = workOut(items.find(({ id }) => id === sent.itemId)!, sent)!;
    const result = applyCharge(balance, amount);
    if (!result.accepted) {
      setRefused({ shortBy: result.shortBy, values: sent });
      return;
    }
    await send(sent, false);
  });

  if (refused) {
    const isAsked = item.info.topUps.some((topUp) => topUp.state === "waiting");
    const guestPays = async () => {
      setIsPaying(true);
      setProblem(null);
      try {
        await send(refused.values, true);
      } catch (error) {
        setProblem(messageOf(error));
        setIsPaying(false);
      }
    };
    return (
      <FormDialog
        open onOpenChange={closing(onClose)} title="Not enough left on this voucher"
        description={`${chosen!.name} costs ${formatMoney(line!.amount)}. ${formatMoney(balance)} is left, so it is ${formatMoney(refused.shortBy)} short. Nothing was charged.`}
        submitLabel="The guest pays" busyLabel="Saving…" isBusy={isPaying} problems={[]} failure={problem}
        onSubmit={(event) => { event.preventDefault(); void guestPays(); }}
      >
        <DetailsList rows={[["The guest pays", "Take the money now. It stays off the bill."], ["Ask for a top-up", isAsked ? "One is already waiting for signatures." : "All the signatories have to approve it. Add the charge after that."]]} />
        {!isAsked && <Button variant="outline" className="w-fit" disabled={isPaying} onClick={() => onTopUp(refused.shortBy)}>Ask for a top-up</Button>}
      </FormDialog>
    );
  }
  return (
    <FormDialog open onOpenChange={closing(onClose)} title="Add a charge" description={`${formatMoney(balance)} is left on this voucher.`} submitLabel="Add charge" busyLabel="Adding…" isBusy={isBusy} onSubmit={submit} {...state}>
      <SelectField
        form={form} name="itemId" label="What was used"
        options={items.map((priced) => ({ value: priced.id, label: isEstimate(priced) ? priced.name : `${priced.name}, ${BASIS_NAMES[priced.basis].toLowerCase()}` }))}
      />
      {chosen && <ChargeFields key={chosen.id} form={form} chosen={chosen} info={item.info} />}
      {line && !isEstimate(chosen!) && <p className="tabular-nums" aria-live="polite">{line.working} = <Money value={line.amount} className="font-semibold" /></p>}
    </FormDialog>
  );
}

function ChargeFields({ form, chosen, info }: { form: ReturnType<typeof useForm<ChargeValues>>; chosen: PricedItem; info: VoucherDecisionInfo }) {
  // Runs once for each item, before anything is typed.
  useState(() => queueMicrotask(() => {
    const planned = plannedFor(chosen, info);
    for (const field of ["count", "times", "amount"] as const) form.setValue(field, planned[field] ?? null);
  }));
  if (isEstimate(chosen)) return <MoneyField form={form} name="amount" label="Amount" />;
  const isTimed = chosen.section === "A" || chosen.section === "C";
  return (
    <div className="grid grid-cols-2 items-start gap-3">
      <WholeNumberField form={form} name="count" label={chosen.basis === "per_person" ? "People" : COUNT_LABELS[chosen.section]} />
      {isTimed && <WholeNumberField form={form} name="times" label={chosen.section === "A" ? "Nights" : "Days"} />}
    </div>
  );
}

const reasonOf = (missing: string, max: number) => z.string().trim().min(1, missing).max(max, `Shorten the reason to ${max} characters or fewer.`);

export function TopUpDialog({ item, amount, onClose, onDone }: DialogProps & { amount: number | null }) {
  const schema = z.object({ amount: z.number({ error: "Enter the extra amount." }).positive("Enter an amount above zero."), reason: reasonOf("Write why more is needed.", 500) });
  const form = useForm<{ amount: number | null; reason: string }>({ ...options, resolver: zodResolver(schema) as never, defaultValues: { amount, reason: "" } });
  const { submit, ...state } = useSubmit(form, async (values) => {
    const { data } = await askTopUp(item.id, { amount: values.amount!, reason: values.reason });
    await onDone(data, `The top-up of ${formatMoney(values.amount!)} is with ${data.steps.find((step) => step.state === "current")?.person?.name}.`);
  });
  return (
    <FormDialog open onOpenChange={closing(onClose)} title="Ask for a top-up" description="Every signatory has to approve the extra amount. The guest can stay meanwhile." submitLabel="Ask for a top-up" busyLabel="Sending…" onSubmit={submit} {...state}>
      <MoneyField form={form} name="amount" label="Extra amount" />
      <LongTextField form={form} name="reason" label="Why is more needed?" hint="The signatories read this." />
    </FormDialog>
  );
}

export function RemoveChargeDialog({ item, charge, onClose, onDone }: DialogProps & { charge: VoucherCharge }) {
  const form = useForm<{ reason: string }>({ ...options, resolver: zodResolver(z.object({ reason: reasonOf("Write why this charge is wrong.", 300) })) as never, defaultValues: { reason: "" } });
  const { submit, ...state } = useSubmit(form, async ({ reason }) => {
    const { data } = await removeCharge(item.id, charge.id, reason);
    await onDone(data, `${charge.description}, ${formatMoney(charge.amount)}, is removed.`);
  });
  return (
    <FormDialog open onOpenChange={closing(onClose)} title={`Remove ${charge.description}?`} description={`${formatMoney(charge.amount)}. It stays in the list as removed, with your reason.`} submitLabel="Remove charge" busyLabel="Removing…" onSubmit={submit} {...state}>
      <LongTextField form={form} name="reason" label="Reason" />
    </FormDialog>
  );
}

export function CheckOutDialog({ item, onClose, onDone }: DialogProps) {
  const { stay, charges, charged, nights, topUps } = item.info;
  const limits = { min: stay!.checkedInOn, max: todayInLagos() };
  const form = useForm<{ on: string | null }>({ ...options, resolver: zodResolver(z.object({ on: requiredDate("Enter the date the guest left.", limits) })) as never, defaultValues: { on: limits.max } });
  const on = useWatch({ control: form.control, name: "on" });
  const { submit, ...state } = useSubmit(form, async (values) => {
    const { data } = await checkOut(item.id, values.on!);
    const bill = isVoucher(data) ? data.info.charged : 0;
    await onDone(data, bill > 0 ? `Checked out. The bill of ${formatMoney(bill)} is with Group Finance.` : "Checked out. There is nothing to pay.");
  });
  const isKnown = on !== null && on >= limits.min && on <= limits.max;
  const used = isKnown ? nightsToCharge(limits.min, on, nights) : nights;
  const rooms = charges.filter(({ isRoom, removed }) => isRoom && !removed).reduce((sum, { amount }) => sum + amount, 0);
  const roomsUsed = nights > 0 ? (rooms / nights) * used : 0;
  const extra = isKnown ? daysBetween(limits.min, on) - nights : 0;
  return (
    <FormDialog open onOpenChange={closing(onClose)} title="Check out" description="Add every charge first. Nothing can be charged after check-out." submitLabel="Check out" busyLabel="Checking out…" onSubmit={submit} {...state}>
      <BoundDateField form={form} name="on" label="Left on" {...limits} />
      <DetailsList rows={[
        ["Rooms", rooms > 0 && `${formatMoney(roomsUsed)}, ${plural(used, "night")}`],
        ["Everything else", formatMoney(charged - rooms)],
        ["Bill", <strong key="bill">{formatMoney(charged - rooms + roomsUsed)}</strong>],
        ["Payer", item.info.payer],
      ]} />
      {extra > 0 && rooms > 0 && <p className="rounded-lg bg-warning p-3 text-warning-foreground">The guest stayed {plural(extra, "night")} longer than approved. Go back and add a room charge for that first.</p>}
      {topUps.some(({ state: topUpState }) => topUpState === "waiting") && <p className="rounded-lg bg-warning p-3 text-warning-foreground">A top-up is still waiting for signatures. Checking out withdraws it.</p>}
    </FormDialog>
  );
}

export function SettleDialog({ item, onClose, onDone }: DialogProps) {
  const { charged, stay, payer } = item.info;
  const limits = { min: stay!.checkedOutOn!, max: todayInLagos() };
  const schema = z.object({
    amount: z.number({ error: "Enter the amount paid." }).refine((amount) => amount === charged, `Enter the full bill, ${formatMoney(charged)}.`),
    on: requiredDate("Enter the date of the payment.", limits),
    reference: z.string().trim().min(1, "Enter the payment reference.").max(100, "Shorten the reference to 100 characters or fewer."),
  });
  const form = useForm<{ amount: number | null; on: string | null; reference: string }>({ ...options, resolver: zodResolver(schema) as never, defaultValues: { amount: null, on: null, reference: "" } });
  const { submit, ...state } = useSubmit(form, async (values) => {
    const { data } = await settleVoucher(item.id, { amount: values.amount!, on: values.on!, reference: values.reference });
    await onDone(data, `Guest voucher ${item.id} is settled.`);
  });
  return (
    <FormDialog open onOpenChange={closing(onClose)} title="Record payment" description={`The bill is ${formatMoney(charged)}, for ${payer}. Recording the payment closes the voucher and cannot be undone. BIG-EMS does not move money.`} submitLabel="Record payment" busyLabel="Saving…" onSubmit={submit} {...state}>
      <MoneyField form={form} name="amount" label="Amount paid" />
      <BoundDateField form={form} name="on" label="Date paid" {...limits} hint={`From check-out on ${formatDate(limits.min)}, up to today.`} />
      <TextField form={form} name="reference" label="Payment reference" />
    </FormDialog>
  );
}
