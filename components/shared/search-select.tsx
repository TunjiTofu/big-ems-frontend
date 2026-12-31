"use client";

import type { ComponentProps } from "react";
import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList } from "@/components/ui/combobox";
import { cn } from "@/lib/utils";

export type SelectOption = { value: string; label: string };

type SearchSelectProps = Pick<ComponentProps<"input">, "id" | "aria-label" | "aria-describedby" | "aria-invalid" | "onBlur" | "ref"> & {
  options: SelectOption[];
  /** An empty value shows the option for it, such as "All units", or else the placeholder. */
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  /** A choice that stays in the list whatever is typed, such as "Item not listed". */
  always?: string;
  className?: string;
};

/** Every choice from a list. Open it and pick, or type to narrow the list. */
export function SearchSelect({ options, value, onChange, placeholder = "Choose one", always, className, ...control }: SearchSelectProps) {
  // The list holds plain values, not objects: a new object on every render would reset what is being typed.
  const labelOf = (item: string) => options.find((option) => option.value === item)?.label ?? "";
  const isChosen = options.some((option) => option.value === value);
  return (
    <Combobox
      items={options.map((option) => option.value)}
      value={isChosen ? value : null}
      // Emptying the box is the start of a search, not a choice.
      onValueChange={(next: string | null) => next !== null && next !== value && onChange(next)}
      itemToStringLabel={labelOf}
      filter={(item: string, query: string) => item === always || labelOf(item).toLowerCase().includes(query.trim().toLowerCase())}
      autoHighlight
    >
      <ComboboxInput
        {...control}
        autoComplete="off"
        placeholder={placeholder}
        className={cn("w-full", className)}
        // Typing then replaces the current choice instead of adding to it.
        onFocus={(event) => event.currentTarget.select()}
        onClick={(event) => event.currentTarget.select()}
      />
      <ComboboxContent className="min-w-48">
        <ComboboxEmpty>Nothing matches. Try another word.</ComboboxEmpty>
        <ComboboxList aria-label="Choices">
          {(item: string) => <ComboboxItem key={item} value={item}>{labelOf(item)}</ComboboxItem>}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
