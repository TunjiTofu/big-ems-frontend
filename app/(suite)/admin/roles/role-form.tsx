"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ShieldIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { FormDialog, FormProblems, LongTextField, TextField } from "@/components/shared/form-parts";
import { Notice } from "@/components/shared/notice";
import { Button, buttonVariants } from "@/components/ui/button";
import { fieldId, messageOf, useSubmit } from "@/hooks/use-submit";
import { addRole, changeRole, checkRoleChange } from "@/lib/api/admin";
import type { RoleChangeCheck, RoleDetail, RoleInput } from "@/lib/api/types";
import { formatNumber } from "@/lib/format";
import type { Permission } from "@/lib/permissions";
import { permissionInfo } from "@/modules/admin/permission-catalogue";
import { useAdmin } from "../messages";
import { PermissionGrid } from "./permission-grid";

type Values = { name: string; description: string; permissions: Permission[] };
const schema = z.object({
  name: z.string().trim().min(1, "Enter a name for the role.").max(80, "Shorten the name to 80 characters or fewer."), description: z.string().trim().min(1, "Say in one sentence who this role is for.").max(200, "Shorten this to 200 characters or fewer."),
  permissions: z.array(z.string()).min(1, "Tick at least one permission."),
});

/** Adds a role, or changes one. A change is checked against the people who hold the role before it is saved. */
export function RoleForm({ role, copyOf }: { role?: RoleDetail; copyOf?: RoleInput }) {
  const router = useRouter();
  const { done } = useAdmin();
  const start = role ?? copyOf;
  const form = useForm<Values>({ resolver: zodResolver(schema) as never, mode: "onTouched", shouldFocusError: false, defaultValues: { name: role?.name ?? "", description: start?.description ?? "", permissions: (start?.permissions ?? []) as Permission[] } });
  const permissions = useWatch({ control: form.control, name: "permissions" });
  const [check, setCheck] = useState<RoleChangeCheck | null>(null);
  const problem = form.formState.errors.permissions?.message;
  const { submit, problems, failure, isBusy } = useSubmit(form, async (values) => {
    if (role) return;
    const { data } = await addRole(values);
    done(`The role ${data.name} is added. You can give it to people on their account page.`, `/admin/roles/${data.id}`);
    router.push(`/admin/roles/${data.id}`);
  });
  const [checking, setChecking] = useState<{ isBusy: boolean; failure: string | null }>({ isBusy: false, failure: null });
  const review = form.handleSubmit(async (values) => {
    setChecking({ isBusy: true, failure: null });
    try {
      setCheck((await checkRoleChange(role!.id, { permissions: values.permissions })).data);
      setChecking({ isBusy: false, failure: null });
    } catch (error) {
      setChecking({ isBusy: false, failure: messageOf(error) });
    }
  }, () => document.querySelector<HTMLElement>("form [aria-invalid=true], #field-permissions")?.focus());
  const back = role ? `/admin/roles/${role.id}` : "/admin/roles";
  const busy = role ? checking.isBusy : isBusy;
  return (
    <>
      <form noValidate onSubmit={role ? review : submit} aria-label={role ? `Change ${role.name}` : "Add a role"} className="flex max-w-5xl flex-col gap-4">
        <FormProblems problems={problems} failure={failure ?? checking.failure} />
        <div className="flex max-w-[720px] flex-col gap-4">
          <TextField form={form} name="name" label="Name" />
          <TextField form={form} name="description" label="Who it is for" hint="One sentence, so that others give it to the right people." />
        </div>
        <div className="flex flex-col gap-3">
          <h2 id={fieldId("permissions")} tabIndex={-1} className="type-section-title outline-none">What this role can do</h2>
          <p className="text-muted-foreground"><ShieldIcon aria-hidden className="mr-1 inline size-4 align-[-3px]" /><span className="sr-only">A shield </span>marks sensitive access. Another Super Admin has to approve it before anybody gets it.</p>
          {problem && <p role="alert" id="permissions-error" className="text-destructive">{problem}</p>}
          <PermissionGrid value={permissions} describedBy={problem && "permissions-error"} onChange={(next) => form.setValue("permissions", next, { shouldDirty: true, shouldValidate: Boolean(problem) })} />
        </div>
        <div className="sticky bottom-0 z-10 -mx-1 flex flex-wrap items-center gap-3 border-t bg-background px-1 py-3 max-md:bottom-[calc(4rem+env(safe-area-inset-bottom))]">
          <Link href={back} className={buttonVariants({ variant: "outline" })}>Go back</Link>
          <Button type="submit" disabled={busy || (role && !form.formState.isDirty)}>{busy ? (role ? "Checking…" : "Adding…") : role ? "See what changes" : "Add role"}</Button>
          <p role="status" className="text-muted-foreground tabular-nums">{formatNumber(permissions.length)} {permissions.length === 1 ? "permission" : "permissions"}</p>
        </div>
      </form>
      {role && check && <ReviewDialog role={role} values={form.getValues()} check={check} onClose={() => setCheck(null)} />}
    </>
  );
}

