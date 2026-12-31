"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Notice } from "@/components/shared/notice";
import { PageHeader } from "@/components/shared/page-header";
import { QueryView } from "@/components/shared/query-view";
import { SectionCard } from "@/components/shared/section-card";
import { DetailSkeleton } from "@/components/shared/states";
import { StatusBadge } from "@/components/shared/status-badge";
import { Timeline } from "@/components/shared/timeline";
import { useSession } from "@/components/shell/session-context";
import { Button, buttonVariants } from "@/components/ui/button";
import { bringRoleBack, deleteRole, retireRole } from "@/lib/api/admin";
import { queries } from "@/lib/api/queries";
import type { RoleDetail } from "@/lib/api/types";
import { formatNumber } from "@/lib/format";
import { AccessList } from "../../access-list";
import { useAdmin } from "../../messages";

export function RoleScreen({ id }: { id: string }) {
  const role = useQuery(queries.role(id));
  return <QueryView query={role} skeleton={<DetailSkeleton />}>{({ data }) => <Loaded role={data} />}</QueryView>;
}

const FEW = 10;
function Loaded({ role }: { role: RoleDetail }) {
  const { can } = useSession();
  const { done, run } = useAdmin();
  const router = useRouter();
  const [open, setOpen] = useState<"retire" | "delete" | null>(null);
  const [showsAll, setShowsAll] = useState(false);
  const mayEdit = can("admin.roles.edit");
  const holders = showsAll ? role.holders : role.holders.slice(0, FEW);
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={role.name} description={role.description} back={{ href: "/admin/roles", label: "Roles" }} status={role.retired && <StatusBadge status="role_retired" />}
        primaryAction={mayEdit && !role.changeProblem && <Link href={`/admin/roles/${role.id}/edit`} className={buttonVariants()}>Change role</Link>}
        menu={[
          ...(can("admin.roles.create") ? [{ label: "Copy role", onSelect: () => router.push(`/admin/roles/new?from=${role.id}`) }] : []),
          ...(mayEdit && role.retired ? [{ label: "Bring back", onSelect: () => void run(() => bringRoleBack(role.id), `${role.name} can be given to people again.`) }] : []),
          ...(mayEdit && !role.retired && !role.retireProblem ? [{ label: "Retire role", destructive: true, onSelect: () => setOpen("retire") }] : []),
          ...(role.canDelete ? [{ label: "Delete role", destructive: true, onSelect: () => setOpen("delete") }] : []),
        ]}
      />
      {role.waitingChange && <Notice tone="info">A change to this role waits for a second Super Admin. <Link href="/admin/access-changes" className="font-medium underline">See sensitive access</Link></Notice>}
      {mayEdit && role.changeProblem && !role.waitingChange && <Notice tone="info">{role.changeProblem}</Notice>}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <SectionCard title="What this role can do"><AccessList permissions={role.permissions} /></SectionCard>
        <div className="flex min-w-0 flex-col gap-4">
          <SectionCard title="People" badge={<span className="text-muted-foreground tabular-nums">{formatNumber(role.holders.length)}</span>}>
            {role.holders.length === 0 ? <p className="text-muted-foreground">Nobody holds this role.</p> : (
              <ul className="divide-y">
                {holders.map((person) => (
                  <li key={person.id} className="flex flex-col py-1.5 first:pt-0">
                    {can("admin.users.view") ? <Link href={`/admin/users/${person.id}`} className="inline-flex min-h-11 items-center rounded-sm text-primary hover:underline sm:min-h-7">{person.name}</Link> : person.name}
                    <span className="type-small text-muted-foreground">{person.place}</span>
                  </li>
                ))}
              </ul>
            )}
            {role.holders.length > FEW && !showsAll && <Button variant="outline" className="mt-3" onClick={() => setShowsAll(true)}>Show all {formatNumber(role.holders.length)}</Button>}
          </SectionCard>
          {mayEdit && !role.retired && role.retireProblem && <SectionCard title="Retiring this role"><p>It cannot be retired now. {role.retireProblem}</p></SectionCard>}
          <SectionCard title="History">{role.history.length > 0 ? <Timeline events={role.history} /> : <p className="text-muted-foreground">Nobody has changed this role yet.</p>}</SectionCard>
        </div>
      </div>
      <ConfirmDialog open={open === "retire"} onOpenChange={(isOpen) => setOpen(isOpen ? "retire" : null)} title={`Retire ${role.name}?`} confirmLabel="Retire role" cancelLabel="Keep role" onConfirm={async () => { await retireRole(role.id); done(`${role.name} is retired. Nobody can get it until you bring it back.`); }}>
        Nobody can get this role any more. Its history stays, and you can bring it back.
      </ConfirmDialog>
      <ConfirmDialog open={open === "delete"} onOpenChange={(isOpen) => setOpen(isOpen ? "delete" : null)} title={`Delete ${role.name}?`} confirmLabel="Delete role" cancelLabel="Keep role" onConfirm={async () => { await deleteRole(role.id); done(`The role ${role.name} is deleted.`, "/admin/roles"); router.push("/admin/roles"); }}>
        Nobody has ever held this role. Deleting it cannot be undone.
      </ConfirmDialog>
    </div>
  );
}
