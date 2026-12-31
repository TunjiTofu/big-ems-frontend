"use client";

import { type ReactNode, useCallback, useState } from "react";
import { ApprovalActions, type ApprovalOutcome } from "@/components/shared/approval-actions";
import { ApprovalTrail, ApprovalTrailCompact } from "@/components/shared/approval-trail";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { type DataColumn, DataTable } from "@/components/shared/data-table";
import { DateRangePicker, type DateRangeValue } from "@/components/shared/date-range-picker";
import { Field, FormErrorSummary, focusFirstProblem } from "@/components/shared/field";
import { FileUpload, type Uploader } from "@/components/shared/file-upload";
import { type LineItem, LineItemsEditor, linesTotal } from "@/components/shared/line-items-editor";
import { Money, MoneyInput } from "@/components/shared/money";
import { OrgPicker } from "@/components/shared/org-picker";
import { PageHeader } from "@/components/shared/page-header";
import { type PersonOption, PersonPicker } from "@/components/shared/person-picker";
import { PrintLayout } from "@/components/shared/print-layout";
import { DetailSkeleton, EmptyState, ErrorState, FormSkeleton, NoPermission, TableSkeleton } from "@/components/shared/states";
import { STATUSES, type Status } from "@/components/shared/status";
import { StatusBadge } from "@/components/shared/status-badge";
import { SummaryPanel } from "@/components/shared/summary-panel";
import { Timeline } from "@/components/shared/timeline";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useNow } from "@/hooks/use-now";
import { downloadCsv, toCsv } from "@/lib/csv";
import { ApiError } from "@/lib/api/client";
import { formatMoney } from "@/lib/format";
import type { OrgNode } from "@/lib/api/types";
import { ME, NODES, PEOPLE, ROWS, type SampleRow, sampleTrails } from "./samples";

const slug = (name: string) => name.toLowerCase().replaceAll(" ", "-");

function Section({ name, children }: { name: string; children: ReactNode }) {
  return (
    <section id={slug(name)} aria-labelledby={`${slug(name)}-title`} className="flex scroll-mt-4 flex-col gap-4 border-t pt-6">
      <h2 id={`${slug(name)}-title`} className="type-section-title">{name}</h2>
      {children}
    </section>
  );
}

function Example({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <h3 className="type-small font-medium text-muted-foreground">{label}</h3>
      {children}
    </div>
  );
}

const Card = ({ children }: { children: ReactNode }) => <div className="min-w-0 rounded-lg border bg-card p-4 sm:p-5">{children}</div>;
const nothing = () => {};
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const SECTIONS = [
  "Page header", "Status badge", "Approval trail", "Approval actions", "Data table", "Money", "Form fields", "Date range picker",
  "Person picker", "Organisation picker", "File upload", "Line items editor", "Summary panel", "Timeline", "Confirm dialog",
  "Empty and error states", "Skeletons", "Print layout",
];

export function Gallery() {
  return (
    <main className="mx-auto flex w-full max-w-[1200px] flex-col gap-8 p-4 sm:p-6">
      <div className="flex flex-col gap-3">
        <h1 className="type-page-title">Shared components</h1>
        <nav aria-label="Components">
          <ul className="flex flex-wrap gap-x-4 gap-y-1">
            {SECTIONS.map((name) => (
              <li key={name}>
                <a href={`#${slug(name)}`} className="inline-flex min-h-11 items-center text-primary hover:underline sm:min-h-6">{name}</a>
              </li>
            ))}
          </ul>
        </nav>
      </div>
      <Section name="Page header">
        <Card>
          <PageHeader
            title="Requisition RQ-0031"
            back={{ href: "/dev/components", label: "Requisitions" }}
            status={<StatusBadge status="awaiting_approval" />}
            description="With Group Finance. Nothing for you to do now."
            primaryAction={<Button>Submit request</Button>}
            menu={[{ label: "Print", onSelect: nothing }, { label: "Cancel requisition", onSelect: nothing, destructive: true }]}
          />
        </Card>
      </Section>
      <Section name="Status badge">
        <ul className="flex flex-wrap gap-2">
          <li><StatusBadge status="awaiting_approval" isYourTurn /></li>
          {(Object.keys(STATUSES) as Status[]).map((status) => <li key={status}><StatusBadge status={status} /></li>)}
        </ul>
      </Section>
      <TrailSection />
      <ActionsSection />
      <TableSection />
      <FormSections />
      <OtherSections />
    </main>
  );
}

