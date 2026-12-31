"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import type { DataColumn } from "@/components/shared/data-table";
import { DetailsList } from "@/components/shared/details-list";
import { FormDialog, LongTextField, MoneyField, SelectField, TextField } from "@/components/shared/form-parts";
import { FilterRow, UnitFilter, usePlaces } from "@/components/shared/list-filters";
import { Money } from "@/components/shared/money";
import { Notice, SampleTag } from "@/components/shared/notice";
import { PageHeader } from "@/components/shared/page-header";
import { Timeline } from "@/components/shared/timeline";
import { UnitTable } from "@/components/shared/unit-table";
import { useSession } from "@/components/shell/session-context";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useListParams } from "@/hooks/use-list-params";
import { useSubmit } from "@/hooks/use-submit";
import { queries, readUnit } from "@/lib/api/queries";
import { addSpendingLimit, changeSpendingLimit, listSpendingLimits } from "@/lib/api/requisitions";
import type { SpendingLimit } from "@/lib/api/types";
import { formatMoney } from "@/lib/format";

const COLUMNS: DataColumn<SpendingLimit>[] = [
  { id: "line", header: "Budget line", cell: (limit) => limit.budgetLine },
  { id: "unit", header: "Unit", cell: (limit) => limit.unit.name },
  { id: "amount", header: "Limit", align: "right", cell: (limit) => <Money value={limit.amount} /> },
  { id: "used", header: "Used", align: "right", cell: (limit) => <Money value={limit.used} /> },
  { id: "remaining", header: "Left", align: "right", cell: (limit) => <Money value={limit.remaining} /> },
  { id: "pending", header: "Waiting for approval", align: "right", cell: (limit) => <Money value={limit.pending} /> },
  { id: "sample", header: "Set by", cell: (limit) => limit.history[0]?.by ?? <SampleTag /> },
];

export function SpendingLimitsScreen() {
  const { can, unitId } = useSession();
  const { params, page, update, addressOf } = useListParams();
  const orgNodeId = readUnit(params, unitId);
  const limits = useQuery({ ...queries.spendingLimits({ orgNodeId, page }), placeholderData: keepPreviousData });
  const [isAdding, setIsAdding] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const rows = limits.data?.data;
  // The open limit lives in the address, like every other record.
  const open = rows?.find((limit) => limit.id === params.get("limit"));
  const close = () => {
    setIsAdding(false);
    if (params.has("limit")) update({ limit: null, page: page > 1 ? page : null });
  };
  const done = (text: string) => {
    close();
    setMessage(text);
    void queryClient.invalidateQueries({ queryKey: ["requisitions"] });
    void queryClient.invalidateQueries({ queryKey: ["approvals"] });
  };
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Spending limits"
        description="What each unit can spend on a budget line. An approved requisition is taken off at once."
        primaryAction={can("requisition.limits.create") && <Button onClick={() => setIsAdding(true)}>Add a limit</Button>}
      />
      {message && <Notice tone="success" takesFocus>{message}</Notice>}
      <FilterRow><UnitFilter permission="requisition.limits.view" value={orgNodeId} onChange={(unit) => update({ unit })} /></FilterRow>
      {rows?.some((limit) => limit.sample) && <p className="flex flex-wrap items-center gap-2 text-muted-foreground"><SampleTag /> These limits are samples until Group Finance sets the real ones.</p>}
      <UnitTable
        permission="requisition.limits.view" label="Spending limits" columns={COLUMNS} query={limits} rowId={(limit) => limit.id} rowHref={(limit) => addressOf({ limit: limit.id, page: page > 1 ? page : null })} orgNodeId={orgNodeId} empty="No spending limit is set yet."
        exportAs={{
          file: "spending-limits", headers: ["Budget line", "Unit", "Limit (naira)", "Used (naira)", "Left (naira)", "Waiting for approval (naira)"], load: (next) => listSpendingLimits({ orgNodeId, page: next, perPage: 100 }),
          row: (limit) => [limit.budgetLine, limit.unit.name, limit.amount / 100, limit.used / 100, limit.remaining / 100, limit.pending / 100],
        }}
      />
      {isAdding && <AddDialog budgetLines={limits.data?.meta.budgetLines ?? []} unitId={orgNodeId} onClose={close} onDone={done} />}
      {open && (can("requisition.limits.edit") ? <ChangeDialog key={open.id} limit={open} onClose={close} onDone={done} /> : <ViewDialog limit={open} onClose={close} />)}
    </div>
  );
}

