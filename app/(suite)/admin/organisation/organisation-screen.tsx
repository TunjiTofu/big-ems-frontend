"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DetailsList } from "@/components/shared/details-list";
import { Field } from "@/components/shared/field";
import { FormDialog, TextField } from "@/components/shared/form-parts";
import { PageHeader } from "@/components/shared/page-header";
import { QueryView } from "@/components/shared/query-view";
import { EmptyState, TableSkeleton } from "@/components/shared/states";
import { useSession } from "@/components/shell/session-context";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useListParams } from "@/hooks/use-list-params";
import { useSubmit } from "@/hooks/use-submit";
import { addDepartment, closePlace, openPlace, renamePlace } from "@/lib/api/admin";
import { queries } from "@/lib/api/queries";
import type { OrgNodeDetail } from "@/lib/api/types";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useAdmin } from "../messages";

const KIND_NAMES: Record<OrgNodeDetail["kind"], string> = { division: "Group", office: "Office", unit: "Business unit", university: "University", school: "School", department: "Department" };
const TAKES_DEPARTMENTS = ["unit", "school", "university"];
const people = (count: number) => (count === 0 ? "Nobody" : `${formatNumber(count)} ${count === 1 ? "person" : "people"}`);

export function OrganisationScreen() {
  const { can } = useSession();
  const { params, update, addressOf } = useListParams();
  const organisation = useQuery(queries.organisation());
  const [search, setSearch] = useState("");
  const [showsClosed, setShowsClosed] = useState(false);
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Organisation" primaryAction={can("admin.organisation.create") && <Link href="/admin/organisation/new" className={buttonVariants()}>Add a unit</Link>} />
      <QueryView query={organisation} skeleton={<TableSkeleton />}>
        {({ data: nodes }) => {
          const open = nodes.find(({ id }) => id === params.get("place"));
          const words = search.trim().toLowerCase();
          const matches = nodes.filter((node) => (showsClosed || !node.isClosed) && node.name.toLowerCase().includes(words));
          // A match keeps the places above it in view, so that it is clear where it belongs.
          const shown = nodes.filter((node) => matches.some((match) => match.path === node.path || match.path.startsWith(`${node.path}.`)));
          return (
            <>
              <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
                <div className="w-full sm:w-72"><Field label="Find a place">{(control) => <Input {...control} type="search" autoComplete="off" value={search} onChange={(event) => setSearch(event.target.value)} />}</Field></div>
                {nodes.some(({ isClosed }) => isClosed) && <Checkbox checked={showsClosed} onChange={(event) => setShowsClosed(event.target.checked)}>Show closed places</Checkbox>}
              </div>
              <div className="rounded-lg border bg-card">
                {shown.length === 0 ? <EmptyState action={{ label: "Clear the search", onClick: () => setSearch("") }}>No place has this name.</EmptyState> : <Branch nodes={shown} parentId={null} depth={0} addressOf={(place) => addressOf({ place })} />}
              </div>
              {open && <PlaceDialog key={open.id} node={open} parent={nodes.find(({ id }) => id === open.parentId)} onClose={() => update({ place: null })} />}
            </>
          );
        }}
      </QueryView>
    </div>
  );
}

function Branch({ nodes, parentId, depth, addressOf }: { nodes: OrgNodeDetail[]; parentId: string | null; depth: number; addressOf: (id: string) => string }) {
  const children = nodes.filter((node) => node.parentId === parentId);
  if (children.length === 0) return null;
  return (
    <ul className={cn(depth > 0 && "border-t")}>
      {children.map((node) => (
        <li key={node.id} className="border-b last:border-b-0">
          <div className="flex items-center gap-x-4 py-1.5 pr-4 hover:bg-accent/50" style={{ paddingInlineStart: `${1 + depth * 1.25}rem` }}>
            <Link href={addressOf(node.id)} scroll={false} className={cn("inline-flex min-h-11 min-w-0 flex-1 items-center rounded-sm text-primary hover:underline sm:min-h-8", depth < 2 && "font-medium")}>{node.name}</Link>
            {node.isClosed && <span className="type-small rounded-sm bg-neutral px-1.5 py-0.5 text-neutral-foreground">Closed</span>}
            <span className="type-small w-20 shrink-0 text-right whitespace-nowrap text-muted-foreground tabular-nums">{people(node.people)}</span>
            <span className="type-small w-48 truncate text-muted-foreground max-lg:hidden">{node.manager?.name}</span>
          </div>
          <Branch nodes={nodes} parentId={node.id} depth={depth + 1} addressOf={addressOf} />
        </li>
      ))}
    </ul>
  );
}