function TrailSection() {
  const now = useNow() ?? new Date("2027-01-12T09:00:00Z");
  const trails = sampleTrails(now);
  const labels = { yourTurn: "Your turn", overdue: "With someone else, overdue, one step skipped", returned: "Returned, one step signed by a deputy", declined: "Declined" };
  return (
    <Section name="Approval trail">
      <div className="grid items-start gap-5 md:grid-cols-2">
        {(Object.keys(trails) as (keyof typeof trails)[]).map((key) => (
          <Example key={key} label={labels[key]}>
            <Card>
              <div className="mb-4 border-b pb-3"><ApprovalTrailCompact steps={trails[key]} currentPersonId={ME} /></div>
              <ApprovalTrail steps={trails[key]} currentPersonId={ME} />
            </Card>
          </Example>
        ))}
      </div>
    </Section>
  );
}

function ActionsSection() {
  const [outcome, setOutcome] = useState<ApprovalOutcome | null>(null);
  const shared = { record: "requisition RQ-0031", subject: "₦305,000", requesterId: "someone", currentPersonId: ME, approverId: ME, pinned: false };
  return (
    <Section name="Approval actions">
      <Example label="Your turn">
        <ApprovalActions
          nextApprover="Babajide Bamidorofe, Group HR"
          {...shared}
          outcome={outcome}
          onRefresh={nothing}
          onAct={async (action) => {
            await wait(600);
            setOutcome({ action, person: "you", at: new Date().toISOString() });
          }}
        />
        {outcome && <Button variant="outline" className="w-fit" onClick={() => setOutcome(null)}>Start again</Button>}
      </Example>
      <Example label="Someone else has already acted">
        <ApprovalActions nextApprover="Babajide Bamidorofe, Group HR" {...shared} outcome={{ action: "approve", person: "Halima Ibekwusi", at: "2027-01-11T13:05:00Z" }} onAct={async () => {}} onRefresh={nothing} />
      </Example>
      <Example label="The server refuses">
        <ApprovalActions nextApprover="Babajide Bamidorofe, Group HR" {...shared} record="requisition RQ-0032" onRefresh={nothing} onAct={async () => { throw new ApiError(422, "This requisition is over the spending limit."); }} />
      </Example>
      <Example label="Your own request, or someone else's turn">
        <ApprovalActions nextApprover="Babajide Bamidorofe, Group HR" {...shared} requesterId={ME} onAct={async () => {}} onRefresh={nothing} />
        <p className="text-muted-foreground">Nothing shows.</p>
      </Example>
    </Section>
  );
}

const COLUMNS: DataColumn<SampleRow>[] = [
  { id: "reference", header: "Requisition", cell: (row) => row.reference, sortable: true },
  { id: "requester", header: "Requested by", cell: (row) => row.requester },
  { id: "unit", header: "Unit", cell: (row) => row.unit },
  { id: "amount", header: "Amount", cell: (row) => <Money value={row.amount} />, sortable: true, align: "right" },
  { id: "status", header: "Status", cell: (row) => <StatusBadge status={row.status} isYourTurn={row.isYourTurn} /> },
];

function TableSection() {
  const [sort, setSort] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const direction = sort?.startsWith("-") ? -1 : 1;
  const rows = sort?.endsWith("amount")
    ? ROWS.toSorted((a, b) => (a.amount - b.amount) * direction)
    : sort
      ? ROWS.toSorted((a, b) => a.reference.localeCompare(b.reference) * direction)
      : ROWS;
  const shared = {
    label: "Requisitions", columns: COLUMNS, rowId: (row: SampleRow) => row.id, isLoading: false, error: null, onRetry: nothing,
    sort, onSortChange: setSort, onPageChange: setPage, empty: "There are no requisitions yet.", rows: [] as SampleRow[], meta: undefined,
  };
  return (
    <Section name="Data table">
      <Example label="Normal">
        <DataTable
          {...shared}
          rows={rows}
          rowHref={() => "/dev/components#data-table"}
          meta={{ page, perPage: 5, total: 13 }}
          onExport={async () => downloadCsv("requisitions.csv", toCsv(["Requisition", "Amount (NGN)"], ROWS.map((row) => [row.reference, row.amount / 100])))}
        />
      </Example>
      <Example label="Loading"><Card><DataTable {...shared} isLoading /></Card></Example>
      <div className="grid gap-5 md:grid-cols-2">
        <Example label="Empty"><Card><DataTable {...shared} /></Card></Example>
        <Example label="Empty because of filters">
          <Card><DataTable {...shared} activeFilters={["Unit: Bookshop", "Status: Declined"]} onClearFilters={nothing} /></Card>
        </Example>
        <Example label="Error"><Card><DataTable {...shared} error={new ApiError(0, "BIG-EMS could not be reached. Check your connection and try again.")} /></Card></Example>
        <Example label="No permission"><Card><DataTable {...shared} error={new ApiError(403, "")} /></Card></Example>
      </div>
    </Section>
  );
}

const HOLIDAYS = [{ date: "2027-03-26", name: "Good Friday (sample)" }, { date: "2027-03-29", name: "Easter Monday (sample)" }];
const isAnywhere = () => true;

