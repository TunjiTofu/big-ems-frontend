"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PlusIcon, Trash2Icon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef } from "react";
import { type Resolver, useFieldArray, useForm, useWatch } from "react-hook-form";
import { AttachmentsField } from "@/components/shared/attachments-field";
import { BoundDateField, DraftStatus, FormProblems, LongTextField, MoneyField, TextField } from "@/components/shared/form-parts";
import { Notice } from "@/components/shared/notice";
import { PageHeader } from "@/components/shared/page-header";
import { QueryView } from "@/components/shared/query-view";
import { FormSkeleton, NoPermission } from "@/components/shared/states";
import { SummaryPanel } from "@/components/shared/summary-panel";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useDraft } from "@/hooks/use-draft";
import { fieldId, useSubmit } from "@/hooks/use-submit";
import { queries } from "@/lib/api/queries";
import { retireAdvance } from "@/lib/api/requisitions";
import type { CashAdvance, Draft, Receipt } from "@/lib/api/types";
import { todayInLagos } from "@/lib/dates";
import { formatDate, formatMoney } from "@/lib/format";
import { nestErrors } from "@/lib/nest-errors";
import { type RetirementValues, balanceText, checkRetirement, spentOf } from "@/modules/requisitions/rules";

/** How an advance was spent, with receipts. */
export function RetireForm({ id }: { id: string }) {
  const request = useQuery(queries.approval(id));
  const draft = useQuery({ ...queries.draft(`retire-${id}`), staleTime: Infinity });
  const skeleton = <FormSkeleton fieldCount={4} />;
  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      <PageHeader title={`Retire cash advance ${id}`} back={{ href: `/requisitions/${id}`, label: `Requisition ${id}` }} />
      <QueryView query={request} skeleton={skeleton}>
        {({ data: { info, amount } }) => {
          if (info.kind !== "requisition" || !info.advance?.released || !info.actions.includes("retire")) return <NoPermission />;
          return <QueryView query={draft} skeleton={skeleton}>{(saved) => <Form id={id} advance={info.advance!} amount={amount ?? 0} draft={saved.data} />}</QueryView>;
        }}
      </QueryView>
    </div>
  );
}

const EMPTY = { date: null, description: "", amount: null };

