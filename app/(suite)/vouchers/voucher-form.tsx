"use client";

import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { PlusIcon, Trash2Icon } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { type Resolver, type UseFormReturn, useFieldArray, useForm, useWatch } from "react-hook-form";
import { VoucherSections } from "@/components/approvals/decision-info";
import { DetailsList } from "@/components/shared/details-list";
import { type FormProblem, focusFirstProblem } from "@/components/shared/field";
import { BoundDateField, DraftStatus, FormProblems, MoneyField, SelectField, TextField, WholeNumberField } from "@/components/shared/form-parts";
import { Money } from "@/components/shared/money";
import { Notice } from "@/components/shared/notice";
import { PageHeader } from "@/components/shared/page-header";
import { QueryView } from "@/components/shared/query-view";
import { RadioOption } from "@/components/shared/radio-option";
import { FormSkeleton, NoPermission } from "@/components/shared/states";
import { Stepper } from "@/components/shared/stepper";
import { SummaryPanel } from "@/components/shared/summary-panel";
import { useSession } from "@/components/shell/session-context";
import { Button } from "@/components/ui/button";
import { useDraft } from "@/hooks/use-draft";
import { useListParams } from "@/hooks/use-list-params";
import { useSettled } from "@/hooks/use-settled";
import { fieldId, useSubmit } from "@/hooks/use-submit";
import { previewApproval } from "@/lib/api/approvals";
import { queries } from "@/lib/api/queries";
import type { ApprovalDetail, Draft, PricedItem, VoucherFormInfo, VoucherRequest } from "@/lib/api/types";
import { changeVoucher, sendVoucher } from "@/lib/api/vouchers";
import { type CalendarDate, todayInLagos } from "@/lib/dates";
import { formatDate, formatDateRange, formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import { nestErrors } from "@/lib/nest-errors";
import {
  BASES, BASIS_NAMES, CENTRAL_ACCOUNT, type RowKind, SECTION_NAMES, SECTION_OF, type VoucherValues, changeNeeds, checkVoucher, hasPrice, isEstimate, nightsOf, plural, sectionsOf, stepOf, toRequest, toValues, totalsOf,
} from "@/modules/vouchers/rules";

type VoucherForm = UseFormReturn<VoucherValues>;
const STEPS = ["Guest and stay", "Services", "Payer and review"];
const emptyFor = ({ departments }: VoucherFormInfo): VoucherValues => ({
  // Somebody with one department has nothing to choose.
  org_node_id: departments.length === 1 ? departments[0].id : "", guests: [{ name: "" }], checkIn: null, checkOut: null, rooms: [], halls: [], meals: [], kitchen: [], other: [], payer: null,
});

export function NewVoucher() {
  const info = useQuery(queries.voucherForm());
  const draft = useQuery({ ...queries.draft("voucher"), staleTime: Infinity });
  const skeleton = <FormSkeleton fieldCount={5} />;
  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      <PageHeader title="New guest voucher" back={{ href: "/vouchers", label: "Guest vouchers" }} />
      <QueryView query={info} skeleton={skeleton}>
        {({ data }) => <QueryView query={draft} skeleton={skeleton}>{(saved) => <Form info={data} draft={saved.data} initial={emptyFor(data)} />}</QueryView>}
      </QueryView>
    </div>
  );
}

