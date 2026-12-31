"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { Field } from "@/components/shared/field";
import { BoundDateField, FormDialog, SelectField, TextField } from "@/components/shared/form-parts";
import { usePlaces } from "@/components/shared/list-filters";
import { PersonPicker } from "@/components/shared/person-picker";
import { RadioOption } from "@/components/shared/radio-option";
import { Button } from "@/components/ui/button";
import { fieldId, messageOf, useSubmit } from "@/hooks/use-submit";
import { addFolder, addOutsideLink, changeFile, linkRecord, listDestinations, listSharePeople, listShareRoles, moveFile, previewShare, shareFile, stopSharing } from "@/lib/api/files";
import { queries } from "@/lib/api/queries";
import type { FileDetail, FileItem, PersonChoice, ShareLevel, ShareTargetKind } from "@/lib/api/types";
import { type CalendarDate, todayInLagos } from "@/lib/dates";
import { dateWithin } from "@/lib/date-limits";
import { formatDate } from "@/lib/format";
import { isWithin } from "@/lib/permissions";
import { LEVEL_HINTS, LEVEL_NAMES, nameProblem, shareStatement } from "@/modules/files/rules";
import type { UploadPlace } from "./files-context";

type DialogProps = { onClose: () => void; onDone: (message: string) => void };
type Item = Pick<FileItem, "id" | "name" | "kind">;
const OPTIONS = { mode: "onTouched", shouldFocusError: false } as const;
const frame = (onClose: () => void) => ({ open: true, onOpenChange: (isOpen: boolean) => !isOpen && onClose() });
const name = z.string().superRefine((text, check) => {
  const problem = nameProblem(text);
  if (problem) check.addIssue({ code: "custom", message: problem });
});

export function NewFolderDialog({ place, onClose, onDone }: DialogProps & { place: UploadPlace }) {
  const form = useForm({ resolver: zodResolver(z.object({ name })), ...OPTIONS, defaultValues: { name: "" } });
  const { submit, ...state } = useSubmit(form, async (values) => {
    const { data } = await addFolder({ name: values.name.trim(), spaceId: place.spaceId, folderId: place.folderId });
    onDone(`The folder ${data.name} is in ${place.name}.`);
  });
  return (
    <FormDialog {...frame(onClose)} title="New folder" description={`It goes in ${place.name}. The same people can open it.`} submitLabel="Make folder" busyLabel="Making…" onSubmit={submit} {...state}>
      <TextField form={form} name="name" label="Name" />
    </FormDialog>
  );
}

export function RenameDialog({ item, onClose, onDone }: DialogProps & { item: Item }) {
  const form = useForm({ resolver: zodResolver(z.object({ name })), ...OPTIONS, defaultValues: { name: item.name } });
  const { submit, ...state } = useSubmit(form, async (values) => {
    const { data } = await changeFile(item.id, { name: values.name.trim() });
    onDone(`It is now called ${data.name}.`);
  });
  return (
    <FormDialog {...frame(onClose)} title={`Rename ${item.name}`} description={item.kind === "folder" ? "Links to this folder keep working." : "Keep the ending, such as .pdf, so that the file still opens."} submitLabel="Save name" busyLabel="Saving…" onSubmit={submit} {...state}>
      <TextField form={form} name="name" label="Name" />
    </FormDialog>
  );
}

export function MoveDialog({ item, onClose, onDone }: DialogProps & { item: Item }) {
  const places = useQuery({ queryKey: ["files", "destinations"], queryFn: ({ signal }) => listDestinations({ signal }) });
  const form = useForm({ resolver: zodResolver(z.object({ spaceId: z.string().min(1, "Choose where it goes.") })), ...OPTIONS, defaultValues: { spaceId: "" } });
  const { submit, ...state } = useSubmit(form, async (values) => {
    const place = places.data!.data.find(({ id }) => id === values.spaceId)!;
    const { data } = await moveFile(item.id, place);
    onDone(`${data.name} is now in ${place.name}.`);
  });
  return (
    <FormDialog {...frame(onClose)} title={`Move ${item.name}`} description="People who can open the new place can open it there. People it was shared with keep their access." submitLabel="Move" busyLabel="Moving…" onSubmit={submit} {...state}>
      <SelectField form={form} name="spaceId" label="New place" placeholder={places.isPending ? "Loading…" : "Choose a place"} options={(places.data?.data ?? []).filter(({ id }) => id !== item.id).map((place) => ({ value: place.id, label: place.name }))} />
      {places.isError && <p role="alert" className="text-destructive">The places could not be loaded. Close this and try again.</p>}
    </FormDialog>
  );
}

