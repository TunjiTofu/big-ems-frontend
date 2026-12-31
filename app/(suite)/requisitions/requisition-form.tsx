"use client";

import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { type Resolver, useForm, useWatch } from "react-hook-form";
import { AttachmentsField } from "@/components/shared/attachments-field";
import { BoundDateField, DraftStatus, FormProblems, LongTextField, MoneyField, SelectField } from "@/components/shared/form-parts";
import { type LineItemErrors, type LineItemField, LineItemsEditor } from "@/components/shared/line-items-editor";
import { Money } from "@/components/shared/money";
import { Notice, SampleTag } from "@/components/shared/notice";
import { PageHeader } from "@/components/shared/page-header";
import { QueryView } from "@/components/shared/query-view";
import { RelativeTime } from "@/components/shared/relative-time";
import { FormSkeleton, NoPermission, Skeleton } from "@/components/shared/states";
import { StatusBadge } from "@/components/shared/status-badge";
import { type SummaryRow, SummaryPanel } from "@/components/shared/summary-panel";
import { useSession } from "@/components/shell/session-context";
import { Button } from "@/components/ui/button";
import { useDraft } from "@/hooks/use-draft";
import { useSettled } from "@/hooks/use-settled";
import { fieldId, useSubmit } from "@/hooks/use-submit";
import { previewApproval } from "@/lib/api/approvals";
import { queries } from "@/lib/api/queries";
import { resendRequisition, sendRequisition } from "@/lib/api/requisitions";
import type { ApprovalDetail, Attachment, Draft, RequisitionDecisionInfo, RequisitionFormInfo, RequisitionInput, RequisitionTypeId } from "@/lib/api/types";
import { todayInLagos } from "@/lib/dates";
import { formatDate, formatMoney } from "@/lib/format";
import { nestErrors } from "@/lib/nest-errors";
import { REQUISITION_TYPES, type RequisitionCheck, type RequisitionValues, TYPE_IDS, checkRequisition } from "@/modules/requisitions/rules";

// A fixed id, so that the server and the browser draw the same first line.
const EMPTY_LINE = { id: "line-1", itemId: null, item: "", quantity: null, unitOfMeasure: "", unitCost: null };
const emptyFor = (typeId: RequisitionTypeId): RequisitionValues => ({
  typeId, budgetLine: "", neededBy: null, purpose: "", lines: typeId === "advance" ? [] : [{ ...EMPTY_LINE }], amount: null, retireBy: null, attachments: [],
});

/** A new requisition: first its type, which lives in the address, then the form. */
export function NewRequisition() {
  const chosen = useSearchParams().get("type");
  const typeId = TYPE_IDS.find((id) => id === chosen);
  return typeId ? <NewForm key={typeId} typeId={typeId} /> : <ChooseType />;
}

function ChooseType() {
  const info = useQuery(queries.requisitionForm());
  const drafts = useQuery(queries.requisitionDrafts());
  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      <PageHeader title="New requisition" description="What do you need?" back={{ href: "/requisitions", label: "Requisitions" }} />
      <QueryView query={info} skeleton={<Skeleton className="h-80" />}>
        {({ data }) => (
          <ul className="grid max-w-[720px] gap-3">
            {TYPE_IDS.map((typeId) => {
              const { name, explanation } = REQUISITION_TYPES[typeId];
              const draft = drafts.data?.data.find((item) => item.typeId === typeId);
              if (typeId === "advance" && data.overdueAdvance) {
                return (
                  <li key={typeId} className="flex flex-col gap-2 rounded-lg border bg-card p-4 sm:p-5">
                    <h2 className="type-section-title text-muted-foreground">{name}</h2>
                    <OverdueNotice advance={data.overdueAdvance} />
                  </li>
                );
              }
              return (
                <li key={typeId} className="relative flex items-center justify-between gap-4 rounded-lg border bg-card p-4 hover:bg-accent/60 sm:p-5">
                  <div className="flex min-w-0 flex-col gap-1">
                    <h2 className="type-section-title">
                      <Link href={`/requisitions/new?type=${typeId}`} className="text-primary outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:outline-2">{name}</Link>
                    </h2>
                    <p>{explanation}</p>
                    {draft && <p className="type-small flex flex-wrap items-center gap-2 text-muted-foreground"><StatusBadge status="draft" /> <span>Saved <RelativeTime value={draft.savedAt} /></span></p>}
                  </div>
                  <ChevronRightIcon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
                </li>
              );
            })}
          </ul>
        )}
      </QueryView>
    </div>
  );
}