type Approved = { request: VoucherRequest; total: number };
/** A voucher that was returned, or one that is approved and has to change. */
export function EditVoucher({ id }: { id: string }) {
  const info = useQuery(queries.voucherForm(id));
  const draft = useQuery({ ...queries.draft(`voucher-${id}`), staleTime: Infinity });
  const voucher = useQuery(queries.approval(id));
  const skeleton = <FormSkeleton fieldCount={5} />;
  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      <PageHeader title={`Change guest voucher ${id}`} back={{ href: `/vouchers/${id}`, label: `Guest voucher ${id}` }} />
      <QueryView query={info} skeleton={skeleton}>
        {({ data }) => (
          <QueryView query={draft} skeleton={skeleton}>
            {(saved) => (
              <QueryView query={voucher} skeleton={skeleton}>
                {({ data: item }) => {
                  if (item.info.kind !== "voucher" || !item.info.request || !item.info.actions.some((action) => action === "edit" || action === "change")) return <NoPermission />;
                  const { request, actions } = item.info;
                  return <Form info={data} draft={saved.data} initial={toValues(request)} id={id} comment={returnedWith(item)} approved={actions.includes("change") ? { request, total: item.amount ?? 0 } : undefined} />;
                }}
              </QueryView>
            )}
          </QueryView>
        )}
      </QueryView>
    </div>
  );
}
const returnedWith = ({ steps }: ApprovalDetail) => steps.find((step) => step.state === "returned")?.comment ?? null;

type FormProps = { info: VoucherFormInfo; draft: Draft | null; initial: VoucherValues; id?: string; comment?: string | null; /** Set when it changes a voucher that everyone has signed. */ approved?: Approved };

function Form({ info, draft, initial, id, comment, approved }: FormProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { params, update } = useListParams();
  const resolver: Resolver<VoucherValues> = (values) => {
    const errors = checkVoucher(values, info, todayInLagos());
    return Object.keys(errors).length > 0 ? { values: {}, errors: nestErrors<VoucherValues>(errors) } : { values, errors: {} };
  };
  const form = useForm<VoucherValues>({ resolver, mode: "onTouched", shouldFocusError: false, defaultValues: { ...initial, ...(draft?.values as Partial<VoucherValues> | undefined) } });
  const [wasRestored, setWasRestored] = useState(draft !== null);
  const [round, setRound] = useState(0);
  const { can } = useSession();
  const saver = useDraft(id ? `voucher-${id}` : "voucher", form, draft?.savedAt ?? null);
  const values = { ...initial, ...(useWatch({ control: form.control }) as VoucherValues) };
  const errors = checkVoucher(values, info, todayInLagos());
  const needs = approved && Object.keys(errors).length === 0 ? changeNeeds(approved, { request: toRequest(values), total: totalsOf(values, info.items).grandTotal }) : null;

  // The step lives in the address, so that Back goes one step back. Nobody can skip one that has problems.
  const firstProblem = Math.min(2, ...Object.keys(errors).map(stepOf));
  const step = Math.min(firstProblem, Math.max(0, (Number(params.get("step")) || 1) - 1));
  const goTo = (next: number) => update({ step: next > 0 ? next + 1 : null });
  const heading = useRef<HTMLHeadingElement>(null);
  const shownStep = useRef(step);
  useEffect(() => {
    if (shownStep.current !== step) heading.current?.focus();
    shownStep.current = step;
  }, [step]);

  const [stepProblems, setStepProblems] = useState<FormProblem[]>([]);
  const { submit, problems, failure, isBusy } = useSubmit(form, async (sent) => {
    saver.stop();
    try {
      const { data } = id ? await changeVoucher(id, toRequest(sent)) : await sendVoucher(toRequest(sent));
      await saver.clear();
      queryClient.setQueryData(queries.approval(data.id).queryKey, { data });
      void queryClient.invalidateQueries({ queryKey: ["vouchers"] });
      void queryClient.invalidateQueries({ queryKey: ["approvals", "mine"] });
      router.push(`/vouchers/${data.id}?sent=1`);
    } catch (problem) {
      saver.resume();
      throw problem;
    }
  });
  const onSubmit = async (event: FormEvent) => {
    if (step === 2) return submit(event);
    event.preventDefault();
    const found = Object.entries(errors).filter(([name]) => stepOf(name) === step);
    if (found.length === 0) {
      setStepProblems([]);
      return goTo(step + 1);
    }
    await form.trigger(found.map(([name]) => name) as never);
    const shown = found.map(([name, message]) => ({ fieldId: fieldId(name), message }));
    setStepProblems(shown);
    focusFirstProblem(shown);
  };
  // A field put right leaves the summary.
  const openProblems = stepProblems.filter((problem) => Object.keys(errors).some((name) => fieldId(name) === problem.fieldId && stepOf(name) === step));

  return (
    <div className="grid items-start gap-4 sm:gap-6 lg:grid-cols-[minmax(0,720px)_20rem]">
      <form noValidate onSubmit={onSubmit} aria-label={id ? "Change guest voucher" : "New guest voucher"} className="flex min-w-0 flex-col gap-5">
        <Stepper label="Steps of the form" steps={STEPS} current={step} />
        <FormProblems problems={step === 2 ? problems : openProblems} failure={failure} />
        {comment && <Notice tone="warning"><p className="font-medium">It was returned with this comment:</p><p>{comment}</p></Notice>}
        {approved && step === 0 && <Notice tone="info">This voucher is approved. Changing the payer or raising the total needs every signature again. Other rooms or dates need the guest house to confirm them again.</Notice>}
        {wasRestored && (
          <Notice tone="info">
            <p>Your unfinished voucher is back.</p>
            {can("voucher.delete") && (
              <Button
                variant="link"
                className="h-auto min-h-11 px-0 sm:min-h-6"
                onClick={async () => {
                  await saver.clear();
                  form.reset(initial);
                  setStepProblems([]);
                  setRound((count) => count + 1);
                  setWasRestored(false);
                  goTo(0);
                  saver.resume();
                }}
              >
                Start again
              </Button>
            )}
          </Notice>
        )}
        <h2 ref={heading} tabIndex={-1} className="type-section-title outline-none">{STEPS[step]}</h2>
        <div key={`${round}-${step}`} className="flex flex-col gap-5">
          {step === 0 && <GuestStep form={form} info={info} values={values} />}
          {step === 1 && <ServicesStep form={form} info={info} values={values} />}
          {step === 2 && <ReviewStep form={form} info={info} values={values} />}
        </div>
        {step === 2 && needs && <Needs needs={needs} />}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {step > 0 && <Button variant="outline" disabled={isBusy} onClick={() => goTo(step - 1)}>Back</Button>}
          <Button type="submit" disabled={isBusy}>{step < 2 ? "Continue" : isBusy ? "Sending…" : !id ? "Send voucher" : !approved ? "Send again" : needs?.signatures ? "Send for new approval" : needs?.rooms ? "Send to the guest house" : "Save change"}</Button>
          <DraftStatus savedAt={saver.savedAt} hasFailed={saver.hasFailed} />
        </div>
      </form>
      <Summary values={values} items={info.items} signs={!approved || (needs?.signatures ?? true)} />
    </div>
  );
}

