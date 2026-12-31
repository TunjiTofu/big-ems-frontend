"use client";

import { type ReactNode, useState } from "react";
import type { FieldValues, UseFormReturn } from "react-hook-form";
import { FormProblems } from "./form-parts";
import { SampleTag } from "./notice";
import { SectionCard } from "./section-card";
import { useSession } from "@/components/shell/session-context";
import { Button } from "@/components/ui/button";
import { useSubmit } from "@/hooks/use-submit";
import type { Permission } from "@/lib/permissions";

type SettingFormProps<T extends FieldValues> = {
  /** Who may change it. Everyone else sees it, but cannot type. */
  permission: Permission;
  title: string;
  hint: string;
  isSample: boolean;
  form: UseFormReturn<T>;
  save: (values: T) => Promise<void>;
  children: ReactNode;
};

/** One group of figures with its own Save, so that saving one never touches the others. */
export function SettingForm<T extends FieldValues>({ permission, title, hint, isSample, form, save, children }: SettingFormProps<T>) {
  const { can } = useSession();
  const canEdit = can(permission);
  const [isSaved, setIsSaved] = useState(false);
  const { isDirty, isSubmitting } = form.formState;
  const { submit, problems, failure } = useSubmit(form, async (values) => {
    await save(values);
    form.reset(values);
    setIsSaved(true);
  });
  return (
    <SectionCard title={title} badge={isSample && <SampleTag />}>
      <form noValidate onSubmit={submit} aria-label={title} className="flex flex-col gap-4">
        <p className="text-muted-foreground">{hint}</p>
        <FormProblems problems={problems} failure={failure} />
        <fieldset disabled={!canEdit || isSubmitting} className="flex min-w-0 flex-col gap-4">
          <legend className="sr-only">{title}</legend>
          {children}
        </fieldset>
        {canEdit && (
          <div className="flex flex-wrap items-center gap-3">
            {/* A sample can be saved as it is: that confirms it. */}
            <Button type="submit" disabled={isSubmitting || !(isDirty || isSample)}>
              {isSubmitting ? "Saving…" : isSample && !isDirty ? "Confirm these figures" : "Save"}<span className="sr-only">: {title}</span>
            </Button>
            <p role="status">{isSaved && !isDirty && "Saved."}</p>
          </div>
        )}
      </form>
    </SectionCard>
  );
}
