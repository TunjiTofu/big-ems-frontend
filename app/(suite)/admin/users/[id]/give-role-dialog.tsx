"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import { Controller, useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { Field } from "@/components/shared/field";
import { BoundDateField, FormDialog, LongTextField, SelectField } from "@/components/shared/form-parts";
import { Notice } from "@/components/shared/notice";
import { OrgPicker } from "@/components/shared/org-picker";
import { fieldId, useSubmit } from "@/hooks/use-submit";
import { checkRoleGrant, giveRole } from "@/lib/api/admin";
import { queries } from "@/lib/api/queries";
import type { AccountDetail } from "@/lib/api/types";
import { dateWithin } from "@/lib/date-limits";
import { type CalendarDate, todayInLagos } from "@/lib/dates";
import type { Permission } from "@/lib/permissions";
import { permissionInfo } from "@/modules/admin/permission-catalogue";

type Values = { roleId: string; orgNodeId: string; from: CalendarDate | null; until: CalendarDate | null; reason: string };
const everywhere = () => true;

/** Checks conflicts and sensitive access while the role is being chosen, before anything is saved. */
export function GiveRoleDialog({ account, onClose, onDone }: { account: AccountDetail; onClose: () => void; onDone: (text: string) => void }) {
  const today = todayInLagos();
  const roles = (useQuery(queries.roles()).data?.data ?? []).filter(({ retired, id }) => !retired && id !== "staff");
  const nodes = useQuery(queries.orgNodes()).data?.data ?? [];
  const schema = z.object({
    roleId: z.string().min(1, "Choose a role."), orgNodeId: z.string().min(1, "Choose what the role covers."), from: dateWithin("", { min: today }).nullable(), until: dateWithin("", { min: today }).nullable(), reason: z.string().trim().max(500, "Shorten the reason to 500 characters or fewer."),
  }).refine(({ from, until }) => !from || !until || until >= from, { path: ["until"], message: "The last day is before the first day. Choose a later one.", when: () => true });
  const form = useForm<Values>({ resolver: zodResolver(schema) as never, mode: "onTouched", shouldFocusError: false, defaultValues: { roleId: "", orgNodeId: "", from: null, until: null, reason: "" } });
  const [roleId, orgNodeId, from] = useWatch({ control: form.control, name: ["roleId", "orgNodeId", "from"] });
  const check = useQuery({ queryKey: ["admin", "role-check", account.id, roleId, orgNodeId], enabled: roleId !== "", queryFn: ({ signal }) => checkRoleGrant(account.id, { roleId, orgNodeId: orgNodeId || null }, { signal }) }).data?.data;
  const hasConflicts = Boolean(check?.conflicts.length);
  const role = roles.find(({ id }) => id === roleId);
  const { submit, ...state } = useSubmit(form, async (values) => {
    const { meta } = await giveRole(account.id, values);
    onDone(meta.waitingFor ? `This waits for another Super Admin. ${account.name} gets the role ${role?.name} when it is approved.` : `${account.name} now has the role ${role?.name}.`);
  });
  return (
    <FormDialog open onOpenChange={(isOpen) => !isOpen && onClose()} title={`Give ${account.name} a role`} description="A role says what somebody can do, and the place says where. For something short, set a last day." submitLabel={check?.needsApproval ? "Ask for approval" : "Give role"} busyLabel="Saving…" onSubmit={submit} {...state}>
      <SelectField form={form} name="roleId" label="Role" hint={role?.description} options={roles.map(({ id, name }) => ({ value: id, label: name }))} />
      <Controller
        control={form.control} name="orgNodeId"
        render={({ field, fieldState }) => (
          <Field id={fieldId("orgNodeId")} label="It covers" hint="The role works in this place and everything under it." error={fieldState.error?.message}>{(control) => <OrgPicker control={control} nodes={nodes} isInScope={everywhere} value={field.value || null} onChange={(id) => field.onChange(id ?? "")} />}</Field>
        )}
      />
      {/* What it means is said as soon as it is known. */}
      <div aria-live="polite" className="flex flex-col gap-3 empty:hidden">
        {check && check.sensitive.length > 0 && <Notice tone="info">Another Super Admin has to approve this, because it gives sensitive access: {check.sensitive.map((id) => permissionInfo(id as Permission).name.toLowerCase()).join(", ")}.</Notice>}
        {check && hasConflicts && (
          <Notice tone="warning"><p className="font-medium">This should not be with one person.</p><ul>{check.conflicts.map(({ id, explanation, roles: both }) => <li key={id}>{explanation} This comes from {both.join(" and ")}.</li>)}</ul></Notice>
        )}
      </div>
      {hasConflicts && <LongTextField form={form} name="reason" label="Why this person needs both" hint="It is shown in every access review." />}
      <div className="grid gap-4 sm:grid-cols-2">
        <BoundDateField form={form} name="from" label="First day" optional min={today} />
        <BoundDateField form={form} name="until" label="Last day" optional min={from ?? today} />
      </div>
    </FormDialog>
  );
}