function FormSections() {
  const [amount, setAmount] = useState<number | null>(1_250_000_50);
  const [balance, setBalance] = useState<number | null>(-5_000_00);
  const [purpose, setPurpose] = useState("");
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [range, setRange] = useState<DateRangeValue>({ start: "2027-03-22", end: "2027-04-02" });
  const [backwards, setBackwards] = useState<DateRangeValue>({ start: "2027-01-22", end: "2027-01-11" });
  const [person, setPerson] = useState<PersonOption | null>(null);
  const [nodeId, setNodeId] = useState<string | null>("sm-1");
  const [unitNode, setUnitNode] = useState<string | null>(null);
  const inGuestHouse = useCallback((node: OrgNode) => node.path.startsWith("big.gh"), []);
  const problems = isSubmitted && purpose.trim() === "" ? [{ fieldId: "sample-purpose", message: "Enter a purpose for this requisition." }] : [];

  return (
    <>
      <Section name="Money">
        <div className="flex flex-wrap gap-6">
          <Example label="Whole naira"><Money value={305_000_00} /></Example>
          <Example label="With kobo"><Money value={305_000_50} /></Example>
          <Example label="No price"><Money value={null} /></Example>
        </div>
        <div className="grid max-w-[720px] gap-4 sm:grid-cols-2">
          <Field label="Amount" hint={amount === null ? "Nothing entered" : `Saved as ${amount} kobo`}>{(control) => <MoneyInput {...control} value={amount} onChange={setAmount} />}</Field>
          <Field label="Adjustment" hint="Negative numbers allowed">{(control) => <MoneyInput {...control} allowNegative value={balance} onChange={setBalance} />}</Field>
          <Field label="Unit cost" error="Enter a price above zero.">{(control) => <MoneyInput {...control} value={0} onChange={nothing} />}</Field>
        </div>
      </Section>
      <Section name="Form fields">
        <form
          noValidate
          className="flex max-w-[720px] flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            setIsSubmitted(true);
            if (purpose.trim() === "") focusFirstProblem([{ fieldId: "sample-purpose", message: "" }]);
          }}
        >
          <FormErrorSummary problems={problems} />
          <Field id="sample-purpose" label="Purpose" hint="What the items are for" error={problems[0]?.message}>
            {(control) => <Input {...control} value={purpose} onChange={(event) => setPurpose(event.target.value)} />}
          </Field>
          <Field label="Reason" optional>{(control) => <Input {...control} />}</Field>
          <Button type="submit" className="w-fit">Submit requisition</Button>
        </form>
      </Section>
      <Section name="Date range picker">
        <div className="flex max-w-[720px] flex-col gap-6">
          <Example label="Normal, with two public holidays"><DateRangePicker value={range} onChange={setRange} holidays={HOLIDAYS} /></Example>
          <Example label="End before start"><DateRangePicker value={backwards} onChange={setBackwards} /></Example>
        </div>
      </Section>
      <Section name="Person picker">
        <div className="grid max-w-[720px] gap-4 sm:grid-cols-2">
          <Field label="Relief officer" hint={person ? `Chosen: ${person.staffNo}` : "Two people here share a name"}>
            {(control) => (
              <PersonPicker
                control={control}
                source="gallery"
                value={person}
                onChange={setPerson}
                search={async (query) => {
                  await wait(400);
                  const wanted = query.toLowerCase();
                  return PEOPLE.filter(({ name, staffNo }) => `${name} ${staffNo}`.toLowerCase().includes(wanted));
                }}
              />
            )}
          </Field>
          <Field label="Deputy" hint="The list fails to load">
            {(control) => <PersonPicker control={control} source="gallery-failing" value={null} onChange={nothing} search={async () => { throw new ApiError(422, "No"); }} />}
          </Field>
        </div>
      </Section>
      <Section name="Organisation picker">
        <div className="grid max-w-[720px] gap-4 sm:grid-cols-2">
          <Field label="Unit or department" hint="Whole group in scope">
            {(control) => <OrgPicker control={control} nodes={NODES} isInScope={isAnywhere} value={nodeId} onChange={setNodeId} />}
          </Field>
          <Field label="Department" hint="Guest house only in scope">
            {(control) => <OrgPicker control={control} nodes={NODES} isInScope={inGuestHouse} value={unitNode} onChange={setUnitNode} />}
          </Field>
        </div>
      </Section>
    </>
  );
}

/** Fails the first time for each file, so that "Try again" can be tried. */
function createSampleUploader(): Uploader {
  const seen = new Set<File>();
  return async (file, { onProgress, signal }) => {
    for (let percent = 0; percent <= 100; percent += 20) {
      if (signal.aborted) break;
      onProgress(percent);
      await wait(150);
      if (percent === 60 && !seen.has(file)) {
        seen.add(file);
        throw new Error("Dropped");
      }
    }
    return { id: file.name, name: file.name };
  };
}