const Names = ({ title, ids }: { title: string; ids: string[] }) => ids.length === 0 ? null : (
  <div><h3 className="font-medium">{title}</h3><ul className="list-disc pl-5">{ids.map((id) => <li key={id}>{permissionInfo(id as Permission).name}</li>)}</ul></div>
);

function ReviewDialog({ role, values, check, onClose }: { role: RoleDetail; values: Values; check: RoleChangeCheck; onClose: () => void }) {
  const router = useRouter();
  const { done } = useAdmin();
  const { added, removed, people, sensitive, needsApproval, conflicts } = check;
  const reasonSchema = z.object({ reason: z.string().trim().max(500, "Shorten the reason to 500 characters or fewer.").refine((text) => text !== "" || conflicts.length === 0, "Write why these people need both. It is shown in the access review.") });
  const form = useForm({ resolver: zodResolver(reasonSchema), mode: "onTouched", shouldFocusError: false, defaultValues: { reason: "" } });
  const { submit, ...state } = useSubmit(form, async ({ reason }) => {
    const { data, meta } = await changeRole(role.id, { ...values, reason });
    done(meta.waitingFor ? `The change to ${data.name} waits for another Super Admin. Until then, the role stays as it was.` : `The role ${data.name} is changed.`, `/admin/roles/${role.id}`);
    router.push(`/admin/roles/${role.id}`);
  });
  const effect: ReactNode = people === 0 ? "Nobody holds this role now, so nobody's access changes today." : `${formatNumber(people)} ${people === 1 ? "person holds" : "people hold"} this role. Their access changes ${needsApproval ? "when it is approved" : "at once"}.`;
  return (
    <FormDialog open onOpenChange={(isOpen) => !isOpen && onClose()} title={`Change ${role.name}?`} description={effect} submitLabel={needsApproval ? "Ask for approval" : "Save role"} busyLabel="Saving…" onSubmit={submit} {...state}>
      {added.length + removed.length === 0 && <p>What the role can do stays the same.</p>}
      <Names title="Added" ids={added} />
      <Names title="Taken away" ids={removed} />
      {needsApproval && <Notice tone="info">Another Super Admin has to approve this, because it gives sensitive access: {sensitive.map((id) => permissionInfo(id as Permission).name.toLowerCase()).join(", ")}.</Notice>}
      {conflicts.length > 0 && <Notice tone="warning"><p className="font-medium">Some people would then hold access that should not be with one person.</p><ul className="mt-1 max-h-40 overflow-y-auto" tabIndex={0}>{conflicts.map(({ person, explanation }) => <li key={`${person}${explanation}`}>{person}: {explanation}</li>)}</ul></Notice>}
      {conflicts.length > 0 && <LongTextField form={form} name="reason" label="Why they need both" />}
    </FormDialog>
  );
}
