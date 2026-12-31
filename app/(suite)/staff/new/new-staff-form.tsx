"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { Field } from "@/components/shared/field";
import { FileUpload } from "@/components/shared/file-upload";
import { BoundDateField, DraftStatus, FormProblems, SelectField, TextField } from "@/components/shared/form-parts";
import { Notice } from "@/components/shared/notice";
import { OrgPicker } from "@/components/shared/org-picker";
import { PageHeader } from "@/components/shared/page-header";
import { QueryView } from "@/components/shared/query-view";
import { FormSkeleton } from "@/components/shared/states";
import { useSession } from "@/components/shell/session-context";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useDraft } from "@/hooks/use-draft";
import { fieldId, useSubmit } from "@/hooks/use-submit";
import { uploadFile } from "@/lib/api/files";
import { queries } from "@/lib/api/queries";
import { addStaffMember } from "@/lib/api/staff";
import type { Draft, NewStaffInput, OrgNode, StaffFormInfo } from "@/lib/api/types";
import { addDays, todayInLagos } from "@/lib/dates";
import { DOCUMENT_TYPES, EMPLOYMENT_TYPES, toOptions } from "@/modules/staff/labels";
import { ExpiryField } from "../expiry-field";

const required = (message: string) => z.string().trim().min(1, message);
const PHONE = /^\+?[\d ]{10,17}$/;
const phone = (message: string) => required(message).regex(PHONE, "Enter a phone number with 10 digits or more, for example 0800 000 0001.");
const contact = (who: string) => z.object({ name: required(`Enter the name of the ${who}.`), relationship: required("Enter how they are related."), phone: phone(`Enter a phone number for the ${who}.`) });

const schema = z
  .object({
    name: required("Enter the person's full name.").max(120, "Shorten the name to 120 characters or fewer."),
    phone: phone("Enter a phone number."),
    email: z.union([z.literal(""), z.email()], { error: "Enter a full email address, for example name@example.com." }),
    dateOfBirth: z.string().nullable(),
    address: required("Enter a home address."),
    nextOfKin: contact("next of kin"),
    emergencyContact: contact("emergency contact"),
    org_node_id: z.string({ error: "Choose a unit or department." }).nullable().refine(Boolean, "Choose a unit or department."),
    jobTitle: required("Enter a job title."),
    grade: required("Choose a grade."),
    employmentType: required("Choose an employment type."),
    startDate: z.string().nullable().refine(Boolean, "Enter a start date."),
    contractEnd: z.string().nullable(),
    pay: z.object({
      bankName: required("Enter the name of the bank."),
      accountName: required("Enter the name on the account."),
      accountNumber: required("Enter the account number.").regex(/^\d{10}$/, "An account number has 10 digits. Check it and enter it again."),
      taxId: z.string(), pensionProvider: z.string(), pensionPin: z.string(),
    }),
    documents: z.array(z.object({ type: required("Choose the kind of document."), fileId: z.string(), fileName: z.string(), expiresOn: z.string().nullable() })),
    createAccount: z.boolean(),
  })
  .superRefine(({ dateOfBirth, startDate, contractEnd }, context) => {
    if (dateOfBirth && dateOfBirth >= todayInLagos()) context.addIssue({ code: "custom", path: ["dateOfBirth"], message: "The date of birth is not in the past. Check it." });
    if (startDate && contractEnd && contractEnd <= startDate) context.addIssue({ code: "custom", path: ["contractEnd"], message: "The contract ends before it starts. Choose a later end date." });
  });
type Values = z.infer<typeof schema>;

const NOBODY = { name: "", relationship: "", phone: "" };
const EMPTY: Values = {
  name: "", phone: "", email: "", dateOfBirth: null, address: "", nextOfKin: NOBODY, emergencyContact: NOBODY,
  org_node_id: null, jobTitle: "", grade: "", employmentType: "", startDate: null, contractEnd: null,
  pay: { bankName: "", accountName: "", accountNumber: "", taxId: "", pensionProvider: "", pensionPin: "" },
  documents: [], createAccount: true,
};
const isWorkplace = (node: OrgNode) => ["unit", "office", "department"].includes(node.kind) && node.path.startsWith("big.");

