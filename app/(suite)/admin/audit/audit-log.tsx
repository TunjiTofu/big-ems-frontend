"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { type DataColumn, DataTable } from "@/components/shared/data-table";
import { DateField } from "@/components/shared/date-range-picker";
import { DetailsList } from "@/components/shared/details-list";
import { Field } from "@/components/shared/field";
import { FilterRow, FilterSelect } from "@/components/shared/list-filters";
import { PageHeader } from "@/components/shared/page-header";
import { PersonPicker } from "@/components/shared/person-picker";
import { RelativeTime } from "@/components/shared/relative-time";
import { useSession } from "@/components/shell/session-context";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useListParams } from "@/hooks/use-list-params";
import { useSettled } from "@/hooks/use-settled";
import { listAccounts, listAudit } from "@/lib/api/admin";
import { queries } from "@/lib/api/queries";
import type { AuditEntry, AuditQuery, PersonChoice } from "@/lib/api/types";
import { downloadCsv, listAll, toCsv } from "@/lib/csv";
import { todayInLagos } from "@/lib/dates";
import { formatDate, formatDateTime, formatNumber } from "@/lib/format";
import { AUDIT_MODULES, readAuditQuery } from "./read-query";

const by = (entry: AuditEntry) => entry.person?.name ?? "BIG-EMS";

/** Read-only for everybody: the API has no address that changes or deletes an entry. */
export function AuditScreen() {
  const { can } = useSession();
  const { params, update } = useListParams();
  const [text, setText] = useState("");
  const [person, setPerson] = useState<PersonChoice | null>(null);
  const [open, setOpen] = useState<AuditEntry | null>(null);
  const today = todayInLagos();
  const query: AuditQuery = { ...readAuditQuery(params), search: useSettled(text.trim()) || undefined, personId: person?.id };
  const audit = useQuery({ ...queries.audit(query), placeholderData: keepPreviousData });
  const columns: DataColumn<AuditEntry>[] = [
    { id: "at", header: "When", cell: (entry) => <span className="whitespace-nowrap tabular-nums">{formatDateTime(entry.at)}</span> },
    { id: "person", header: "Who", cell: by },
    { id: "action", header: "What", cell: (entry) => entry.action },
    { id: "record", header: "Record", cell: (entry) => <span className="wrap-anywhere">{entry.record ?? "None"}</span> },
    { id: "module", header: "Module", cell: (entry) => AUDIT_MODULES[entry.module] },
    { id: "changes", header: "Changes", cell: (entry) => <Button variant="ghost" aria-label={`Details: ${entry.action}, ${entry.record ?? by(entry)}, ${formatDateTime(entry.at)}`} onClick={() => setOpen(entry)}>Details{entry.changes.length > 0 && ` (${formatNumber(entry.changes.length)})`}</Button> },
  ];
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Audit log" description="Who did what, and when. Nobody can change or delete an entry." />
      <FilterRow>
        <div className="col-span-full sm:w-56"><Field label="Search">{(control) => <Input {...control} type="search" autoComplete="off" placeholder="Reference or action" value={text} onChange={(event) => { setText(event.target.value); if (query.page) update({}, { replace: true }); }} />}</Field></div>
        <FilterSelect label="Module" value={query.module ?? ""} options={[{ value: "", label: "All modules" }, ...Object.entries(AUDIT_MODULES).map(([value, label]) => ({ value, label }))]} onChange={(next) => update({ module: next })} />
        {can("admin.users.view") && (
          <div className="max-sm:col-span-full sm:w-56">
            <Field label="Person">
              {(control) => <PersonPicker control={control} source="accounts" value={person} onChange={(next) => { setPerson(next); if (query.page) update({}, { replace: true }); }} search={async (search, signal) => (await listAccounts({ search, perPage: 10 }, { signal })).data.map(({ id, name, staffNo, jobTitle, place }) => ({ id, name, staffNo, jobTitle, unit: place }))} />}
            </Field>
          </div>
        )}
        <div className="max-sm:col-span-full sm:w-44"><DateField label="From" value={query.from ?? null} max={query.to ?? today} onChange={(from) => update({ from })} /></div>
        <div className="max-sm:col-span-full sm:w-44"><DateField label="To" value={query.to ?? null} min={query.from} max={today} onChange={(to) => update({ to })} /></div>
      </FilterRow>
      <DataTable
        label="Audit log" columns={columns} rows={audit.data?.data} meta={audit.data?.meta} rowId={({ id }) => id} isLoading={audit.isPending} isRefreshing={audit.isPlaceholderData} error={audit.data ? null : audit.error} onRetry={() => void audit.refetch()} sort={null} onSortChange={() => undefined}
        onPageChange={(page) => update({ page: page > 1 ? page : null })} empty="Nothing has been written down yet."
        activeFilters={[query.search && `“${query.search}”`, query.module && AUDIT_MODULES[query.module], person?.name, query.from && `from ${formatDate(query.from)}`, query.to && `to ${formatDate(query.to)}`].filter((item): item is string => Boolean(item))}
        onClearFilters={() => { setText(""); setPerson(null); update({ module: null, from: null, to: null }); }}
        onExport={async () => downloadCsv("audit-log.csv", toCsv(["When (UTC)", "Who", "What", "Record", "Module", "IP address", "Changes"], (await listAll((page) => listAudit({ ...query, page, perPage: 100 }))).map((entry) => [entry.at, by(entry), entry.action, entry.record ?? "", AUDIT_MODULES[entry.module], entry.ip, entry.changes.map(({ field, before, after }) => `${field}: ${before ?? "empty"} > ${after ?? "empty"}`).join("; ")])))}
      />
      {open && <EntryDialog entry={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function EntryDialog({ entry, onClose }: { entry: AuditEntry; onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent showCloseButton={false}>
        <DialogHeader><DialogTitle>{entry.action}</DialogTitle></DialogHeader>
        <DetailsList rows={[["When", <RelativeTime key="at" value={entry.at} />], ["Who", by(entry)], ["Record", entry.record], ["Module", AUDIT_MODULES[entry.module]], ["IP address", entry.ip]]} />
        {entry.changes.length > 0 ? (
          <ul aria-label="Values before and after" className="flex max-h-80 flex-col gap-2 overflow-y-auto" tabIndex={0}>
            {entry.changes.map(({ field, before, after }) => (
              <li key={field} className="rounded-lg border p-3">
                <p className="font-medium">{field}</p>
                <dl className="mt-1 grid grid-cols-[4rem_minmax(0,1fr)] gap-x-2"><dt className="text-muted-foreground">Before</dt><dd className="break-words">{before ?? "Empty"}</dd><dt className="text-muted-foreground">After</dt><dd className="break-words">{after ?? "Empty"}</dd></dl>
              </li>
            ))}
          </ul>
        ) : <p className="text-muted-foreground">This entry has no values from before and after.</p>}
        <DialogFooter><Button variant="outline" onClick={onClose}>Close</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
