"use client";

import { useState } from "react";
import type { FieldErrors, FieldValues, Path, UseFormReturn } from "react-hook-form";
import { type FormProblem, focusFirstProblem } from "@/components/shared/field";
import { ApiError } from "@/lib/api/client";

/** The id of the input for a form value, so that an error summary can link to it. */
export const fieldId = (name: string) => `field-${name.replaceAll(".", "-")}`;

export const messageOf = (problem: unknown) => (problem instanceof ApiError ? problem.message : "That did not work. Try again in a moment.");

function problemsOf(errors: object, path: string[] = []): FormProblem[] {
  return Object.entries(errors).flatMap(([key, error]) => {
    if (!error || typeof error !== "object" || key === "root" || key === "ref") return [];
    const name = [...path, key];
    if (typeof error.message === "string" && error.message) return [{ fieldId: fieldId(name.join(".")), message: error.message }];
    return problemsOf(error, name);
  });
}

/** Errors in the order the fields have on the page. */
function inPageOrder(problems: FormProblem[]) {
  const placed = problems.map((problem) => ({ problem, element: document.getElementById(problem.fieldId) }));
  return placed
    .sort((a, b) => (a.element && b.element ? (a.element.compareDocumentPosition(b.element) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1) : a.element ? -1 : b.element ? 1 : 0))
    .map(({ problem }) => problem);
}

/**
 * Sends a form once, and puts what is wrong where it belongs: beside its field with a summary at
 * the top, or in one message when it is about no single field. What was typed always stays.
 */
export function useSubmit<Input extends FieldValues>(form: UseFormReturn<Input>, send: (values: Input) => Promise<void>) {
  const [failure, setFailure] = useState<string | null>(null);
  const [problems, setProblems] = useState<FormProblem[]>([]);
  // Stays true while the next page loads, so that a second click sends nothing.
  const [isSent, setIsSent] = useState(false);

  const show = (found: FormProblem[]) => {
    const ordered = inPageOrder(found);
    setProblems(ordered);
    focusFirstProblem(ordered);
  };
  const submit = form.handleSubmit(
    async (values) => {
      setFailure(null);
      setProblems([]);
      try {
        await send(values);
        setIsSent(true);
      } catch (problem) {
        const errors = Object.entries(problem instanceof ApiError ? problem.errors : {});
        const placed = errors.filter(([name]) => document.getElementById(fieldId(name)));
        for (const [name, [message]] of placed) form.setError(name as Path<Input>, { message });
        if (placed.length > 0) show(placed.map(([name, [message]]) => ({ fieldId: fieldId(name), message })));
        else setFailure(messageOf(problem));
      }
    },
    (errors: FieldErrors<Input>) => {
      setFailure(null);
      show(problemsOf(errors));
    },
  );
  // A field put right leaves the summary.
  const open = problems.filter(({ fieldId: id }) => problemsOf(form.formState.errors).some((problem) => problem.fieldId === id));
  return { submit, failure, problems: open, isBusy: form.formState.isSubmitting || isSent };
}
