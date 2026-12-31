"use client";

import type { ComponentProps, FormEventHandler, ReactNode } from "react";
import { Controller, type FieldValues, type Path, type UseFormReturn } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { fieldId } from "@/hooks/use-submit";
import { formatTime } from "@/lib/format";
import type { DateLimits } from "@/lib/date-limits";
import { DateField } from "./date-range-picker";
import { Field, type FieldControl, FormErrorSummary, type FormProblem } from "./field";
import { MoneyInput } from "./money";
import { type NumberKind, NumbersOnlyNote, undoTyping, useNumbersOnly } from "./numbers-only";
import { SearchSelect, type SelectOption } from "./search-select";

type Bound<T extends FieldValues> = { form: UseFormReturn<T>; name: Path<T>; label: string; optional?: boolean; hint?: ReactNode };
const errorOf = <T extends FieldValues>(form: UseFormReturn<T>, name: Path<T>) => form.getFieldState(name, form.formState).error?.message;

const NUMBER_KINDS: Partial<Record<string, NumberKind>> = { numeric: "numeric", decimal: "decimal", tel: "tel" };

/** With `inputMode` numeric, decimal or tel, it takes numbers only and says so when anything else is typed. */
export function TextField<T extends FieldValues>({ form, name, label, optional, hint, ...input }: Bound<T> & Pick<ComponentProps<"input">, "type" | "inputMode" | "autoComplete" | "maxLength">) {
  const numbers = useNumbersOnly((input.inputMode && NUMBER_KINDS[input.inputMode]) ?? null);
  const { onChange, onBlur, ...registered } = form.register(name);
  return (
    <Field id={fieldId(name)} label={label} optional={optional} hint={hint} error={numbers.message ? null : errorOf(form, name)}>
      {(control) => (
        <>
          <Input
            autoComplete="off"
            {...input}
            {...control}
            {...registered}
            aria-invalid={numbers.message ? true : control["aria-invalid"]}
            onChange={(event) => {
              const typed = event.currentTarget;
              const accepted = numbers.accept(typed.value);
              if (accepted === null) return undoTyping(typed, String(form.getValues(name) ?? ""));
              if (accepted !== typed.value) typed.value = accepted;
              void onChange(event);
            }}
            onBlur={(event) => {
              numbers.clear();
              void onBlur(event);
            }}
          />
          <NumbersOnlyNote message={numbers.message} />
        </>
      )}
    </Field>
  );
}

export function LongTextField<T extends FieldValues>({ form, name, label, optional, hint }: Bound<T>) {
  return (
    <Field id={fieldId(name)} label={label} optional={optional} hint={hint} error={errorOf(form, name)}>
      {(control) => <Textarea {...control} {...form.register(name)} />}
    </Field>
  );
}

export function SelectField<T extends FieldValues>({ form, name, label, optional, hint, options, placeholder }: Bound<T> & { options: SelectOption[]; placeholder?: string }) {
  return (
    <Controller
      control={form.control}
      name={name}
      render={({ field, fieldState }) => (
        <Field id={fieldId(name)} label={label} optional={optional} hint={hint} error={fieldState.error?.message}>
          {(control) => (
            <SearchSelect
              {...control}
              // An optional choice can be taken back.
              options={optional ? [{ value: "", label: placeholder ?? "None" }, ...options] : options}
              placeholder={placeholder}
              value={field.value ?? ""}
              onChange={field.onChange}
              onBlur={field.onBlur}
            />
          )}
        </Field>
      )}
    />
  );
}