type Mode = "details" | "rename" | "department" | "close";
function PlaceDialog({ node, parent, onClose }: { node: OrgNodeDetail; parent: OrgNodeDetail | undefined; onClose: () => void }) {
  const { can } = useSession();
  const { done, run } = useAdmin();
  const [mode, setMode] = useState<Mode>("details");
  const mayEdit = can("admin.organisation.edit");
  const finish = (text: string) => {
    onClose();
    done(text);
  };
  if (mode === "rename") {
    return <NameDialog title={`Rename ${node.name}`} description="The new name shows everywhere at once, also on old records." submitLabel="Save name" name={node.name} onClose={() => setMode("details")} save={async (name) => { await renamePlace(node.id, name); finish(`${node.name} is now called ${name}.`); }} />;
  }
  if (mode === "department") {
    return <NameDialog title={`Add a department to ${node.name}`} description="People can then be placed in it, and roles can cover it." submitLabel="Add department" name="" onClose={() => setMode("details")} save={async (name) => { await addDepartment({ parentId: node.id, name }); finish(`${name} is now a department of ${node.name}.`); }} />;
  }
  if (mode === "close") {
    return (
      <ConfirmDialog open onOpenChange={(isOpen) => !isOpen && setMode("details")} title={`Close ${node.name}?`} confirmLabel="Close it" cancelLabel="Keep it open" onConfirm={async () => { await closePlace(node.id); finish(`${node.name} is closed. Its records stay.`); }}>
        Nobody can be placed in it, and it leaves every list. All its records stay, and you can open it again.
      </ConfirmDialog>
    );
  }
  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent showCloseButton={false}>
        <DialogHeader><DialogTitle>{node.name}</DialogTitle></DialogHeader>
        <DetailsList
          rows={[
            ["Kind", KIND_NAMES[node.kind]], ["Belongs to", parent?.name], ["Template", node.template], ["In charge", node.manager && (can("admin.users.view") ? <Link href={`/admin/users/${node.manager.id}`} className="text-primary hover:underline">{node.manager.name}</Link> : node.manager.name)],
            ["People", people(node.people)], ["Works in shifts", node.kind === "unit" && (node.shiftBased ? "Yes" : "No")], ["State", node.isClosed ? "Closed" : "Open"],
          ]}
        />
        <div className="flex flex-wrap gap-2">
          {can("admin.organisation.create") && !node.isClosed && TAKES_DEPARTMENTS.includes(node.kind) && <Button variant="outline" onClick={() => setMode("department")}>Add a department</Button>}
          {mayEdit && node.parentId && <Button variant="outline" onClick={() => setMode("rename")}>Rename</Button>}
          {mayEdit && node.isClosed && <Button variant="outline" onClick={() => { onClose(); void run(() => openPlace(node.id), `${node.name} is open again.`); }}>Open again</Button>}
          {mayEdit && !node.isClosed && !node.closeProblem && <Button variant="outline" onClick={() => setMode("close")}>Close</Button>}
        </div>
        {mayEdit && !node.isClosed && node.closeProblem && <p className="type-small text-muted-foreground">It cannot be closed now. {node.closeProblem}</p>}
        <DialogFooter><Button variant="outline" onClick={onClose}>Go back</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const nameSchema = z.object({ name: z.string().trim().min(1, "Enter a name.").max(60, "Shorten the name to 60 characters or fewer.") });
function NameDialog({ title, description, submitLabel, name, onClose, save }: { title: string; description: string; submitLabel: string; name: string; onClose: () => void; save: (name: string) => Promise<void> }) {
  const form = useForm({ resolver: zodResolver(nameSchema), mode: "onTouched", shouldFocusError: false, defaultValues: { name } });
  const { submit, ...state } = useSubmit(form, (values) => save(values.name));
  return (
    <FormDialog open onOpenChange={(isOpen) => !isOpen && onClose()} title={title} description={description} submitLabel={submitLabel} busyLabel="Saving…" onSubmit={submit} {...state}>
      <TextField form={form} name="name" label="Name" />
    </FormDialog>
  );
}