function Form({ id, advance, amount, draft }: { id: string; advance: CashAdvance; amount: number; draft: Draft | null }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const releasedOn = advance.released!.on;
  const { retirement, returned } = advance;
  const resolver: Resolver<RetirementValues> = (values) => {
    const errors = checkRetirement(values, releasedOn, todayInLagos());
    return Object.keys(errors).length > 0 ? { values: {}, errors: nestErrors<RetirementValues>(errors) } : { values, errors: {} };
  };
  const form = useForm<RetirementValues>({
    resolver, mode: "onTouched", shouldFocusError: false,
    defaultValues: {
      nothingSpent: retirement !== null && retirement.receipts.length === 0,
      // A fixed id, so that the server and the browser draw the same first receipt.
      receipts: retirement?.receipts.length ? retirement.receipts : [{ id: "receipt-1", ...EMPTY }],
      note: retirement?.note ?? "", attachments: retirement?.attachments ?? [],
      ...(draft?.values as Partial<RetirementValues> | undefined),
    },
  });
  const { fields, append, remove } = useFieldArray({ control: form.control, name: "receipts", keyName: "key" });
  const addButton = useRef<HTMLButtonElement>(null);
  const saver = useDraft(`retire-${id}`, form, draft?.savedAt ?? null);
  const { receipts = [], nothingSpent } = useWatch({ control: form.control });
  const { errors, isSubmitted } = form.formState;
  const spent = nothingSpent ? 0 : spentOf(receipts.map((receipt) => ({ amount: receipt.amount ?? null })));
  const balance = balanceText(amount, spent);
  const arrayError = errors.receipts?.message ?? errors.receipts?.root?.message;

  const { submit, problems, failure, isBusy } = useSubmit(form, async (values) => {
    saver.stop();
    try {
      const { data } = await retireAdvance(id, { ...values, receipts: values.nothingSpent ? [] : values.receipts.map(({ id: receiptId, date, description, amount: paid }): Receipt => ({ id: receiptId, date: date!, description, amount: paid! })) });
      await saver.clear();
      queryClient.setQueryData(queries.approval(id).queryKey, { data });
      void queryClient.invalidateQueries({ queryKey: ["requisitions"] });
      void queryClient.invalidateQueries({ queryKey: ["approvals", "mine"] });
      router.push(`/requisitions/${id}?retired=1`);
    } catch (problem) {
      saver.resume();
      throw problem;
    }
  });

  return (
    <div className="grid items-start gap-4 sm:gap-6 lg:grid-cols-[minmax(0,720px)_20rem]">
      <form noValidate onSubmit={submit} aria-label="Retire cash advance" className="flex min-w-0 flex-col gap-5">
        <FormProblems problems={problems} failure={failure} />
        {returned && <Notice tone="warning"><p className="font-medium">{returned.by} returned your receipts:</p><p>{returned.comment}</p></Notice>}
        <p>You received {formatMoney(amount)} on {formatDate(releasedOn)}. Account for it by {formatDate(advance.retireBy)}.</p>
        <Checkbox {...form.register("nothingSpent", { onChange: () => isSubmitted && void form.trigger() })}>None of the money was spent</Checkbox>
        {!nothingSpent && (
          <>
            <section id={fieldId("receipts")} tabIndex={-1} aria-labelledby="receipts-title" className="flex flex-col gap-3 outline-none">
              <h2 id="receipts-title" className="type-section-title">Receipts</h2>
              {arrayError && <p className="type-small text-destructive">{arrayError}</p>}
              <ol className="flex flex-col gap-3">
                {fields.map((field, index) => (
                  <li key={field.key} className="flex flex-col gap-3 rounded-lg border bg-card p-4">
                    <div className="flex items-center justify-between gap-3">
                      <h3 className="font-medium">Receipt {index + 1}</h3>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Remove receipt ${index + 1}`}
                        onClick={() => {
                          remove(index);
                          addButton.current?.focus();
                        }}
                      >
                        <Trash2Icon aria-hidden />
                      </Button>
                    </div>
                    <TextField form={form} name={`receipts.${index}.description`} label="What was bought" />
                    <div className="grid items-start gap-3 sm:grid-cols-2">
                      <BoundDateField form={form} name={`receipts.${index}.date`} label="Date on the receipt" min={releasedOn} max={todayInLagos()} />
                      <MoneyField form={form} name={`receipts.${index}.amount`} label="Amount" />
                    </div>
                  </li>
                ))}
              </ol>
              <Button ref={addButton} variant="outline" className="w-fit" onClick={() => append({ id: crypto.randomUUID(), ...EMPTY }, { focusName: `receipts.${fields.length}.description` })}>
                <PlusIcon aria-hidden /> Add receipt
              </Button>
            </section>
            <AttachmentsField
              id={fieldId("attachments")}
              label="Photos or scans of the receipts"
              maxFiles={10}
              initial={form.getValues("attachments")}
              onChange={(files) => form.setValue("attachments", files, { shouldDirty: true, shouldValidate: true })}
              error={errors.attachments?.message}
            />
          </>
        )}
        <LongTextField form={form} name="note" label="Note" optional />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button type="submit" disabled={isBusy}>{isBusy ? "Sending…" : "Send to Group Finance"}</Button>
          <DraftStatus savedAt={saver.savedAt} hasFailed={saver.hasFailed} />
        </div>
      </form>
      <SummaryPanel title="Your advance" rows={[{ label: "Advance", value: formatMoney(amount) }, { label: "Spent", value: formatMoney(spent) }]} total={{ label: balance.label, value: formatMoney(balance.amount) }}>
        <p className="text-muted-foreground">Group Finance settles the balance with you when they accept your receipts.</p>
      </SummaryPanel>
    </div>
  );
}