const Figures = ({ limit }: { limit: SpendingLimit }) => (
  <DetailsList rows={[["Limit", formatMoney(limit.amount)], ["Used", formatMoney(limit.used)], ["Left", formatMoney(limit.remaining)], ["Waiting for approval", formatMoney(limit.pending)]]} />
);
const History = ({ limit }: { limit: SpendingLimit }) =>
  limit.history.length === 0 ? (
    <p className="flex flex-wrap items-center gap-2 text-muted-foreground"><SampleTag /> Nobody has changed this limit yet.</p>
  ) : (
    <div className="flex flex-col gap-3">
      <h3 className="font-medium">Changes</h3>
      <Timeline events={limit.history.map((change) => ({ id: change.at, title: change.from === null ? `Set to ${formatMoney(change.to)}` : `${formatMoney(change.from)} to ${formatMoney(change.to)}`, person: change.by, at: change.at, detail: <p className="break-words">{change.reason}</p> }))} />
    </div>
  );

function ViewDialog({ limit, onClose }: { limit: SpendingLimit; onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent showCloseButton={false}>
        <DialogHeader><DialogTitle>{limit.unit.name}: {limit.budgetLine}</DialogTitle></DialogHeader>
        <Figures limit={limit} />
        <History limit={limit} />
        <DialogFooter><Button variant="outline" onClick={onClose}>Close</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const reason = z.string().trim().min(1, "Write why the limit is set or changed.").max(500, "Shorten the reason to 500 characters or fewer.");
const amountFrom = (used: number) =>
  z.number({ error: "Enter the limit." }).refine((amount) => amount >= used, used > 0 ? `${formatMoney(used)} is already used. Enter that amount or more.` : "Enter an amount of zero or more.");

type DialogProps = { onClose: () => void; onDone: (message: string) => void };

function ChangeDialog({ limit, onClose, onDone }: DialogProps & { limit: SpendingLimit }) {
  const name = `${limit.unit.name}: ${limit.budgetLine}`;
  const form = useForm<{ amount: number | null; reason: string }>({
    resolver: zodResolver(z.object({ amount: amountFrom(limit.used), reason })) as never, mode: "onTouched", shouldFocusError: false, defaultValues: { amount: limit.amount, reason: "" },
  });
  const { submit, ...state } = useSubmit(form, async (values) => {
    const { data } = await changeSpendingLimit(limit.id, { amount: values.amount!, reason: values.reason });
    onDone(`The limit for ${name} is now ${formatMoney(data.amount)}, with ${formatMoney(data.remaining)} left.`);
  });
  return (
    <FormDialog open onOpenChange={(isOpen) => !isOpen && onClose()} title={name} description="A new limit applies at once to every requisition that is not yet approved." submitLabel="Save limit" busyLabel="Saving…" onSubmit={submit} {...state}>
      <Figures limit={limit} />
      <MoneyField form={form} name="amount" label="New limit" />
      <LongTextField form={form} name="reason" label="Reason" />
      <History limit={limit} />
    </FormDialog>
  );
}

const NEW_LINE = "new";
type AddValues = { org_node_id: string; choice: string; budgetLine: string; amount: number | null; reason: string };
const addSchema = z
  .object({ org_node_id: z.string().min(1, "Choose a unit."), choice: z.string().min(1, "Choose a budget line."), budgetLine: z.string().trim().max(60, "Shorten the name to 60 characters or fewer."), amount: amountFrom(0), reason })
  .refine(({ choice, budgetLine }) => choice !== NEW_LINE || budgetLine !== "", { path: ["budgetLine"], message: "Enter the name of the budget line.", when: () => true });

function AddDialog({ budgetLines, unitId, onClose, onDone }: DialogProps & { budgetLines: string[]; unitId: string | undefined }) {
  const { units } = usePlaces("requisition.limits.create");
  const form = useForm<AddValues>({ resolver: zodResolver(addSchema) as never, mode: "onTouched", shouldFocusError: false, defaultValues: { org_node_id: unitId ?? "", choice: "", budgetLine: "", amount: null, reason: "" } });
  const choice = useWatch({ control: form.control, name: "choice" });
  const { submit, ...state } = useSubmit(form, async (values) => {
    const { data } = await addSpendingLimit({ org_node_id: values.org_node_id, budgetLine: values.choice === NEW_LINE ? values.budgetLine : values.choice, amount: values.amount!, reason: values.reason });
    onDone(`${data.unit.name} can now spend ${formatMoney(data.amount)} on ${data.budgetLine}.`);
  });
  return (
    <FormDialog open onOpenChange={(isOpen) => !isOpen && onClose()} title="Add a spending limit" description="People in the unit can then choose this budget line on a requisition." submitLabel="Add limit" busyLabel="Adding…" onSubmit={submit} {...state}>
      <SelectField form={form} name="org_node_id" label="Unit" options={units.map(({ id, name }) => ({ value: id, label: name }))} />
      <SelectField form={form} name="choice" label="Budget line" options={[...budgetLines.map((name) => ({ value: name, label: name })), { value: NEW_LINE, label: "New budget line" }]} />
      {choice === NEW_LINE && <TextField form={form} name="budgetLine" label="Name of the budget line" />}
      <MoneyField form={form} name="amount" label="Limit" />
      <LongTextField form={form} name="reason" label="Reason" />
    </FormDialog>
  );
}