const OverdueNotice = ({ advance }: { advance: NonNullable<RequisitionFormInfo["overdueAdvance"]> }) => (
  <Notice tone="warning">
    <p>Your cash advance {advance.id} was due on {formatDate(advance.retireBy)}. Retire it before you ask for another one.</p>
    <Link href={`/requisitions/${advance.id}`} className="inline-flex min-h-11 items-center font-medium underline underline-offset-2 sm:min-h-6">Open cash advance {advance.id}</Link>
  </Notice>
);

function NewForm({ typeId }: { typeId: RequisitionTypeId }) {
  const info = useQuery(queries.requisitionForm());
  const draft = useQuery({ ...queries.draft(`requisition-${typeId}`), staleTime: Infinity });
  const skeleton = <FormSkeleton fieldCount={6} />;
  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      <PageHeader title={`New requisition: ${REQUISITION_TYPES[typeId].name.toLowerCase()}`} back={{ href: "/requisitions/new", label: "Choose another type" }} />
      <QueryView query={info} skeleton={skeleton}>
        {({ data }) => <QueryView query={draft} skeleton={skeleton}>{(saved) => <Guarded info={data} draft={saved.data} initial={emptyFor(typeId)} />}</QueryView>}
      </QueryView>
    </div>
  );
}

/** A requisition that was returned, to change and send again. */
export function EditRequisition({ id }: { id: string }) {
  const info = useQuery(queries.requisitionForm(id));
  const draft = useQuery({ ...queries.draft(`requisition-${id}`), staleTime: Infinity });
  const returned = useQuery(queries.approval(id));
  const skeleton = <FormSkeleton fieldCount={6} />;
  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      <PageHeader title={`Change requisition ${id}`} back={{ href: `/requisitions/${id}`, label: `Requisition ${id}` }} />
      <QueryView query={info} skeleton={skeleton}>
        {({ data }) => (
          <QueryView query={draft} skeleton={skeleton}>
            {(saved) => (
              <QueryView query={returned} skeleton={skeleton}>
                {({ data: request }) => {
                  if (request.info.kind !== "requisition" || !request.info.actions.includes("edit")) return <NoPermission />;
                  const comment = request.steps.find((step) => step.state === "returned")?.comment;
                  return <Guarded info={data} draft={saved.data} initial={fromRequest(request, request.info)} requestId={id} comment={comment ?? null} />;
                }}
              </QueryView>
            )}
          </QueryView>
        )}
      </QueryView>
    </div>
  );
}

const fromRequest = ({ amount }: ApprovalDetail, info: RequisitionDecisionInfo): RequisitionValues => ({
  typeId: info.typeId, budgetLine: info.budgetLine, neededBy: info.neededBy, purpose: info.purpose, attachments: info.attachments,
  lines: info.lines.map(({ id, itemId, description, quantity, unitOfMeasure, unitCost }) => ({ id, itemId, item: description, quantity, unitOfMeasure, unitCost })),
  amount: info.advance ? amount : null, retireBy: info.advance?.retireBy ?? null,
});

type FormProps = { info: RequisitionFormInfo; draft: Draft | null; initial: RequisitionValues; requestId?: string; comment?: string | null };

function Guarded(props: FormProps) {
  const { info, initial } = props;
  if (initial.typeId === "advance" && info.overdueAdvance) return <OverdueNotice advance={info.overdueAdvance} />;
  if (info.budgets.length === 0) return <Notice tone="warning">Group Finance has not set a spending limit for {info.unit.name} yet. Ask them to add one, then come back.</Notice>;
  return <Form {...props} />;
}

