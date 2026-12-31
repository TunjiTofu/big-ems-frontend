"use client";

import { useState } from "react";

export type NumberKind = "numeric" | "decimal" | "negative" | "tel";

// What may stand in the field while it is being typed. The form still checks the finished number.
const ALLOWED: Record<NumberKind, RegExp> = {
  numeric: /^\d*$/,
  decimal: /^[\d,]*\.?\d*$/,
  negative: /^[-−]?[\d,]*\.?\d*$/,
  tel: /^\+?[\d ]*$/,
};
const messageFor = (kind: NumberKind, text: string) => {
  if (kind === "numeric" && /^[\d.,]*$/.test(text)) return "Only whole numbers can be typed here.";
  return kind === "tel" ? "Only numbers can be typed here, with + at the start for a country code." : "Only numbers can be typed here.";
};

/** Refuses a change that holds anything but a number, as a whole, so that pasted text never turns into another number. */
export function useNumbersOnly(kind: NumberKind | null) {
  const [message, setMessage] = useState<string | null>(null);
  return {
    message,
    clear: () => setMessage(null),
    /** The text to keep, or null when the change is refused. */
    accept(text: string): string | null {
      if (kind === null) return text;
      const cleaned = kind === "tel" ? text : text.replace(/[\s₦]/g, "");
      const isAllowed = ALLOWED[kind].test(cleaned);
      setMessage(isAllowed ? null : messageFor(kind, cleaned));
      return isAllowed ? cleaned : null;
    },
  };
}

/** Said at once, because the refused character never shows. */
export const NumbersOnlyNote = ({ message }: { message: string | null }) =>
  message && <p role="alert" className="type-small text-destructive">{message}</p>;

/** Puts back what was there, with the caret where it was. */
export function undoTyping(input: HTMLInputElement, previous: string) {
  const caret = Math.max(0, (input.selectionStart ?? 0) - Math.max(0, input.value.length - previous.length));
  input.value = previous;
  input.setSelectionRange(caret, caret);
}
