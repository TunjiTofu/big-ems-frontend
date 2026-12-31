"use client";

import { type FieldValues, type Path, type UseFormReturn, useWatch } from "react-hook-form";
import { BoundDateField } from "@/components/shared/form-parts";
import { todayInLagos } from "@/lib/dates";

/** An old document can still be filed, so a passed date gets a warning and is not refused. */
export function ExpiryField<T extends FieldValues>({ form, name }: { form: UseFormReturn<T>; name: Path<T> }) {
  const date = useWatch({ control: form.control, name }) as string | null;
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <BoundDateField form={form} name={name} label="Expires on" optional />
      <p role="status" className="type-small rounded-sm bg-warning px-2 py-1 text-warning-foreground empty:hidden">
        {date && date < todayInLagos() ? "This document has already expired. You can still add it. It will show as Expired." : null}
      </p>
    </div>
  );
}