/** Says what a change to an approved voucher sets off, before it is confirmed. */
function Needs({ needs }: { needs: ReturnType<typeof changeNeeds> }) {
  if (needs.signatures) {
    return (
      <Notice tone="warning">
        <p className="font-medium">This needs a new approval, because {needs.reasons.join(" and ")}.</p>
        <p>{needs.rooms && "The guest house confirms the rooms first. "}Until everyone has signed again, the guest cannot check in, and printed copies stop working.</p>
      </Notice>
    );
  }
  return needs.rooms ? (
    <Notice tone="warning">The guest house has to confirm the rooms again. Nobody has to sign again. Until then the guest cannot check in, and printed copies stop working.</Notice>
  ) : (
    <Notice tone="info">Nobody has to sign again. Print the voucher again, because older copies stop working.</Notice>
  );
}

/** Adds or removes a line, then moves the keyboard there: to the new line, or to the section it left. */
function changeLines(change: () => void, focusId: string) {
  flushSync(change);
  document.getElementById(focusId)?.focus();
}

type StepProps = { form: VoucherForm; info: VoucherFormInfo; values: VoucherValues };

function GuestStep({ form, info, values }: StepProps) {
  const guests = useFieldArray({ control: form.control, name: "guests", keyName: "key" });
  const nights = nightsOf(values.checkIn, values.checkOut);
  const today = todayInLagos();
  const only = info.departments.length === 1 && values.org_node_id === info.departments[0].id ? info.departments[0] : null;
  return (
    <>
      {only ? (
        <div>
          <p className="font-medium">Organising department</p>
          <p>{only.name}</p>
        </div>
      ) : (
        <SelectField form={form} name="org_node_id" label="Organising department" options={info.departments.map(({ id, name }) => ({ value: id, label: name }))} />
      )}
      <div className="flex flex-col gap-3" id={fieldId("guests")} tabIndex={-1}>
        {guests.fields.map((guest, index) => (
          <div key={guest.key} className="flex items-start gap-2">
            <div className="min-w-0 flex-1"><TextField form={form} name={`guests.${index}.name`} label={guests.fields.length === 1 ? "Guest name" : `Guest ${index + 1}`} /></div>
            {guests.fields.length > 1 && (
              <Button variant="ghost" size="icon" className="mt-[26px]" aria-label={`Remove guest ${index + 1}`} onClick={() => changeLines(() => { form.clearErrors("guests"); guests.remove(index); }, fieldId(`guests.${Math.max(0, index - 1)}.name`))}><Trash2Icon aria-hidden /></Button>
            )}
          </div>
        ))}
        <Button variant="outline" className="w-fit" onClick={() => changeLines(() => guests.append({ name: "" }), fieldId(`guests.${guests.fields.length}.name`))}><PlusIcon aria-hidden /> Add another guest</Button>
      </div>
      <div className="grid items-start gap-5 sm:grid-cols-2">
        <BoundDateField form={form} name="checkIn" label="Check-in" min={today} />
        <BoundDateField form={form} name="checkOut" label="Check-out" min={values.checkIn && values.checkIn > today ? values.checkIn : today} />
      </div>
      <p aria-live="polite" className="tabular-nums">{nights === null ? "The nights are worked out from the dates." : nights === 0 ? "A day visit, without a night." : plural(nights, "night")}</p>
    </>
  );
}

