"use client";

import { type ComponentProps, useState } from "react";
import { flushSync } from "react-dom";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { formatMoney, parseMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import { NumbersOnlyNote, useNumbersOnly } from "./numbers-only";

/** `value` is in kobo. Null means that no price is set. */
export function Money({ value, className }: { value: number | null; className?: string }) {
  if (value === null) return <span className={cn("text-muted-foreground", className)}>No price set</span>;
  return <span className={cn("whitespace-nowrap tabular-nums", className)}>{formatMoney(value)}</span>;
}

/** Keeps digits, one decimal point and at most two decimals, then adds thousands separators. */
function tidy(raw: string, allowNegative: boolean): string {
  const isNegative = allowNegative && /^\s*[-−]/.test(raw);
  const [whole, ...decimals] = raw.replace(/[^\d.]/g, "").split(".");
  const grouped = whole.replace(/^0+(?=\d)/, "").replace(/\B(?=(\d{3})+$)/g, ",");
  const fraction = decimals.length ? `.${decimals.join("").slice(0, 2)}` : "";
  return `${isNegative ? "-" : ""}${grouped}${fraction}`;
}

function toKobo(text: string): number | null {
  const isNegative = text.startsWith("-");
  const kobo = parseMoney(text.replace("-", ""));
  return kobo === null ? null : isNegative ? -kobo : kobo;
}

const toText = (kobo: number | null) => (kobo === null ? "" : formatMoney(kobo).replace("₦", "").replace("−", "-"));

type MoneyInputProps = Omit<ComponentProps<"input">, "value" | "onChange" | "type" | "size"> & {
  /** Kobo, or null while empty. */
  value: number | null;
  onChange: (kobo: number | null) => void;
  allowNegative?: boolean;
};

export function MoneyInput({ value, onChange, allowNegative = false, onBlur, ...props }: MoneyInputProps) {
  // What is being typed, for example "1,200." Null when the field shows the saved value.
  const [draft, setDraft] = useState<string | null>(null);
  const numbers = useNumbersOnly(allowNegative ? "negative" : "decimal");
  return (
    <>
    <InputGroup>
      <InputGroupAddon aria-hidden className="text-base text-muted-foreground sm:text-sm">₦</InputGroupAddon>
      <InputGroupInput
        {...props}
        aria-invalid={numbers.message ? true : props["aria-invalid"]}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        className="text-right tabular-nums"
        value={draft ?? toText(value)}
        onChange={(event) => {
          const input = event.currentTarget;
          if (numbers.accept(input.value) === null) return;
          const caret = input.selectionStart ?? input.value.length;
          const charactersBefore = input.value.slice(0, caret).replace(/[^\d.]/g, "").length;
          const text = tidy(input.value, allowNegative);
          flushSync(() => {
            setDraft(text);
            onChange(toKobo(text));
          });
          // Separators move the text, so put the caret back after the same digit.
          let position = 0;
          for (let seen = 0; position < text.length && seen < charactersBefore; position += 1) {
            if (/[\d.]/.test(text[position])) seen += 1;
          }
          if (position === 0 && caret > 0) position = text.length;
          input.setSelectionRange(position, position);
        }}
        onBlur={(event) => {
          setDraft(null);
          numbers.clear();
          onBlur?.(event);
        }}
      />
    </InputGroup>
    <NumbersOnlyNote message={numbers.message} />
    </>
  );
}
