"use client";

import { type ReactNode, useId } from "react";

/** Spread onto the input inside a Field. */
export type FieldControl = {
  id: string;
  "aria-describedby": string | undefined;
  "aria-invalid": true | undefined;
};

type FieldProps = {
  label: string;
  optional?: boolean;
  hint?: ReactNode;
  error?: string | null;
  /** Set it when an error summary has to link to this field. */
  id?: string;
  children: (control: FieldControl) => ReactNode;
};

export function Field({ label, optional, hint, error, id, children }: FieldProps) {
  const generatedId = useId();
  const controlId = id ?? generatedId;
  const describedBy = [hint && `${controlId}-hint`, error && `${controlId}-error`].filter(Boolean).join(" ");
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={controlId} className="font-medium">
        {label}
        {optional && <span className="font-normal text-muted-foreground"> (optional)</span>}
      </label>
      {hint && <p id={`${controlId}-hint`} className="type-small text-muted-foreground">{hint}</p>}
      {children({ id: controlId, "aria-describedby": describedBy || undefined, "aria-invalid": error ? true : undefined })}
      {error && <p id={`${controlId}-error`} className="type-small text-destructive">{error}</p>}
    </div>
  );
}

export type FormProblem = { fieldId: string; message: string };

/** Goes at the top of a form after a failed submit. Then call `focusFirstProblem`. */
export function FormErrorSummary({ problems }: { problems: FormProblem[] }) {
  if (problems.length === 0) return null;
  return (
    <div role="alert" className="rounded-lg border border-destructive bg-danger p-4 text-danger-foreground">
      <p className="font-medium">
        {problems.length === 1 ? "There is a problem with this form." : `There are ${problems.length} problems with this form.`}
      </p>
      <ul className="mt-2 list-disc pl-5">
        {problems.map(({ fieldId, message }) => (
          <li key={fieldId}>
            <a
              href={`#${fieldId}`}
              className="underline underline-offset-2"
              onClick={(event) => {
                event.preventDefault();
                document.getElementById(fieldId)?.focus();
              }}
            >
              {message}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

export const focusFirstProblem = (problems: FormProblem[]) => {
  if (problems[0]) document.getElementById(problems[0].fieldId)?.focus();
};