/** Digits only. The value is a number, or null while the box is empty. */
export function WholeNumberInput({ control, value, onChange, onBlur }: { control: FieldControl; value: number | null; onChange: (value: number | null) => void; onBlur?: () => void }) {
  const numbers = useNumbersOnly("numeric");
  return (
    <>
      <Input
        {...control}
        aria-invalid={numbers.message ? true : control["aria-invalid"]}
        inputMode="numeric"
        autoComplete="off"
        maxLength={6}
        className="text-right tabular-nums"
        value={value ?? ""}
        onChange={(event) => {
          const text = numbers.accept(event.target.value);
          if (text !== null) onChange(text === "" ? null : Number(text));
        }}
        onBlur={() => {
          numbers.clear();
          onBlur?.();
        }}
      />
      <NumbersOnlyNote message={numbers.message} />
    </>
  );
}

export function WholeNumberField<T extends FieldValues>({ form, name, label, optional, hint }: Bound<T>) {
  return (
    <Controller
      control={form.control}
      name={name}
      render={({ field, fieldState }) => (
        <Field id={fieldId(name)} label={label} optional={optional} hint={hint} error={fieldState.error?.message}>
          {(control) => <WholeNumberInput control={control} value={field.value} onChange={field.onChange} onBlur={field.onBlur} />}
        </Field>
      )}
    />
  );
}

/** `onChanged` runs after each change, to check fields that depend on the amount. */
export function MoneyField<T extends FieldValues>({ form, name, label, optional, hint, onChanged }: Bound<T> & { onChanged?: () => void }) {
  return (
    <Controller
      control={form.control}
      name={name}
      render={({ field, fieldState }) => (
        <Field id={fieldId(name)} label={label} optional={optional} hint={hint} error={fieldState.error?.message}>
          {(control) => <MoneyInput {...control} value={field.value} onChange={(kobo) => { field.onChange(kobo); onChanged?.(); }} onBlur={field.onBlur} />}
        </Field>
      )}
    />
  );
}

export function BoundDateField<T extends FieldValues>({ form, name, label, optional, hint, min, max }: Omit<Bound<T>, "hint"> & DateLimits & { hint?: string }) {
  return (
    <Controller
      control={form.control}
      name={name}
      render={({ field, fieldState }) => (
        <DateField id={fieldId(name)} label={label} optional={optional} hint={hint} error={fieldState.error?.message} value={field.value} min={min} max={max} onChange={field.onChange} onBlur={field.onBlur} />
      )}
    />
  );
}

/** The top and bottom of every form: what is wrong, and the buttons. */
export function FormProblems({ problems, failure }: { problems: FormProblem[]; failure?: string | null }) {
  return (
    <>
      <FormErrorSummary problems={problems} />
      {failure && <p role="alert" className="rounded-lg bg-danger p-3 text-danger-foreground">{failure}</p>}
    </>
  );
}

export function DraftStatus({ savedAt, hasFailed }: { savedAt: string | null; hasFailed: boolean }) {
  return (
    <p role="status" className="type-small min-h-5 text-muted-foreground tabular-nums">
      {hasFailed ? "The draft could not be saved. Your text is still here; we try again at your next change." : savedAt && `Draft saved ${formatTime(savedAt)}`}
    </p>
  );
}

type FormDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: ReactNode;
  submitLabel: string;
  busyLabel: string;
  isBusy: boolean;
  problems: FormProblem[];
  failure: string | null;
  onSubmit: FormEventHandler;
  children: ReactNode;
};

/** A short form over the page. What was typed stays if it is closed by accident. */
export function FormDialog({ open, onOpenChange, title, description, submitLabel, busyLabel, isBusy, problems, failure, onSubmit, children }: FormDialogProps) {
  return (
    <Dialog open={open} onOpenChange={(next) => !isBusy && onOpenChange(next)}>
      <DialogContent showCloseButton={false}>
        <form noValidate onSubmit={onSubmit} className="flex min-w-0 flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          <FormProblems problems={problems.length > 1 ? problems : []} failure={failure} />
          {children}
          <DialogFooter>
            <Button variant="outline" disabled={isBusy} onClick={() => onOpenChange(false)}>Go back</Button>
            <Button type="submit" disabled={isBusy}>{isBusy ? busyLabel : submitLabel}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
