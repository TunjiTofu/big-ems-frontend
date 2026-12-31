"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Controller, useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { Field } from "@/components/shared/field";
import { BoundDateField, FormProblems, SelectField, TextField } from "@/components/shared/form-parts";
import { Notice } from "@/components/shared/notice";
import { OrgPicker } from "@/components/shared/org-picker";
import { PageHeader } from "@/components/shared/page-header";
import { Button, buttonVariants } from "@/components/ui/button";
import { fieldId, useSubmit } from "@/hooks/use-submit";
import { invitePerson } from "@/lib/api/admin";
import { queries } from "@/lib/api/queries";
import { dateWithin } from "@/lib/date-limits";
import { type CalendarDate, todayInLagos } from "@/lib/dates";
import { useAdmin } from "../../messages";

type Values = { name: string; email: string; jobTitle: string; orgNodeId: string; roleId: string; until: CalendarDate | null };
const everywhere = () => true;

/** For people who are not on BIG's staff, such as a Dean who signs guest vouchers. Staff get an account with their record. */
export function InviteForm() {
  const router = useRouter();
  const { done } = useAdmin();
  const today = todayInLagos();
  const roles = (useQuery(queries.roles()).data?.data ?? []).filter(({ retired, id }) => !retired && id !== "staff");
  const nodes = useQuery(queries.orgNodes()).data?.data ?? [];
  const schema = z.object({
    name: z.string().trim().min(1, "Enter the full name.").max(120, "Shorten the name to 120 characters or fewer."), email: z.string().trim().min(1, "Enter an email address.").pipe(z.email("Enter a full email address, for example name@example.com.")),
    jobTitle: z.string().trim().min(1, "Enter the job title."), orgNodeId: z.string().min(1, "Choose where this person works."), roleId: z.string().min(1, "Choose a role."), until: dateWithin("", { min: today }).nullable(),
  });
  const form = useForm<Values>({ resolver: zodResolver(schema) as never, mode: "onTouched", shouldFocusError: false, defaultValues: { name: "", email: "", jobTitle: "", orgNodeId: "", roleId: "", until: null } });
  const roleId = useWatch({ control: form.control, name: "roleId" });
  const role = roles.find(({ id }) => id === roleId);
  const { submit, problems, failure, isBusy } = useSubmit(form, async (values) => {
    const { data, meta } = await invitePerson({ ...values, reason: "" });
    const path = `/admin/users/${data.id}`;
    done(meta.waitingFor ? `${data.name} is invited. The role waits until another Super Admin approves it.` : `${data.name} is invited by email. The link in it works for 7 days.`, path);
    router.push(path);
  });
  return (
    <div className="flex max-w-[720px] flex-col gap-4 sm:gap-6">
      <PageHeader title="Invite a person" description="For people who are not on BIG's staff, such as a Dean who signs guest vouchers. Staff get an account when Group HR adds their record." back={{ href: "/admin/users", label: "Users" }} />
      <form noValidate onSubmit={submit} aria-label="Invite a person" className="flex flex-col gap-4 rounded-lg border bg-card p-4 sm:p-5">
        <FormProblems problems={problems} failure={failure} />
        <TextField form={form} name="name" label="Full name" />
        <TextField form={form} name="email" label="Email address" type="email" hint="The invitation goes here." />
        <TextField form={form} name="jobTitle" label="Job title" />
        <Controller
          control={form.control} name="orgNodeId"
          render={({ field, fieldState }) => (
            <Field id={fieldId("orgNodeId")} label="Works at" error={fieldState.error?.message}>{(control) => <OrgPicker control={control} nodes={nodes} isInScope={everywhere} value={field.value || null} onChange={(id) => field.onChange(id ?? "")} />}</Field>
          )}
        />
        <SelectField form={form} name="roleId" label="Role" hint={role ? role.description : "The role covers the place above. You can give more roles later."} options={roles.map(({ id, name }) => ({ value: id, label: name }))} />
        {role?.hasSensitive && <Notice tone="info">This role gives sensitive access, so another Super Admin has to approve it first.</Notice>}
        <BoundDateField form={form} name="until" label="Last day of the role" optional min={today} hint="Leave it empty when there is no end." />
        <div className="flex flex-wrap gap-3">
          <Link href="/admin/users" className={buttonVariants({ variant: "outline" })}>Go back</Link>
          <Button type="submit" disabled={isBusy}>{isBusy ? "Inviting…" : "Send invitation"}</Button>
        </div>
      </form>
    </div>
  );
}
