"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";
import { type DataColumn, DataTable } from "@/components/shared/data-table";
import { DetailsList } from "@/components/shared/details-list";
import { Field } from "@/components/shared/field";
import { FormDialog, LongTextField } from "@/components/shared/form-parts";
import { Notice } from "@/components/shared/notice";
import { PageHeader } from "@/components/shared/page-header";
import { RadioOption } from "@/components/shared/radio-option";
import { StatusTabs } from "@/components/shared/status-tabs";
import { useSession } from "@/components/shell/session-context";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { useListParams } from "@/hooks/use-list-params";
import { useSettled } from "@/hooks/use-settled";
import { useSubmit } from "@/hooks/use-submit";
import { keepAccessOf, reviewAccess } from "@/lib/api/admin";
import { queries } from "@/lib/api/queries";
import type { AccessReviewRow } from "@/lib/api/types";
import { formatDate, formatNumber } from "@/lib/format";
import { SensitiveMark } from "../access-list";
import { useAdmin } from "../messages";
import { REVIEW_TABS, readReviewQuery } from "./read-query";

const LABELS = { open: "To check", sensitive: "Sensitive", conflicts: "Conflicts", done: "Checked" } as const;
/** Everyone else can be confirmed together. These have to be looked at one by one. */
const isSimple = (row: AccessReviewRow) => !row.isMe && !row.hasSensitive && row.conflicts.length === 0 && row.decision === null;

export function AccessReviewsScreen() {
  const { can } = useSession();
  const { params, update, addressOf } = useListParams();
  const { done, run } = useAdmin();
  const [text, setText] = useState("");
  const query = readReviewQuery(params, useSettled(text.trim()));
  const reviews = useQuery({ ...queries.accessReviews(query), placeholderData: keepPreviousData });
  const [chosen, setChosen] = useState<string[]>([]);
  const [open, setOpen] = useState<AccessReviewRow | null>(null);
  const [isKeeping, setIsKeeping] = useState(false);
  const mayReview = can("admin.reviews.edit");
  const rows = reviews.data?.data;
  const meta = reviews.data?.meta;
  const simple = rows?.filter(isSimple).map(({ id }) => id) ?? [];
  // People who left the list are no longer chosen.
  const ticked = chosen.filter((id) => simple.includes(id));
  const columns: DataColumn<AccessReviewRow>[] = [
    { id: "name", header: "Name", cell: (row) => mayReview && isSimple(row)
      ? <Checkbox checked={ticked.includes(row.id)} onChange={(event) => setChosen(event.target.checked ? [...ticked, row.id] : ticked.filter((id) => id !== row.id))}>{row.name}</Checkbox>
      : <span className="inline-flex min-h-8 items-center">{row.name}{row.isMe && " (you)"}</span> },
    { id: "job", header: "Job title", cell: (row) => row.jobTitle }, { id: "place", header: "Works at", cell: (row) => row.place },
    { id: "roles", header: "Roles", cell: (row) => <span className="flex flex-wrap items-center gap-x-2 gap-y-1 max-sm:justify-end">{row.roles.join(", ") || "None"}{row.hasSensitive && <SensitiveMark />}{row.conflicts.length > 0 && <SensitiveMark text="Conflict" />}</span> },
    query.tab === "done"
      ? { id: "result", header: "Result", cell: (row) => <>{row.decision === "keep" ? "Still needed" : "Has to change"}, {row.decidedBy}{row.note && <span className="type-small block text-muted-foreground">{row.note}</span>}</> }
      : { id: "check", header: "Check", cell: (row) => row.isMe ? <span className="text-muted-foreground">Another Super Admin</span> : mayReview ? <Button variant="outline" aria-label={`Check ${row.name}`} onClick={() => setOpen(row)}>Check</Button> : "Not yet" },
  ];
  const keep = async () => {
    setIsKeeping(true);
    await run(() => keepAccessOf(ticked), `The access of ${formatNumber(ticked.length)} ${ticked.length === 1 ? "person" : "people"} is confirmed.`);
    setChosen([]);
    setIsKeeping(false);
  };
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Access reviews" description="Every 3 months, a Super Admin confirms that each person still needs their access." />
      {meta && (
        <div className="flex flex-col gap-2 rounded-lg border bg-card p-4 sm:p-5">
          <p className="flex flex-wrap items-baseline justify-between gap-x-4"><span className="type-section-title">{meta.round.name}</span><span>{meta.round.isOverdue ? <span className="font-medium text-destructive">Overdue since {formatDate(meta.round.dueOn)}</span> : `Finish by ${formatDate(meta.round.dueOn)}`}</span></p>
          <progress className="h-2 w-full" max={meta.round.total || 1} value={meta.counts.done} aria-label="People checked" />
          <p className="text-muted-foreground tabular-nums">{formatNumber(meta.counts.done)} of {formatNumber(meta.round.total)} people checked</p>
        </div>
      )}
      <StatusTabs label="Access reviews" value={query.tab} tabs={REVIEW_TABS.map((tab) => ({ value: tab, label: LABELS[tab], count: meta?.counts[tab] }))} hrefFor={(tab) => addressOf({ tab: tab === "open" ? null : tab })} onChange={(tab) => { setChosen([]); update({ tab: tab === "open" ? null : tab }); }} />
      <div className="sm:w-72"><Field label="Find a person">{(control) => <Input {...control} type="search" autoComplete="off" value={text} onChange={(event) => { setText(event.target.value); if (query.page) update({}, { replace: true }); }} />}</Field></div>
      {mayReview && simple.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Checkbox checked={ticked.length === simple.length} onChange={(event) => setChosen(event.target.checked ? simple : [])}>Everyone on this page without sensitive access or conflicts</Checkbox>
          <Button disabled={ticked.length === 0 || isKeeping} onClick={keep}>{isKeeping ? "Saving…" : ticked.length === 0 ? "Confirm access" : `Confirm access of ${formatNumber(ticked.length)}`}</Button>
        </div>
      )}
      <DataTable
        label="Access reviews" columns={columns} rows={rows} meta={meta} rowId={({ id }) => id} isLoading={reviews.isPending} isRefreshing={reviews.isPlaceholderData} error={reviews.data ? null : reviews.error} onRetry={() => void reviews.refetch()} sort={null} onSortChange={() => undefined}
        onPageChange={(page) => { setChosen([]); update({ page: page > 1 ? page : null }); }} empty={query.tab === "done" ? "Nobody has been checked in this round yet." : "Everyone here has been checked."} activeFilters={query.search ? [`“${query.search}”`] : []} onClearFilters={() => setText("")}
      />
      {open && <CheckDialog key={open.id} row={open} onClose={() => setOpen(null)} onDone={(message) => { setOpen(null); done(message); }} />}
    </div>
  );
}