type RowsProps = StepProps & { kind: RowKind; add: string; empty: object; line: string; fields: (name: string, item: PricedItem | undefined) => ReactNode; label?: string };

/** One section of the paper form: a line for each item. */
function Rows({ form, info, values, kind, add, empty, line, fields, label = "Item" }: RowsProps) {
  const rows = useFieldArray({ control: form.control, name: kind, keyName: "key" });
  const section = SECTION_OF[kind];
  const offered = info.items.filter((item) => item.section === section && item.active);
  const priced = offered.filter(hasPrice);
  const unpriced = offered.filter((item) => !hasPrice(item));
  const titleId = `section-${section}`;
  const only = BASES[section].length === 1 ? BASES[section][0] : null;
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-3 rounded-lg border bg-card p-4 sm:p-5">
      <h3 id={titleId} tabIndex={-1} className="font-semibold outline-none">{section}. {SECTION_NAMES[section]}{only && priced.length > 0 && <span className="type-small font-normal text-muted-foreground"> Prices are {BASIS_NAMES[only].toLowerCase()}.</span>}</h3>
      {rows.fields.map((row, index) => {
        const item = info.items.find(({ id }) => id === values[kind][index]?.itemId);
        const amount = sectionsOf({ ...values, rooms: [], halls: [], meals: [], kitchen: [], other: [], [kind]: [values[kind][index]].filter(Boolean) }, info.items)[0]?.subtotal;
        return (
          <div key={row.key} role="group" aria-label={`${line} ${index + 1}`} className="flex flex-col gap-3 border-t pt-3">
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <SelectField
                  form={form}
                  name={`${kind}.${index}.itemId` as never}
                  label={label}
                  options={priced.map(({ id, name, price, basis }) => ({ value: id, label: isEstimate({ basis }) ? name : `${name}, ${formatMoney(price!)}${BASES[section].length > 1 ? ` ${BASIS_NAMES[basis].toLowerCase()}` : ""}` }))}
                />
              </div>
              <Button variant="ghost" size="icon" className="mt-[26px]" aria-label={`Remove ${line.toLowerCase()} ${index + 1}${item ? `: ${item.name}` : ""}`} onClick={() => changeLines(() => { form.clearErrors(kind); rows.remove(index); }, titleId)}><Trash2Icon aria-hidden /></Button>
            </div>
            <div className={cn("grid items-start gap-3", kind === "halls" ? "sm:grid-cols-2" : "grid-cols-2")}>{fields(`${kind}.${index}`, item)}</div>
            {amount !== undefined && <p className="flex justify-between gap-4"><span className="text-muted-foreground">Line total</span><Money value={amount} className="font-medium" /></p>}
          </div>
        );
      })}
      {priced.length > 0 && <Button variant="outline" className="w-fit" onClick={() => changeLines(() => rows.append(empty as never, { shouldFocus: false }), fieldId(`${kind}.${rows.fields.length}.itemId`))}><PlusIcon aria-hidden /> {add}</Button>}
      {unpriced.length > 0 && (
        <div className="type-small text-muted-foreground">
          <ul>{unpriced.map(({ id, name }) => <li key={id}>{name}: No price set</li>)}</ul>
          <p>These cannot be chosen until the guest house sets a price.</p>
        </div>
      )}
    </section>
  );
}