function Form({ info, draft, initial, requestId, comment }: FormProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { typeId } = initial;
  const isAdvance = typeId === "advance";
  const draftName = `requisition-${requestId ?? typeId}`;
  const resolver: Resolver<RequisitionValues> = (values) => {
    const { errors } = checkRequisition(values, info, todayInLagos());
    return Object.keys(errors).length > 0 ? { values: {}, errors: nestErrors<RequisitionValues>(errors) } : { values, errors: {} };
  };
  const form = useForm<RequisitionValues>({ resolver, mode: "onTouched", shouldFocusError: false, defaultValues: { ...initial, ...(draft?.values as Partial<RequisitionValues> | undefined), typeId } });
  const [wasRestored, setWasRestored] = useState(draft !== null);
  const [round, setRound] = useState(0);
  const [initialFiles, setInitialFiles] = useState<Attachment[]>(() => form.getValues("attachments"));
  const { can } = useSession();
  const saver = useDraft(draftName, form, draft?.savedAt ?? null);
  const values = { ...initial, ...(useWatch({ control: form.control }) as RequisitionValues) };
  const { errors, isSubmitted } = form.formState;
  const check = checkRequisition(values, info, todayInLagos());

  const { submit, problems, failure, isBusy } = useSubmit(form, async (sent) => {
    saver.stop();
    try {
      const input: RequisitionInput = {
        ...sent, neededBy: sent.neededBy!,
        lines: sent.lines.map(({ item, quantity, unitCost, ...line }) => ({ ...line, description: item, quantity: quantity!, unitCost: unitCost! })),
      };
      const { data } = requestId ? await resendRequisition(requestId, input) : await sendRequisition(input);
      await saver.clear();
      queryClient.setQueryData(queries.approval(data.id).queryKey, { data });
      void queryClient.invalidateQueries({ queryKey: ["requisitions"] });
      void queryClient.invalidateQueries({ queryKey: ["approvals", "mine"] });
      router.push(`/requisitions/${data.id}?sent=1`);
    } catch (problem) {
      saver.resume();
      throw problem;
    }
  });

  const lineErrors = errors.lines as (Partial<Record<LineItemField, { message?: string }>> | undefined)[] | undefined;
  const messages: LineItemErrors = Object.fromEntries(
    values.lines.map((line, index) => [line.id, Object.fromEntries(Object.entries(lineErrors?.[index] ?? {}).map(([field, error]) => [field, error?.message]))]),
  );
  /** Checks what already shows an error, and the budget line, which depends on every amount. */
  const recheck = () => {
    const shown = (form.formState.errors.lines as typeof lineErrors) ?? [];
    const names = Array.from(shown, (line, index) => Object.keys(line ?? {}).map((field) => `lines.${index}.${field}`)).flat();
    void form.trigger(isSubmitted ? undefined : ([...names, ...(form.getValues("budgetLine") ? ["budgetLine"] : [])] as never));
  };
  const setLines = (lines: RequisitionValues["lines"]) => {
    // The errors go by position, so they mean nothing once a line is gone.
    if (lines.length < form.getValues("lines").length) form.clearErrors("lines");
    form.setValue("lines", lines, { shouldDirty: true });
    recheck();
  };

  return (
    <div className="grid items-start gap-4 sm:gap-6 lg:grid-cols-[minmax(0,720px)_20rem]">
      <form noValidate onSubmit={submit} aria-label={requestId ? "Change requisition" : "New requisition"} className="flex min-w-0 flex-col gap-5">
        <FormProblems problems={problems} failure={failure} />
        {comment && <Notice tone="warning"><p className="font-medium">It was returned with this comment:</p><p>{comment}</p></Notice>}
        {wasRestored && (
          <Notice tone="info">
            <p>Your unfinished requisition is back.</p>
            {can("requisition.delete") && (
              <Button
                variant="link"
                className="h-auto min-h-11 px-0 sm:min-h-6"
                onClick={async () => {
                  await saver.clear();
                  form.reset(initial);
                  setInitialFiles(initial.attachments);
                  setRound((count) => count + 1);
                  setWasRestored(false);
                  saver.resume();
                }}
              >
                Start again
              </Button>
            )}
          </Notice>
        )}
        <div>
          <p className="font-medium">Unit</p>
          <p>{info.unit.name}{info.place !== info.unit.name && `, ${info.place}`}</p>
        </div>
        <SelectField form={form} name="budgetLine" label="Budget line" hint="The limit that this is paid from." options={info.budgets.map(({ budgetLine }) => ({ value: budgetLine, label: budgetLine }))} />
        {isAdvance && <MoneyField key={`amount-${round}`} form={form} name="amount" label="Amount" onChanged={recheck} />}
        <BoundDateField key={`needed-${round}`} form={form} name="neededBy" label={isAdvance ? "Date you need the money" : "Needed by"} min={todayInLagos()} />
        {isAdvance && (
          <BoundDateField key={`retire-${round}`} form={form} name="retireBy" label="Retirement date" hint="The day you will account for the money by, with receipts." min={values.neededBy && values.neededBy > todayInLagos() ? values.neededBy : todayInLagos()} />
        )}
        <LongTextField form={form} name="purpose" label="Purpose" hint="Your approvers read this." />
        {!isAdvance && (
          <section id={fieldId("lines")} tabIndex={-1} aria-labelledby="lines-title" className="flex flex-col gap-3 outline-none">
            <h2 id="lines-title" className="type-section-title">{typeId === "service" ? "Work" : "Items"}</h2>
            {typeId !== "service" && <p className="type-small flex flex-wrap items-center gap-2 text-muted-foreground"><SampleTag /> The items and their costs are samples until BIG gives its catalogue.</p>}
            {errors.lines?.message && <p className="type-small text-destructive">{errors.lines.message}</p>}
            <LineItemsEditor
              key={round}
              lines={values.lines}
              onChange={setLines}
              errors={messages}
              catalogue={typeId === "service" ? undefined : info.catalogue}
              itemLabel={typeId === "service" ? "Work needed" : "Item"}
              idFor={(index, field) => fieldId(`lines.${index}.${field}`)}
              onLeave={(index, field) => void form.trigger(`lines.${index}.${field}`)}
            />
          </section>
        )}
        <AttachmentsField
          key={`files-${round}`}
          id={fieldId("attachments")}
          label="Attachments"
          optional
          hint="For example a quotation or a photo."
          initial={initialFiles}
          onChange={(files) => form.setValue("attachments", files, { shouldDirty: true })}
        />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button type="submit" disabled={isBusy}>{isBusy ? "Sending…" : requestId ? "Send again" : "Submit requisition"}</Button>
          <DraftStatus savedAt={saver.savedAt} hasFailed={saver.hasFailed} />
        </div>
      </form>
      <Summary values={values} check={check} />
    </div>
  );
}

