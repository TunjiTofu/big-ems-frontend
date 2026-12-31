"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DetailsList } from "@/components/shared/details-list";
import { BoundDateField, FormDialog, MoneyField, SelectField, TextField } from "@/components/shared/form-parts";
import { Money } from "@/components/shared/money";
import { Notice } from "@/components/shared/notice";
import { PageHeader } from "@/components/shared/page-header";
import { QueryView } from "@/components/shared/query-view";
import { SectionCard } from "@/components/shared/section-card";
import { TableSkeleton } from "@/components/shared/states";
import { Timeline } from "@/components/shared/timeline";
import { useSession } from "@/components/shell/session-context";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useListParams } from "@/hooks/use-list-params";
import { useSubmit } from "@/hooks/use-submit";
import { queries } from "@/lib/api/queries";
import type { PriceBasis, PriceSection, PricedItem } from "@/lib/api/types";
import { addVoucherItem, changeVoucherItem, changeVoucherPrice } from "@/lib/api/vouchers";
import { dateWithin } from "@/lib/date-limits";
import { todayInLagos } from "@/lib/dates";
import { formatDate, formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import { BASES, BASIS_NAMES, SECTION_IDS, SECTION_NAMES, isEstimate } from "@/modules/vouchers/rules";

const OLD_PRICES = "Vouchers already submitted keep their old price.";
type Mode = "view" | "price" | "edit" | "switch";
type DialogProps = { onClose: () => void; onDone: (message: string) => Promise<void> };

/** The price list of the guest house, by category. Others can read it. */
export function Prices() {
  const { can } = useSession();
  const { params, update } = useListParams();
  const queryClient = useQueryClient();
  const prices = useQuery(queries.voucherPrices());
  const isManager = can("voucher.price.edit");
  const [isAdding, setIsAdding] = useState(false);
  const [mode, setMode] = useState<Mode>("view");
  const [message, setMessage] = useState<string | null>(null);
  // The open item lives in the address, like every other record.
  const open = prices.data?.data.find((item) => item.id === params.get("item"));
  const close = () => {
    setIsAdding(false);
    setMode("view");
    if (params.has("item")) update({ item: null });
  };
  const done = async (text: string) => {
    close();
    setMessage(text);
    await queryClient.invalidateQueries({ queryKey: ["vouchers"] });
  };
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Guest house prices" description={OLD_PRICES} primaryAction={can("voucher.price.create") && <Button onClick={() => setIsAdding(true)}>Add an item</Button>} />
      {message && <Notice tone="success" takesFocus>{message}</Notice>}
      <QueryView query={prices} skeleton={<TableSkeleton rowCount={8} />}>
        {({ data }) => (
          <div className="grid items-start gap-4 lg:grid-cols-2">
            {SECTION_IDS.map((section) => (
              <SectionCard key={section} title={`${section}. ${SECTION_NAMES[section]}`} padded={false}>
                <ul className="divide-y border-t">
                  {data.filter((item) => item.section === section).map((item) => (
                    <li key={item.id}>
                      <button type="button" onClick={() => update({ item: item.id })} className="flex min-h-14 w-full items-center justify-between gap-4 px-4 py-2 text-left -outline-offset-2 hover:bg-accent/60 focus-visible:outline-2 sm:px-5">
                        <span className="min-w-0">
                          <span className={cn("block break-words text-primary", !item.active && "text-muted-foreground")}>{item.name}</span>
                          <span className="type-small text-muted-foreground">{BASIS_NAMES[item.basis]}{!item.active && ". Switched off"}</span>
                        </span>
                        <span className="shrink-0 text-right">{isEstimate(item) ? <span className="text-muted-foreground">Set on each voucher</span> : <Money value={item.price} className="font-medium" />}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </SectionCard>
            ))}
          </div>
        )}
      </QueryView>
      {isAdding && <AddDialog onClose={close} onDone={done} />}
      {open && (mode === "view" || !isManager) && <ItemDialog item={open} isManager={isManager} onMode={setMode} onClose={close} />}
      {open && isManager && mode === "price" && <PriceDialog item={open} onClose={close} onDone={done} />}
      {open && isManager && mode === "edit" && <EditDialog item={open} onClose={close} onDone={done} />}
      {open && isManager && (
        <ConfirmDialog
          open={mode === "switch"}
          onOpenChange={(isOpen) => !isOpen && close()}
          title={`Switch ${open.name} off?`}
          confirmLabel="Switch off"
          cancelLabel="Keep it on"
          onConfirm={async () => {
            await changeVoucherItem(open.id, { active: false });
            await done(`${open.name} is switched off.`);
          }}
        >
          Nobody can add it to a new voucher. Vouchers already submitted keep it. You can switch it on again.
        </ConfirmDialog>
      )}
    </div>
  );
}

function ItemDialog({ item, isManager, onMode, onClose }: { item: PricedItem; isManager: boolean; onMode: (mode: Mode) => void; onClose: () => void }) {
  const history = [...(item.history ?? [])].reverse();
  const today = todayInLagos();
  const [isBusy, setIsBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const queryClient = useQueryClient();
  const switchOn = async () => {
    setIsBusy(true);
    setFailed(false);
    try {
      await changeVoucherItem(item.id, { active: true });
      await queryClient.invalidateQueries({ queryKey: ["vouchers"] });
    } catch {
      setFailed(true);
    }
    setIsBusy(false);
  };
  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent showCloseButton={false}>
        <DialogHeader><DialogTitle>{item.name}</DialogTitle></DialogHeader>
        <DetailsList rows={[["Category", SECTION_NAMES[item.section]], ["Price today", isEstimate(item) ? "Set on each voucher" : item.price === null ? "No price set" : formatMoney(item.price)], ["Charged", BASIS_NAMES[item.basis]], ["On offer", item.active ? "Yes" : "No, switched off"]]} />
        {isManager && (
          <div className="flex flex-wrap gap-2">
            {!isEstimate(item) && <Button onClick={() => onMode("price")}>{item.price === null ? "Set a price" : "Change price"}</Button>}
            <Button variant="outline" onClick={() => onMode("edit")}>Rename or change basis</Button>
            {item.active ? <Button variant="outline" onClick={() => onMode("switch")}>Switch off</Button> : <Button variant="outline" disabled={isBusy} onClick={() => void switchOn()}>{isBusy ? "Switching on…" : "Switch on"}</Button>}
          </div>
        )}
        {failed && <p role="alert" className="text-destructive">That did not work. Try again in a moment.</p>}
        <div className="flex flex-col gap-3">
          <h3 className="font-medium">Price history</h3>
          {history.length === 0 ? <p className="text-muted-foreground">{isEstimate(item) ? "The amount is estimated on each voucher." : "Nobody has set a price yet."}</p> : (
            <Timeline events={history.map((change, index) => ({ id: `${change.changedAt}-${index}`, title: `${formatMoney(change.amount)} ${change.validFrom > today ? "will apply" : ""} from ${formatDate(change.validFrom)}`.replace("  ", " "), person: change.changedBy, at: change.changedAt }))} />
          )}
        </div>
        <DialogFooter><Button variant="outline" onClick={onClose}>Close</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const options = { mode: "onTouched", shouldFocusError: false } as const;
const price = z.number({ error: "Enter the new price." }).positive("Enter a price above zero.");
const itemName = z.string().trim().min(1, "Enter a name.").max(60, "Shorten the name to 60 characters or fewer.");

function PriceDialog({ item, onClose, onDone }: DialogProps & { item: PricedItem }) {
  const today = todayInLagos();
  const schema = z.object({ amount: price, validFrom: dateWithin("Choose a start date.", { min: today }).nullable().refine(Boolean, "Choose a start date.") });
  const form = useForm<{ amount: number | null; validFrom: string | null }>({ ...options, resolver: zodResolver(schema) as never, defaultValues: { amount: null, validFrom: today } });
  const { submit, ...state } = useSubmit(form, async ({ amount, validFrom }) => {
    await changeVoucherPrice(item.id, { amount: amount!, validFrom: validFrom! });
    await onDone(`${item.name} costs ${formatMoney(amount!)} from ${formatDate(validFrom!)}.`);
  });
  return (
    <FormDialog open onOpenChange={(isOpen) => !isOpen && onClose()} title={`New price for ${item.name}`} description={`${item.price === null ? "It has no price yet." : `It costs ${formatMoney(item.price)} ${BASIS_NAMES[item.basis].toLowerCase()} today.`} ${OLD_PRICES}`} submitLabel="Save price" busyLabel="Saving…" onSubmit={submit} {...state}>
      <MoneyField form={form} name="amount" label={`New price ${BASIS_NAMES[item.basis].toLowerCase()}`} />
      <BoundDateField form={form} name="validFrom" label="Starts on" min={today} hint="Today or later." />
    </FormDialog>
  );
}

const basisOptions = (section: PriceSection) => BASES[section].map((value) => ({ value, label: BASIS_NAMES[value] }));

function EditDialog({ item, onClose, onDone }: DialogProps & { item: PricedItem }) {
  const form = useForm<{ name: string; basis: PriceBasis }>({ ...options, resolver: zodResolver(z.object({ name: itemName, basis: z.string() })) as never, defaultValues: { name: item.name, basis: item.basis } });
  const { submit, ...state } = useSubmit(form, async (values) => {
    const { data } = await changeVoucherItem(item.id, values);
    await onDone(`${data.name} is saved.`);
  });
  const hasChoice = BASES[item.section].length > 1;
  return (
    <FormDialog open onOpenChange={(isOpen) => !isOpen && onClose()} title={`Change ${item.name}`} description="This is what people see when they fill in a voucher." submitLabel="Save item" busyLabel="Saving…" onSubmit={submit} {...state}>
      <TextField form={form} name="name" label="Name" />
      {hasChoice ? <SelectField form={form} name="basis" label="Charged" options={basisOptions(item.section)} /> : <p>{SECTION_NAMES[item.section]} is always charged {BASIS_NAMES[item.basis].toLowerCase()}.</p>}
    </FormDialog>
  );
}

type AddValues = { section: PriceSection | ""; name: string; basis: PriceBasis | ""; amount: number | null };
const addSchema = z.object({ section: z.string().min(1, "Choose a category."), name: itemName, basis: z.string(), amount: price.nullable() }).superRefine(({ section, basis }, check) => {
  if (section !== "" && !BASES[section as PriceSection].includes(basis as PriceBasis)) check.addIssue({ code: "custom", path: ["basis"], message: "Choose how this is charged." });
});

function AddDialog({ onClose, onDone }: DialogProps) {
  const form = useForm<AddValues>({ ...options, resolver: zodResolver(addSchema) as never, defaultValues: { section: "", name: "", basis: "", amount: null } });
  const [section, basis] = useWatch({ control: form.control, name: ["section", "basis"] });
  const only = section !== "" && BASES[section].length === 1 ? BASES[section][0] : null;
  const chosenBasis = only ?? basis;
  const { submit, ...state } = useSubmit(form, async (values) => {
    const { data } = await addVoucherItem({ section: values.section as PriceSection, name: values.name, basis: values.basis as PriceBasis, amount: values.basis === "estimate" ? null : values.amount });
    await onDone(data.price === null && !isEstimate(data) ? `${data.name} is added. Set a price before anyone can choose it.` : `${data.name} is added.`);
  });
  return (
    <FormDialog
      open onOpenChange={(isOpen) => !isOpen && onClose()} title="Add an item" description="People can choose it on new vouchers from today." submitLabel="Add item" busyLabel="Adding…"
      onSubmit={(event) => {
        // A category with one way of charging leaves nothing to choose.
        if (only) form.setValue("basis", only);
        return submit(event);
      }}
      {...state}
    >
      <SelectField form={form} name="section" label="Category" options={SECTION_IDS.map((value) => ({ value, label: SECTION_NAMES[value] }))} />
      <TextField form={form} name="name" label="Name" />
      {section !== "" && !only && <SelectField form={form} name="basis" label="Charged" options={basisOptions(section)} />}
      {chosenBasis !== "" && chosenBasis !== "estimate" && <MoneyField form={form} name="amount" label={`Price ${BASIS_NAMES[chosenBasis].toLowerCase()}`} optional hint="Without a price, nobody can choose it yet." />}
    </FormDialog>
  );
}