function ServicesStep(props: StepProps) {
  const { form, values } = props;
  const { checkIn, checkOut } = values;
  const nights = nightsOf(checkIn, checkOut) ?? 0;
  const count = (name: string, label: string) => <WholeNumberField form={form} name={`${name}.count` as never} label={label} />;
  const date = (name: string, label: string) => <BoundDateField form={form} name={name as never} label={label} min={checkIn} max={checkOut} />;
  const servicesError = form.formState.errors.root === undefined ? (form.formState.errors as { services?: { message?: string } }).services?.message : undefined;
  return (
    <div id={fieldId("services")} tabIndex={-1} className="flex flex-col gap-4 outline-none">
      <p>{formatDateRange(checkIn!, checkOut!)}, {plural(nights, "night")}. Add what the guest needs, and leave the rest.</p>
      {servicesError && <p className="type-small text-destructive">{servicesError}</p>}
      {nights > 0 && <Rows {...props} kind="rooms" label="Room type" line="Room" add="Add a room type" empty={{ itemId: "", count: 1 }} fields={(name) => count(name, "Rooms")} />}
      <Rows {...props} kind="halls" label="Hall" line="Hall" add="Add a hall" empty={{ itemId: "", start: checkIn as CalendarDate, end: checkIn as CalendarDate }} fields={(name) => <>{date(`${name}.start`, "First day")}{date(`${name}.end`, "Last day")}</>} />
      <Rows {...props} kind="meals" label="Meal" line="Meal" add="Add a meal" empty={{ itemId: "", count: null, days: null }} fields={(name) => <>{count(name, "People")}<WholeNumberField form={form} name={`${name}.days` as never} label="Days" /></>} />
      <Rows {...props} kind="kitchen" line="Kitchen item" add="Add from the kitchen" empty={{ itemId: "", count: null }} fields={(name, item) => count(name, item?.basis === "per_person" ? "People" : "Quantity")} />
      <Rows
        {...props} kind="other" label="Service" line="Service" add="Add a service" empty={{ itemId: "", count: null, amount: null }}
        fields={(name, item) => (item && !isEstimate(item) ? count(name, "Quantity") : <MoneyField form={form} name={`${name}.amount` as never} label="Estimate" />)}
      />
    </div>
  );
}