/** What it comes to, what that leaves of the limit, and who gets it. */
function Summary({ values, check }: { values: RequisitionValues; check: RequisitionCheck }) {
  const { me } = useSession();
  const { total, budget, after, category } = check;
  const settled = useSettled(total);
  const route = useQuery({
    queryKey: ["approvals", "preview", "requisition", values.typeId, settled, category ?? null],
    queryFn: ({ signal }) => previewApproval({ module: "requisition", org_node_id: me.org_node_id, requestType: values.typeId, amount: settled, itemCategory: category }, { signal }),
    enabled: settled > 0,
    placeholderData: keepPreviousData,
  });
  const isOver = after !== null && after < 0;
  const rows: SummaryRow[] = budget
    ? [
        { label: "Limit left now", value: formatMoney(budget.remaining) },
        { label: isOver ? "Over the limit by" : "Left after this", value: formatMoney(Math.abs(after ?? 0)), isProblem: isOver },
        ...(budget.pending > 0 ? [{ label: "Waiting for approval", value: formatMoney(budget.pending) }] : []),
      ]
    : [{ label: "Limit", value: "Choose a budget line" }];
  const preview = total > 0 ? route.data?.data : undefined;
  const steps = preview?.steps.filter((step) => step.state === "waiting") ?? [];
  const skipped = preview?.steps.filter((step) => step.state === "skipped") ?? [];
  return (
    <SummaryPanel title="Your requisition" rows={rows} total={{ label: "Total", value: <Money value={total} /> }}>
      {isOver && <p className="text-destructive">This cannot be sent. Reduce it, or ask Group Finance to change the limit.</p>}
      {budget?.sample && <p className="type-small flex items-center gap-2 text-muted-foreground"><SampleTag /> This limit is a sample.</p>}
      {steps.length > 0 && (
        <div className="border-t pt-3" aria-live="polite">
          <p><span className="font-medium">This will go to:</span> {steps.map((step) => step.label).join(" → ")}</p>
          <p className="type-small text-muted-foreground">First: {steps[0].person?.name}</p>
          {skipped.map((step) => <p key={step.sequence} className="type-small text-muted-foreground">{step.label}. {step.reason}.</p>)}
        </div>
      )}
      {preview && !preview.canSubmit && <p className="text-destructive">{preview.problem}</p>}
    </SummaryPanel>
  );
}
