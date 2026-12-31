"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DetailsList } from "@/components/shared/details-list";
import { FormDialog, LongTextField } from "@/components/shared/form-parts";
import { Notice } from "@/components/shared/notice";
import { PageHeader } from "@/components/shared/page-header";
import { QueryView } from "@/components/shared/query-view";
import { RelativeTime } from "@/components/shared/relative-time";
import { SectionCard } from "@/components/shared/section-card";
import { DetailSkeleton } from "@/components/shared/states";
import { StatusBadge } from "@/components/shared/status-badge";
import { Timeline } from "@/components/shared/timeline";
import { useSession } from "@/components/shell/session-context";
import { Button } from "@/components/ui/button";
import { useSubmit } from "@/hooks/use-submit";
import { blockAccount, endRole, inviteAgain, unblockAccount } from "@/lib/api/admin";
import { queries } from "@/lib/api/queries";
import type { AccountDetail, RoleGrant } from "@/lib/api/types";
import { formatDate } from "@/lib/format";
import { AccessList } from "../../access-list";
import { useAdmin } from "../../messages";
import { GiveRoleDialog } from "./give-role-dialog";

export function AccountScreen({ id }: { id: string }) {
  const account = useQuery(queries.account(id));
  return <QueryView query={account} skeleton={<DetailSkeleton />}>{({ data }) => <Loaded account={data} />}</QueryView>;
}

type Open = { kind: "give" } | { kind: "block" } | { kind: "end"; grant: RoleGrant } | null;
const placeText = (place: RoleGrant["place"]) => place?.name ?? "Own records only";

function Loaded({ account }: { account: AccountDetail }) {
  const { can } = useSession();
  const { done, run } = useAdmin();
  const [open, setOpen] = useState<Open>(null);
  const mayChange = can("admin.users.edit") && account.changeProblem === null;
  const close = () => setOpen(null);
  const finish = (text: string) => {
    close();
    done(text);
  };
  const held = account.grants.filter(({ state }) => state !== "ended");
  const ended = account.grants.filter(({ state }) => state === "ended");
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={account.name} back={{ href: "/admin/users", label: "Users" }} status={<StatusBadge status={account.state} />}
        primaryAction={mayChange && <Button onClick={() => setOpen({ kind: "give" })}>Give a role</Button>}
        menu={mayChange ? [
          ...(account.state === "invited" ? [{ label: "Send the invitation again", onSelect: () => void run(() => inviteAgain(account.id), "The invitation is sent again.") }] : []),
          ...(account.state === "blocked" ? [{ label: "Unblock account", onSelect: () => void run(() => unblockAccount(account.id), `${account.name} can sign in again.`) }] : []),
          ...(account.state === "active" || account.state === "invited" ? [{ label: "Block account", destructive: true, onSelect: () => setOpen({ kind: "block" }) }] : []),
        ] : []}
      />
      {account.changeProblem && can("admin.users.edit") && <Notice tone="info">{account.changeProblem}</Notice>}
      {account.blocked && <Notice tone="warning"><p>{account.blocked.by} blocked this account, <RelativeTime value={account.blocked.at} />. This person cannot sign in.</p><p>Reason: {account.blocked.reason}</p></Notice>}
      {account.conflicts.length > 0 && (
        <Notice tone="warning">
          <p className="font-medium">Some of these roles should not be with one person.</p>
          <ul className="mt-1 flex flex-col gap-1">{account.conflicts.map((conflict) => <li key={conflict.id}>{conflict.explanation} This comes from {conflict.roles.join(" and ")}.{conflict.reason ? ` Reason given: ${conflict.reason}` : " Nobody has written a reason."}</li>)}</ul>
        </Notice>
      )}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex min-w-0 flex-col gap-4">
          <SectionCard title="Roles">
            {held.length === 0 ? <p className="text-muted-foreground">This person has no roles, so they can do nothing in BIG-EMS.</p> : <ul className="divide-y">{held.map((grant) => <Grant key={grant.id} grant={grant} onEnd={mayChange && grant.state !== "waiting" && !(grant.role.id === "staff" && account.staffNo) ? () => setOpen({ kind: "end", grant }) : undefined} />)}</ul>}
            {ended.length > 0 && <details className="mt-3 border-t pt-2"><summary className="flex min-h-11 cursor-pointer items-center font-medium sm:min-h-9">Roles that have ended ({ended.length})</summary><ul className="divide-y">{ended.map((grant) => <Grant key={grant.id} grant={grant} />)}</ul></details>}
          </SectionCard>
          <SectionCard title="What this person can do">
            <AccessList permissions={account.access.map(({ permission }) => permission)} detail={(permission) => <p className="type-small text-muted-foreground">Through {account.access.find((entry) => entry.permission === permission)!.sources.map(({ role, place }) => `${role} (${place})`).join(", ")}</p>} />
          </SectionCard>
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <SectionCard title="Account">
            <DetailsList
              rows={[
                ["Email", account.email], ["Staff number", account.staffNo && (can("staff.view") ? <Link href={`/staff/${account.id}`} className="text-primary hover:underline">{account.staffNo}</Link> : account.staffNo)], ["Job title", account.jobTitle], ["Works at", account.place],
                ["Last sign-in", account.lastSignInAt ? <RelativeTime value={account.lastSignInAt} /> : "Never"],
                ["Last access review", account.lastReview ? <>{account.lastReview.decision === "keep" ? "Access still needed" : "Access has to change"}, {account.lastReview.by}, <RelativeTime value={account.lastReview.at} /></> : "Not yet in this round"],
              ]}
            />
          </SectionCard>
          <SectionCard title="History">{account.history.length > 0 ? <Timeline events={account.history} /> : <p className="text-muted-foreground">Nobody has changed this account yet.</p>}</SectionCard>
        </div>
      </div>
      {open?.kind === "give" && <GiveRoleDialog account={account} onClose={close} onDone={finish} />}
      {open?.kind === "block" && <BlockDialog account={account} onClose={close} onDone={finish} />}
      <ConfirmDialog
        open={open?.kind === "end"} onOpenChange={(isOpen) => !isOpen && close()} title={open?.kind === "end" ? `End the role ${open.grant.role.name}?` : ""} confirmLabel="End role" cancelLabel="Keep role"
        onConfirm={async () => {
          if (open?.kind !== "end") return;
          await endRole(account.id, open.grant.id);
          finish(`${account.name} no longer has the role ${open.grant.role.name}.`);
        }}
      >
        {account.name} loses this access at once. The role stays in the history.
      </ConfirmDialog>
    </div>
  );
}