function ReviewStep({ form, info, values }: StepProps) {
  const department = info.departments.find(({ id }) => id === values.org_node_id)?.name ?? "The department";
  const error = form.formState.errors.payer?.message;
  const choose = (payer: "department" | "central") => () => form.setValue("payer", payer, { shouldDirty: true, shouldValidate: true });
  return (
    <>
      <fieldset id={fieldId("payer")} tabIndex={-1} aria-describedby={error ? "payer-error" : undefined} className="flex flex-col gap-1.5 outline-none focus-visible:outline-2 focus-visible:outline-offset-4">
        <legend className="mb-1.5 font-medium">Who pays?</legend>
        <div className="divide-y overflow-hidden rounded-lg border bg-card">
          <RadioOption name="payer" isChosen={values.payer === "department"} onChoose={choose("department")}><span className="block font-medium">{department}</span><span className="type-small text-muted-foreground">The organising department</span></RadioOption>
          <RadioOption name="payer" isChosen={values.payer === "central"} onChoose={choose("central")}><span className="block font-medium">{CENTRAL_ACCOUNT}</span><span className="type-small text-muted-foreground">Paid by the university, not by one department</span></RadioOption>
        </div>
        {error && <p id="payer-error" className="type-small text-destructive">{error}</p>}
      </fieldset>
      <section aria-label="Your voucher so far" className="flex flex-col gap-4 rounded-lg border bg-card p-4 sm:p-5">
        <DetailsList rows={[
          [values.guests.length === 1 ? "Guest" : "Guests", values.guests.map(({ name }) => name).join(", ")],
          ["Department", department],
          ["Check-in", formatDate(values.checkIn!)],
          ["Check-out", `${formatDate(values.checkOut!)}, ${plural(nightsOf(values.checkIn, values.checkOut)!, "night")}`],
        ]} />
        <VoucherSections sections={sectionsOf(values, info.items)} total={totalsOf(values, info.items).grandTotal} />
      </section>
    </>
  );
}

/** The running total, and who has to sign. The API works out the final total. */
function Summary({ values, items, signs }: { values: VoucherValues; items: PricedItem[]; signs: boolean }) {
  const { grandTotal } = totalsOf(values, items);
  const sections = sectionsOf(values, items);
  const settled = useSettled(grandTotal);
  const route = useQuery({
    queryKey: ["approvals", "preview", "voucher", values.org_node_id, settled],
    queryFn: ({ signal }) => previewApproval({ module: "voucher", org_node_id: values.org_node_id, amount: settled }, { signal }),
    enabled: settled > 0 && values.org_node_id !== "",
    placeholderData: keepPreviousData,
  });
  const preview = grandTotal > 0 ? route.data?.data : undefined;
  const waiting = preview?.steps.filter((step) => step.state === "waiting") ?? [];
  const skipped = preview?.steps.filter((step) => step.state === "skipped") ?? [];
  return (
    <SummaryPanel
      title="Your voucher"
      rows={sections.length > 0 ? sections.map(({ name, subtotal }) => ({ label: name, value: formatMoney(subtotal) })) : [{ label: "Services", value: "None yet" }]}
      total={{ label: "Grand total", value: <Money value={grandTotal} /> }}
    >
      {signs && waiting.length > 0 && (
        <div className="border-t pt-3" aria-live="polite">
          <p className="font-medium">Who will sign</p>
          <ol className="list-decimal pl-5">
            {waiting.map((step) => <li key={step.sequence}>{step.label}<span className="type-small block text-muted-foreground">{step.person?.name}</span></li>)}
          </ol>
          {skipped.map((step) => <p key={step.sequence} className="type-small mt-1 text-muted-foreground">{step.label}. {step.reason}.</p>)}
          <p className="type-small mt-2 text-muted-foreground">The guest house confirms the rooms before anyone signs.</p>
        </div>
      )}
      {preview && !preview.canSubmit && <p className="text-destructive">{preview.problem}</p>}
    </SummaryPanel>
  );
}
