"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";
import { FileUpload } from "@/components/shared/file-upload";
import { FormDialog, SelectField } from "@/components/shared/form-parts";
import { Notice } from "@/components/shared/notice";
import { Button } from "@/components/ui/button";
import { fieldId, useSubmit } from "@/hooks/use-submit";
import { uploadFile } from "@/lib/api/files";
import { queries } from "@/lib/api/queries";
import { addStaffDocument } from "@/lib/api/staff";
import type { StaffDocumentType } from "@/lib/api/types";
import { DOCUMENT_TYPES, toOptions } from "@/modules/staff/labels";
import { ExpiryField } from "../expiry-field";

const schema = z.object({
  type: z.string().min(1, "Choose the kind of document."),
  file: z.object({ id: z.string(), name: z.string() }).nullable().refine(Boolean, "Add the file, and wait until it is uploaded."),
  expiresOn: z.string().nullable(),
});
type Values = z.infer<typeof schema>;

export function AddDocument({ personId }: { personId: string }) {
  const [isOpen, setIsOpen] = useState(false);
  const [added, setAdded] = useState<string | null>(null);
  return (
    <>
      {added && <Notice tone="success">{added} is added.</Notice>}
      <Button variant="outline" className="w-fit" onClick={() => { setAdded(null); setIsOpen(true); }}>Add document</Button>
      {isOpen && <DocumentDialog personId={personId} onClose={() => setIsOpen(false)} onAdded={(name) => { setAdded(name); setIsOpen(false); }} />}
    </>
  );
}

function DocumentDialog({ personId, onClose, onAdded }: { personId: string; onClose: () => void; onAdded: (name: string) => void }) {
  const queryClient = useQueryClient();
  const form = useForm<Values>({ resolver: zodResolver(schema) as never, mode: "onTouched", shouldFocusError: false, defaultValues: { type: "", file: null, expiresOn: null } });
  const { submit, ...state } = useSubmit(form, async ({ type, file, expiresOn }) => {
    const response = await addStaffDocument(personId, { type: type as StaffDocumentType, fileId: file!.id, fileName: file!.name, expiresOn });
    queryClient.setQueryData(queries.staffMember(personId).queryKey, response);
    onAdded(DOCUMENT_TYPES[type as StaffDocumentType]);
  });
  return (
    <FormDialog open onOpenChange={(open) => !open && onClose()} title="Add document" description="Give an expiry date if the document has one. BIG-EMS then warns you 30 days before." submitLabel="Add document" busyLabel="Adding…" onSubmit={submit} {...state}>
      <SelectField form={form} name="type" label="Kind of document" options={toOptions(DOCUMENT_TYPES)} />
      <Controller
        control={form.control}
        name="file"
        render={({ field, fieldState }) => (
          <div id={fieldId("file")} tabIndex={-1} className="flex flex-col gap-1.5 outline-none">
            <FileUpload label="File" types={["pdf", "jpg", "png"]} maxMegabytes={10} maxFiles={1} upload={uploadFile} onChange={([file]) => { field.onChange(file ?? null); if (file) form.clearErrors("file"); }} />
            {fieldState.error && <p className="type-small text-destructive">{fieldState.error.message}</p>}
          </div>
        )}
      />
      <ExpiryField form={form} name="expiresOn" />
    </FormDialog>
  );
}