function Grant({ grant, onEnd }: { grant: RoleGrant; onEnd?: () => void }) {
  const { can } = useSession();
  const { role, place, from, until, state, givenBy, givenAt, reason } = grant;
  return (
    <li className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-3 first:pt-0">
      <div className="min-w-0 flex-1 basis-56">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {can("admin.roles.view") ? <Link href={`/admin/roles/${role.id}`} className="rounded-sm font-medium text-primary hover:underline">{role.name}</Link> : <span className="font-medium">{role.name}</span>}
          {state !== "current" && <StatusBadge status={state === "ended" ? "grant_ended" : state} />}
        </p>
        <p className="break-words">{placeText(place)}{from && `, from ${formatDate(from)}`}{until && `, until ${formatDate(until)}`}</p>
        {givenBy && givenAt && <p className="type-small text-muted-foreground">{state === "waiting" ? "Asked for by" : "Given by"} {givenBy}, <RelativeTime value={givenAt} /></p>}
        {reason && <p className="type-small break-words text-muted-foreground">Reason: {reason}</p>}
      </div>
      {onEnd && <Button variant="outline" aria-label={`End role ${role.name}, ${placeText(place)}`} onClick={onEnd}>End role</Button>}
    </li>
  );
}

const blockSchema = z.object({ reason: z.string().trim().min(1, "Write why.").max(500, "Shorten the reason to 500 characters or fewer.") });
function BlockDialog({ account, onClose, onDone }: { account: AccountDetail; onClose: () => void; onDone: (text: string) => void }) {
  const form = useForm({ resolver: zodResolver(blockSchema), mode: "onTouched", shouldFocusError: false, defaultValues: { reason: "" } });
  const { submit, ...state } = useSubmit(form, async ({ reason }) => {
    await blockAccount(account.id, reason);
    onDone(`${account.name} is blocked and signed out everywhere.`);
  });
  return (
    <FormDialog open onOpenChange={(isOpen) => !isOpen && onClose()} title={`Block ${account.name}?`} description="They are signed out at once and cannot sign in until somebody unblocks the account. Their records and roles stay." submitLabel="Block account" busyLabel="Blocking…" onSubmit={submit} {...state}>
      <LongTextField form={form} name="reason" label="Reason" />
    </FormDialog>
  );
}
