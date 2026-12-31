"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";
import { DetailsList } from "@/components/shared/details-list";
import { Field } from "@/components/shared/field";
import { QueryView } from "@/components/shared/query-view";
import { RelativeTime } from "@/components/shared/relative-time";
import { SearchSelect } from "@/components/shared/search-select";
import { SectionCard } from "@/components/shared/section-card";
import { Skeleton } from "@/components/shared/states";
import { useSession } from "@/components/shell/session-context";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { ApiError } from "@/lib/api/client";
import { requestCorrection } from "@/lib/api/profile";
import { queries } from "@/lib/api/queries";
import type { Me, StaffDetail } from "@/lib/api/types";
import { formatDate } from "@/lib/format";
import { EMPLOYMENT_TYPES } from "@/modules/staff/labels";
import { DocumentList, PayCard, contactText } from "@/modules/staff/record-cards";

/** University people have no staff record, so the lines that do not apply are left out. */
const recordOf = (me: Me, record: StaffDetail | undefined) =>
  [
    ["Name", me.name],
    ["Staff number", me.staffNo],
    ["Job title", me.jobTitle],
    ["Unit", me.unit?.name],
    ["Department", me.department?.name],
    ["Employment type", me.employmentType && EMPLOYMENT_TYPES[me.employmentType]],
    ["Grade", record?.grade],
    ["Line manager", record?.lineManager?.name],
    ["Start date", record?.startDate && formatDate(record.startDate)],
    ["End date", record?.contractEnd && formatDate(record.contractEnd)],
    ["Email", me.email ?? "No email address"],
    ["Phone", record?.phone],
    ["Date of birth", record?.personal?.dateOfBirth && formatDate(record.personal.dateOfBirth)],
    ["Home address", record?.personal?.address],
    ["Next of kin", contactText(record?.personal?.nextOfKin ?? null)],
    ["Emergency contact", contactText(record?.emergencyContact ?? null)],
  ].filter((row): row is [string, string] => Boolean(row[1]));

/** The person's own record. Only they and Group HR see all of it. */
export function MyRecord() {
  const { me } = useSession();
  // Only BIG staff have a staff record.
  const query = useQuery({ ...queries.staffMember(me.id), enabled: me.staffNo !== null });
  if (me.staffNo === null) return <Details rows={recordOf(me, undefined)} />;
  return (
    <QueryView query={query} skeleton={<Skeleton className="h-96 rounded-lg" />}>
      {({ data }) => (
        <div className="flex min-w-0 flex-col gap-4 sm:gap-6">
          <Details rows={recordOf(me, data)} />
          {data.pay && <SectionCard title="Pay and bank"><PayCard personId={me.id} pay={data.pay} /></SectionCard>}
          {data.documents && <SectionCard title="Documents"><DocumentList documents={data.documents} /></SectionCard>}
        </div>
      )}
    </QueryView>
  );
}

function Details({ rows }: { rows: [string, string][] }) {
  const corrections = useQuery(queries.corrections());
  const [message, setMessage] = useState<string | null>(null);
  return (
    <SectionCard title="My details">
      <div className="flex flex-col gap-5">
        <DetailsList rows={rows} />
        <CorrectionDialog fields={rows.map(([label]) => label)} onSent={setMessage} />
        {message && <p role="status" className="rounded-lg bg-success p-3 text-success-foreground">{message}</p>}
        <div className="flex flex-col gap-2">
          <h3 className="font-medium">Corrections you have asked for</h3>
          <QueryView query={corrections} skeleton={<Skeleton className="h-10" />}>
            {({ data }) =>
              data.length === 0 ? (
                <p>None yet.</p>
              ) : (
                <ul className="divide-y">
                  {data.map((item) => (
                    <li key={item.id} className="py-2">
                      <p className="break-words"><span className="font-medium">{item.field}:</span> {item.details}</p>
                      <p className="type-small text-muted-foreground">With {item.sentTo}. Sent <RelativeTime value={item.sentAt} /></p>
                    </li>
                  ))}
                </ul>
              )
            }
          </QueryView>
        </div>
      </div>
    </SectionCard>
  );
}

const schema = z.object({
  field: z.string().min(1, "Choose what is wrong."),
  details: z.string().trim().min(1, "Write what it should say.").max(500, "Shorten this to 500 characters or fewer."),
});
type Values = z.infer<typeof schema>;

function CorrectionDialog({ fields, onSent }: { fields: string[]; onSent: (message: string) => void }) {
  const queryClient = useQueryClient();
  const [isOpen, setIsOpen] = useState(false);
  const { control, register, handleSubmit, reset, setError, formState: { errors, isSubmitting } } = useForm<Values>({
    resolver: zodResolver(schema),
    mode: "onTouched",
    defaultValues: { field: "", details: "" },
  });
  const send = handleSubmit(async (values) => {
    try {
      const { data } = await requestCorrection(values);
      await queryClient.invalidateQueries({ queryKey: ["corrections"] });
      setIsOpen(false);
      reset();
      onSent(`Sent to ${data.sentTo}. Your record stays the same until they change it.`);
    } catch (problem) {
      const known = problem instanceof ApiError ? problem : null;
      for (const name of ["field", "details"] as const) if (known?.errors[name]) setError(name, { message: known.errors[name][0] });
      setError("root", { message: known?.message ?? "That did not work. Try again in a moment." });
    }
  });
  return (
    // What was typed stays if the dialog is closed by accident.
    <Dialog open={isOpen} onOpenChange={(open) => !isSubmitting && setIsOpen(open)}>
      <DialogTrigger render={<Button variant="outline" className="w-fit" />}>Request a correction</DialogTrigger>
      <DialogContent showCloseButton={false}>
        <form noValidate onSubmit={send} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>Request a correction</DialogTitle>
            <DialogDescription>Say what is wrong in your record. Leave out bank details and medical information.</DialogDescription>
          </DialogHeader>
          <Controller
            control={control}
            name="field"
            render={({ field }) => (
              <Field label="What is wrong?" error={errors.field?.message}>
                {(props) => <SearchSelect {...props} ref={field.ref} options={[...fields, "Something else"].map((name) => ({ value: name, label: name }))} value={field.value} onChange={field.onChange} onBlur={field.onBlur} />}
              </Field>
            )}
          />
          <Field label="What should it say?" error={errors.details?.message}>
            {(control) => <Textarea {...control} {...register("details")} />}
          </Field>
          {errors.root && <p role="alert" className="text-destructive">{errors.root.message}</p>}
          <DialogFooter>
            <Button variant="outline" disabled={isSubmitting} onClick={() => setIsOpen(false)}>Go back</Button>
            <Button type="submit" disabled={isSubmitting}>{isSubmitting ? "Sending…" : "Send request"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