function OtherSections() {
  const now = useNow() ?? new Date("2027-01-12T09:00:00Z");
  const [upload] = useState(createSampleUploader);
  const [uploadCount, setUploadCount] = useState(0);
  const [lines, setLines] = useState<LineItem[]>([
    { id: "a", itemId: null, item: "Printer paper", quantity: 10, unitOfMeasure: "Ream", unitCost: 4_500_00 },
    { id: "b", itemId: null, item: "", quantity: null, unitOfMeasure: "", unitCost: null },
  ]);
  const [isConfirming, setIsConfirming] = useState(false);
  const total = linesTotal(lines);
  const limit = 50_000_00;
  return (
    <>
      <Section name="File upload">
        <div className="max-w-[720px]">
          <FileUpload label="Attachments" optional types={["pdf", "jpg", "png"]} maxMegabytes={10} maxFiles={3} upload={upload} onChange={(files) => setUploadCount(files.length)} />
          <p className="type-small mt-2 text-muted-foreground">Uploaded: {uploadCount}. In this example each file fails once.</p>
        </div>
      </Section>
      <Section name="Line items editor">
        <LineItemsEditor lines={lines} onChange={setLines} errors={{ b: { item: "Enter an item or remove this line." } }} />
      </Section>
      <Section name="Summary panel">
        <div className="grid items-start gap-5 md:grid-cols-2">
          <Example label="Follows the line items above">
            <SummaryPanel
              pinned={false}
              title="Summary"
              rows={[
                { label: "Spending limit left", value: formatMoney(limit) },
                total > limit
                  ? { label: "Over the limit by", value: formatMoney(total - limit), isProblem: true }
                  : { label: "Left after this request", value: formatMoney(limit - total) },
              ]}
              total={{ label: "Total", value: <Money value={total} /> }}
            >
              <p><strong>This will go to:</strong> Unit Manager → Group Finance</p>
            </SummaryPanel>
          </Example>
          <Example label="Over the limit">
            <SummaryPanel pinned={false} title="Summary" rows={[{ label: "Over the limit by", value: "₦12,000", isProblem: true }]} total={{ label: "Total", value: "₦62,000", isProblem: true }} />
          </Example>
        </div>
      </Section>
      <Section name="Timeline">
        <Card>
          <Timeline
            events={[
              { id: "1", title: "Moved from Checkout to Stockroom", person: "Babajide Bamidorofe", at: new Date(now.getTime() - 5 * 3_600_000).toISOString(), detail: "Reason: cover for a vacancy" },
              { id: "2", title: "Contract renewed", person: "Babajide Bamidorofe", at: "2026-06-01T09:00:00Z" },
            ]}
          />
        </Card>
      </Section>
      <Section name="Confirm dialog">
        <Button variant="destructive" className="w-fit" onClick={() => setIsConfirming(true)}>Cancel leave request</Button>
        <ConfirmDialog open={isConfirming} onOpenChange={setIsConfirming} title="Cancel leave request LV-0021?" confirmLabel="Cancel request" cancelLabel="Keep request" onConfirm={async () => { await wait(600); }}>
          Your leave for 11–22 Jan 2027 will not go ahead. You cannot undo this.
        </ConfirmDialog>
      </Section>
      <Section name="Empty and error states">
        <div className="grid gap-5 md:grid-cols-3">
          <Card><EmptyState action={{ label: "Request leave", onClick: nothing }}>You have no leave requests.</EmptyState></Card>
          <Card><ErrorState error={null} onRetry={nothing} /></Card>
          <Card><NoPermission /></Card>
        </div>
      </Section>
      <Section name="Skeletons">
        <Example label="List"><TableSkeleton rowCount={3} /></Example>
        <Example label="Detail page"><DetailSkeleton /></Example>
        <Example label="Form"><FormSkeleton fieldCount={2} /></Example>
      </Section>
      <Section name="Print layout">
        <PrintLayout
          organisation="guest-house"
          title="Administrative guest payment voucher"
          reference="0054"
          verifyUrl="https://example.com/verify/sample"
          signatures={[
            { role: "Head of Department", name: "Adaora Kalunwere", signedAt: "11 Jan 2027, 14:05" },
            { role: "Dean", name: null, signedAt: null },
          ]}
        >
          <p>The document&apos;s own content goes here.</p>
        </PrintLayout>
        <PrintLayout organisation="big" title="Leave approval letter" reference="LV-0021" verifyUrl="https://example.com/verify/sample" signatures={[{ role: "Group HR", name: "Babajide Bamidorofe", signedAt: "11 Jan 2027, 14:05" }]}>
          <p>The document&apos;s own content goes here.</p>
        </PrintLayout>
      </Section>
    </>
  );
}