const schema = z.object({ decision: z.enum(["keep", "change"], { error: "Choose what to do." }), note: z.string().trim().max(500, "Shorten the note to 500 characters or fewer.") })
  .refine(({ decision, note }) => decision !== "change" || note !== "", { path: ["note"], message: "Write what has to change.", when: () => true });
function CheckDialog({ row, onClose, onDone }: { row: AccessReviewRow; onClose: () => void; onDone: (text: string) => void }) {
  const form = useForm<{ decision: "keep" | "change" | ""; note: string }>({ resolver: zodResolver(schema) as never, mode: "onTouched", shouldFocusError: false, defaultValues: { decision: "", note: "" } });
  const { submit, ...state } = useSubmit(form, async ({ decision, note }) => {
    await reviewAccess(row.id, { decision: decision as "keep" | "change", note });
    onDone(decision === "keep" ? `The access of ${row.name} is confirmed.` : `${row.name} is marked. Now change their roles on their account page.`);
  });
  return (
    <FormDialog open onOpenChange={(isOpen) => !isOpen && onClose()} title={`Check the access of ${row.name}`} description={`${row.jobTitle}, ${row.place}`} submitLabel="Save check" busyLabel="Saving…" onSubmit={submit} {...state}>
      <DetailsList rows={[["Roles", row.roles.join(", ")], ["Sensitive access", row.hasSensitive ? "Yes" : "No"]]} />
      {row.conflicts.length > 0 && <Notice tone="warning"><ul className="flex flex-col gap-1">{row.conflicts.map(({ explanation, reason }) => <li key={explanation}>{explanation}{reason ? ` Reason given: ${reason}` : " Nobody has written a reason."}</li>)}</ul></Notice>}
      <p><Link href={`/admin/users/${row.id}`} className="text-primary underline underline-offset-2">See everything this person can do</Link></p>
      <Controller
        control={form.control} name="decision"
        render={({ field, fieldState }) => (
          <fieldset>
            <legend className="mb-1.5 font-medium">Does this person still need this access?</legend>
            <div className="divide-y overflow-hidden rounded-lg border">
              <RadioOption name="decision" isChosen={field.value === "keep"} onChoose={() => field.onChange("keep")}>Yes, keep it</RadioOption>
              <RadioOption name="decision" isChosen={field.value === "change"} onChoose={() => field.onChange("change")}>No, it has to change</RadioOption>
            </div>
            {fieldState.error && <p role="alert" className="type-small mt-1.5 text-destructive">{fieldState.error.message}</p>}
          </fieldset>
        )}
      />
      <LongTextField form={form} name="note" label="Note" hint="Say what has to change, or why the access is still needed." />
    </FormDialog>
  );
}