export function TagsDialog({ item, onClose, onDone }: DialogProps & { item: Pick<FileDetail, "id" | "name" | "tags"> }) {
  const form = useForm({ resolver: zodResolver(z.object({ tags: z.string() })), ...OPTIONS, defaultValues: { tags: item.tags.join(", ") } });
  const { submit, ...state } = useSubmit(form, async ({ tags }) => {
    await changeFile(item.id, { tags: tags.split(",").map((tag) => tag.trim()).filter(Boolean) });
    onDone("The tags are saved.");
  });
  return (
    <FormDialog {...frame(onClose)} title={`Tags of ${item.name}`} description="Tags help people find the file." submitLabel="Save tags" busyLabel="Saving…" onSubmit={submit} {...state}>
      <TextField form={form} name="tags" label="Tags" hint="Put a comma between them, for example: policy, safety" />
    </FormDialog>
  );
}

export function LinkDialog({ item, onClose, onDone }: DialogProps & { item: Item }) {
  const form = useForm({ resolver: zodResolver(z.object({ reference: z.string().trim().min(1, "Enter a reference number.") })), ...OPTIONS, defaultValues: { reference: "" } });
  const { submit, ...state } = useSubmit(form, async ({ reference }) => {
    await linkRecord(item.id, reference);
    onDone(`${item.name} is linked to ${reference.toUpperCase()}.`);
  });
  return (
    <FormDialog {...frame(onClose)} title="Link a record" description="Link this file to a leave request, requisition, guest voucher or staff member that you can open." submitLabel="Link record" busyLabel="Linking…" onSubmit={submit} {...state}>
      <TextField form={form} name="reference" label="Reference or staff number" hint="For example RQ-0029 or BIG-0012" />
    </FormDialog>
  );
}

// ---- Sharing

const KINDS: { value: ShareTargetKind; label: string }[] = [{ value: "person", label: "A person" }, { value: "role", label: "Everyone with a role" }, { value: "department", label: "A department" }, { value: "unit", label: "A whole unit or office" }];
/** Each kind keeps its own choice, so changing the kind and back loses nothing. */
type ShareValues = Record<ShareTargetKind, string> & { kind: ShareTargetKind; level: ShareLevel; endDate: CalendarDate | null };
const shareSchema = (today: CalendarDate) => z.object({
  kind: z.enum(["person", "role", "department", "unit"]), person: z.string(), role: z.string(), department: z.string(), unit: z.string(), level: z.string(), endDate: dateWithin("", { min: today }).nullable(),
}).superRefine((values, check) => {
  if (!values[values.kind]) check.addIssue({ code: "custom", path: [values.kind], message: "Choose who to share with." });
});

