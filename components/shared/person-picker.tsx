"use client";

import { Combobox as ComboboxPrimitive } from "@base-ui/react";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Combobox, ComboboxContent, ComboboxInput, ComboboxItem, ComboboxList } from "@/components/ui/combobox";
import type { FieldControl } from "./field";

export type PersonOption = {
  id: string;
  name: string;
  staffNo: string | null;
  jobTitle: string;
  unit: string;
};

type PersonPickerProps<T extends PersonOption> = {
  control: FieldControl;
  value: T | null;
  onChange: (person: T | null) => void;
  /** Finds people by name or staff number. Also names this list in the cache. */
  source: string;
  search: (query: string, signal: AbortSignal) => Promise<T[]>;
};

/** Job title and unit tell people with similar names apart. */
export function PersonPicker<T extends PersonOption>({ control, value, onChange, source, search }: PersonPickerProps<T>) {
  const [text, setText] = useState(value?.name ?? "");
  const [query, setQuery] = useState("");
  // After a choice the box holds the chosen name, which is not a new search.
  const wanted = text === value?.name ? "" : text.trim();
  useEffect(() => {
    const timer = setTimeout(() => setQuery(wanted), 250);
    return () => clearTimeout(timer);
  }, [wanted]);

  const people = useQuery({
    queryKey: ["person-picker", source, query],
    queryFn: ({ signal }) => search(query, signal),
    placeholderData: (previous) => previous,
  });
  const items = people.data ?? [];
  const isSearching = people.isFetching || query !== wanted;
  const status = people.isError
    ? "The list could not be loaded. Type again to retry."
    : isSearching
      ? "Searching…"
      : items.length === 0
        ? "Nobody matches. Check the name or staff number."
        : null;

  return (
    <Combobox
      items={items}
      filter={null}
      value={value}
      onValueChange={(person: T | null) => onChange(person)}
      inputValue={text}
      onInputValueChange={(next: string) => setText(next)}
      itemToStringLabel={(person: T) => person.name}
      isItemEqualToValue={(a: T, b: T) => a.id === b.id}
    >
      <ComboboxInput {...control} placeholder="Name or staff number" className="w-full" showClear={value !== null} />
      <ComboboxContent>
        <ComboboxPrimitive.Status className="type-small px-3 text-muted-foreground">
          {status && <p className="py-2">{status}</p>}
        </ComboboxPrimitive.Status>
        <ComboboxList aria-label="People">
          {(person: T) => (
            <ComboboxItem key={person.id} value={person}>
              <span className="flex min-w-0 flex-col py-1">
                <span className="break-words">{person.name}</span>
                <span className="type-small text-muted-foreground">
                  {[person.jobTitle, person.unit, person.staffNo].filter(Boolean).join(" · ")}
                </span>
              </span>
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