export function NewStaffForm() {
  const info = useQuery(queries.staffForm());
  const draft = useQuery({ ...queries.draft("staff"), staleTime: Infinity });
  const nodes = useQuery(queries.orgNodes());
  return (
    <div className="flex max-w-[720px] flex-col gap-4 sm:gap-6">
      <PageHeader title="Add staff member" back={{ href: "/staff", label: "Staff" }} description="This is the one record every module uses. BIG-EMS gives the staff number." />
      <QueryView query={info} skeleton={<FormSkeleton fieldCount={8} />}>
        {({ data }) => (
          <QueryView query={draft} skeleton={<FormSkeleton fieldCount={8} />}>
            {(saved) => <Form info={data} draft={saved.data} nodes={nodes.data?.data ?? []} />}
          </QueryView>
        )}
      </QueryView>
    </div>
  );
}

const Section = ({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) => (
  <fieldset className="flex min-w-0 flex-col gap-4 rounded-lg border bg-card p-4 sm:p-5">
    <legend className="sr-only">{title}</legend>
    <div aria-hidden className="flex flex-col gap-1">
      <h2 className="type-section-title">{title}</h2>
      {hint && <p className="text-muted-foreground">{hint}</p>}
    </div>
    {children}
  </fieldset>
);
const Pair = ({ children }: { children: ReactNode }) => <div className="grid items-start gap-4 sm:grid-cols-2">{children}</div>;

function Form({ info, draft, nodes }: { info: StaffFormInfo; draft: Draft | null; nodes: OrgNode[] }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { can } = useSession();
  const form = useForm<Values>({
    resolver: zodResolver(schema) as never,
    mode: "onTouched",
    shouldFocusError: false,
    defaultValues: { ...EMPTY, ...(draft?.values as Partial<Values> | undefined) },
  });
  const [wasRestored, setWasRestored] = useState(draft !== null);
  // As they were when the form opened: the draft itself changes each time it is saved.
  const [restoredIds] = useState(() => draftFiles(draft));
  // A new key empties the file list too.
  const [round, setRound] = useState(0);
  const saver = useDraft("staff", form, draft?.savedAt ?? null);
  const [employmentType, email, createAccount, documents, startDate] = useWatch({ control: form.control, name: ["employmentType", "email", "createAccount", "documents", "startDate"] });
  // Not useFieldArray: it checks the whole list when a file is added, before anyone can choose its kind.
  const { isSubmitted } = form.formState;
  const setDocuments = (next: Values["documents"]) => {
    form.clearErrors("documents");
    form.setValue("documents", next, { shouldDirty: true, shouldValidate: isSubmitted });
  };

  const { submit, problems, failure, isBusy } = useSubmit(form, async (values) => {
    saver.stop();
    try {
      const { data } = await addStaffMember(schema.parse(values) as NewStaffInput);
      await saver.clear();
      void queryClient.invalidateQueries({ queryKey: ["staff", "list"] });
      router.push(`/staff/${data.id}?added=1`);
    } catch (problem) {
      saver.resume();
      throw problem;
    }
  });

  return (
    <form noValidate onSubmit={submit} aria-label="Add staff member" className="flex flex-col gap-4 sm:gap-6">
      <FormProblems problems={problems} failure={failure} />
      {wasRestored && (
        <Notice tone="info">
          <p>Your unfinished form is back.</p>
          {can("staff.delete") && (
            <Button
              variant="link"
              className="h-auto min-h-11 px-0 sm:min-h-6"
              onClick={async () => {
                await saver.clear();
                form.reset(EMPTY);
                setRound((count) => count + 1);
                setWasRestored(false);
                saver.resume();
              }}
            >
              Start with an empty form
            </Button>
          )}
        </Notice>
      )}

      <Section title="Personal">
        <TextField form={form} name="name" label="Full name" />
        <Pair>
          <TextField form={form} name="phone" label="Phone number" inputMode="tel" hint="Used for SMS, if they ask for it." />
          <TextField form={form} name="email" label="Email" optional inputMode="email" hint="Every notification goes to email." />
        </Pair>
        <BoundDateField form={form} name="dateOfBirth" label="Date of birth" optional hint="For example 11 Jan 1990" max={addDays(todayInLagos(), -1)} />
        <TextField form={form} name="address" label="Home address" />
        {(["nextOfKin", "emergencyContact"] as const).map((name) => {
          const title = name === "nextOfKin" ? "Next of kin" : "Emergency contact";
          return (
            <fieldset key={name} className="flex min-w-0 flex-col gap-4 border-t pt-4">
              <legend className="sr-only">{title}</legend>
              <h3 aria-hidden className="font-medium">{title}</h3>
              <TextField form={form} name={`${name}.name`} label="Name" />
              <Pair>
                <TextField form={form} name={`${name}.relationship`} label="Relationship" />
                <TextField form={form} name={`${name}.phone`} label="Phone number" inputMode="tel" />
              </Pair>
            </fieldset>
          );
        })}
      </Section>

      <Section title="Employment">
        <Controller
          control={form.control}
          name="org_node_id"
          render={({ field, fieldState }) => (
            <Field id={fieldId("org_node_id")} label="Unit or department" error={fieldState.error?.message}>
              {(control) => <OrgPicker control={control} nodes={nodes} isInScope={(node) => isWorkplace(node) && can("staff.create", { orgPath: node.path })} value={field.value} onChange={field.onChange} />}
            </Field>
          )}
        />
        <Pair>
          <TextField form={form} name="jobTitle" label="Job title" />
          <SelectField form={form} name="grade" label="Grade" hint={info.sampleGrades ? "Sample grades, until Group HR sets the real ones." : undefined} options={info.grades.map((grade) => ({ value: grade, label: grade }))} />
        </Pair>
        <SelectField form={form} name="employmentType" label="Employment type" options={toOptions(EMPLOYMENT_TYPES)} />
        <Pair>
          <BoundDateField form={form} name="startDate" label="Start date" />
          {employmentType !== "permanent" && <BoundDateField form={form} name="contractEnd" label="End date" optional min={startDate && addDays(startDate, 1)} />}
        </Pair>
      </Section>

      <Section title="Pay and bank" hint="Only Group HR and the person can see these numbers.">
        <Pair>
          <TextField form={form} name="pay.bankName" label="Bank" />
          <TextField form={form} name="pay.accountNumber" label="Account number" inputMode="numeric" maxLength={10} />
        </Pair>
        <TextField form={form} name="pay.accountName" label="Name on the account" />
        <TextField form={form} name="pay.taxId" label="Tax ID" optional />
        <Pair>
          <TextField form={form} name="pay.pensionProvider" label="Pension provider" optional />
          <TextField form={form} name="pay.pensionPin" label="Pension PIN" optional />
        </Pair>
      </Section>

      <Section title="Documents" hint="For example the appointment letter, an ID, certificates and guarantor forms.">
        <FileUpload
          key={round}
          label="Add documents"
          optional
          types={["pdf", "jpg", "png"]}
          maxMegabytes={10}
          maxFiles={8}
          upload={uploadFile}
          onChange={(files) => {
            const current = form.getValues("documents");
            const restored = current.filter((item) => restoredIds.has(item.fileId));
            const added = files.map((file) => current.find((item) => item.fileId === file.id) ?? { type: "", fileId: file.id, fileName: file.name, expiresOn: null });
            setDocuments([...restored, ...added.filter((item) => !restored.includes(item))]);
          }}
        />
        {documents.map((item, index) => (
          <div key={item.fileId} role="group" aria-label={item.fileName} className="flex flex-col gap-3 rounded-md border p-3">
            <div className="flex items-center justify-between gap-3">
              <p className="font-medium break-all">{item.fileName}</p>
              {/* Files added now are removed in the list above. Those from a draft are not in it. */}
              {restoredIds.has(item.fileId) && <Button variant="ghost" aria-label={`Remove ${item.fileName}`} onClick={() => setDocuments(documents.filter((other) => other.fileId !== item.fileId))}>Remove</Button>}
            </div>
            <Pair>
              <SelectField form={form} name={`documents.${index}.type`} label="Kind of document" options={toOptions(DOCUMENT_TYPES)} />
              <ExpiryField form={form} name={`documents.${index}.expiresOn`} />
            </Pair>
          </div>
        ))}
      </Section>

      <Section title="Account">
        <Controller
          control={form.control}
          name="createAccount"
          render={({ field }) => <Checkbox checked={field.value} onChange={(event) => field.onChange(event.target.checked)}>Create a BIG-EMS account</Checkbox>}
        />
        <p className="text-muted-foreground">
          {!createAccount
            ? "They cannot sign in. BIG ICT can create the account later."
            : email
              ? "They sign in with their email or staff number, and get the normal staff access."
              : "They have no email, so they sign in with their staff number. BIG ICT gives them a temporary password."}
        </p>
      </Section>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button type="submit" disabled={isBusy}>{isBusy ? "Adding…" : "Add staff member"}</Button>
        <DraftStatus savedAt={saver.savedAt} hasFailed={saver.hasFailed} />
      </div>
    </form>
  );
}

const draftFiles = (draft: Draft | null) => new Set(((draft?.values.documents ?? []) as Values["documents"]).map((item) => item.fileId));