export function ShareDialog({ item, onClose, onDone }: DialogProps & { item: Item }) {
  const today = todayInLagos();
  const { nodes } = usePlaces("file.share");
  const client = useQueryClient();
  const detail = useQuery(queries.file(item.id));
  const roles = useQuery({ queryKey: ["files", "share-roles"], queryFn: ({ signal }) => listShareRoles({ signal }) });
  const [person, setPerson] = useState<PersonChoice | null>(null);
  const [removal, setRemoval] = useState<string | null>(null);
  const form = useForm<ShareValues>({ resolver: zodResolver(shareSchema(today)) as never, ...OPTIONS, defaultValues: { kind: "person", person: "", role: "", department: "", unit: "", level: "view", endDate: null } });
  const values = useWatch({ control: form.control }) as ShareValues;
  const { kind, level, endDate } = values;
  const targetId = values[kind];
  // Who it means, in numbers, before anything is shared.
  const preview = useQuery({ queryKey: ["files", "share-preview", kind, targetId], enabled: targetId !== "", queryFn: ({ signal }) => previewShare({ kind, targetId }, { signal }) });
  const { submit, ...state } = useSubmit(form, async (sent) => {
    const { data } = await shareFile(item.id, { kind: sent.kind, targetId: sent[sent.kind], level: sent.level, endDate: sent.endDate });
    onDone(`${data.name} is shared with ${preview.data?.data.name ?? "them"}.`);
  });
  const places = nodes.filter((node) => isWithin(node.path, "big") && (kind === "department" ? node.kind === "department" : node.kind === "unit" || node.kind === "office"));
  const parentOf = (id: string | null) => nodes.find((node) => node.id === id)?.name;
  const targets = kind === "role" ? (roles.data?.data ?? []).map(({ id, name: label }) => ({ value: id, label })) : places.map((node) => ({ value: node.id, label: kind === "department" ? `${node.name}, ${parentOf(node.parentId)}` : node.name }));
  const access = detail.data?.data.access.filter(({ canRemove, from }) => canRemove || from) ?? [];
  return (
    <FormDialog {...frame(onClose)} title={`Share ${item.name}`} description={item.kind === "folder" ? "They can open this folder and everything in it." : "They get a message with a link to the file."} submitLabel="Share" busyLabel="Sharing…" onSubmit={submit} {...state}>
      {access.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="font-medium">Shared with now</h3>
          <ul className="divide-y rounded-lg border">
            {access.map((entry) => (
              <li key={entry.id} className="flex flex-wrap items-center justify-between gap-x-3 px-3 py-1.5">
                <span className="min-w-0 break-words">{entry.name}<span className="type-small block text-muted-foreground">{LEVEL_NAMES[entry.level]}{entry.endDate && `, until ${formatDate(entry.endDate)}`}{entry.from && `, through the folder ${entry.from}`}</span></span>
                {entry.canRemove && (
                  <Button
                    variant="ghost" aria-label={`Stop sharing with ${entry.name}`}
                    onClick={async () => {
                      setRemoval(null);
                      try {
                        const answer = await stopSharing(item.id, entry.id);
                        client.setQueryData(queries.file(item.id).queryKey, answer);
                        void client.invalidateQueries({ queryKey: ["files", "list"] });
                        setRemoval(`${entry.name} can no longer open it through this share.`);
                      } catch (error) {
                        setRemoval(messageOf(error));
                      }
                    }}
                  >
                    Stop sharing
                  </Button>
                )}
              </li>
            ))}
          </ul>
          <p role="status">{removal}</p>
        </div>
      )}
      <SelectField form={form} name="kind" label="Share with" options={KINDS} />
      {kind === "person" ? (
        <Field id={fieldId("person")} label="Name of the person" error={form.formState.errors.person?.message}>
          {(control) => <PersonPicker control={control} source="share" value={person} search={async (text, signal) => (await listSharePeople(text, { signal })).data} onChange={(next) => { setPerson(next); form.setValue("person", next?.id ?? "", { shouldValidate: true }); }} />}
        </Field>
      ) : (
        <SelectField key={kind} form={form} name={kind} label={kind === "role" ? "Role" : kind === "department" ? "Department" : "Unit or office"} options={targets} />
      )}
      <Controller
        control={form.control} name="level"
        render={({ field }) => (
          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1.5 font-medium">What they can do</legend>
            <div className="divide-y overflow-hidden rounded-lg border">
              {(["view", "comment", "edit"] as const).map((option) => (
                <RadioOption key={option} name="share-level" isChosen={field.value === option} onChoose={() => field.onChange(option)} onBlur={field.onBlur}>
                  <span className="font-medium">{LEVEL_NAMES[option]}</span><span className="type-small block text-muted-foreground">{LEVEL_HINTS[option]}</span>
                </RadioOption>
              ))}
            </div>
          </fieldset>
        )}
      />
      <BoundDateField form={form} name="endDate" label="Last day" optional min={today} />
      <p role="status" className="min-h-6 font-medium">
        {targetId && preview.data && `${shareStatement(kind, preview.data.data.name, preview.data.data.people, level).slice(0, -1)}${endDate ? ` until ${formatDate(endDate)}` : ""}.`}
        {targetId && preview.isPending && "Counting the people…"}
      </p>
    </FormDialog>
  );
}

export function OutsideLinkDialog({ item, onClose, onDone }: DialogProps & { item: Item }) {
  const today = todayInLagos();
  const schema = z.object({ password: z.string().min(8, "Use 8 characters or more."), expiresOn: dateWithin("Choose the last day.", { min: today }) });
  const form = useForm<{ password: string; expiresOn: CalendarDate | null }>({ resolver: zodResolver(schema) as never, ...OPTIONS, defaultValues: { password: "", expiresOn: null } });
  const { submit, ...state } = useSubmit(form, async ({ password, expiresOn }) => {
    await addOutsideLink(item.id, { password, expiresOn: expiresOn! });
    onDone("The link is ready. Copy it from the list, and send the password in another way.");
  });
  return (
    <FormDialog {...frame(onClose)} title="Link for people outside BIG" description="Anybody with the link and the password can download this file until the last day." submitLabel="Make link" busyLabel="Making…" onSubmit={submit} {...state}>
      <TextField form={form} name="password" label="Password for the link" hint="8 characters or more. Do not use a password of your own." autoComplete="new-password" />
      <BoundDateField form={form} name="expiresOn" label="Last day" min={today} />
    </FormDialog>
  );
}
