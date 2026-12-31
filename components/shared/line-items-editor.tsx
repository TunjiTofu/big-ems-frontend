"use client";

import { PlusIcon, Trash2Icon } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, type FieldControl } from "./field";
import { Money, MoneyInput } from "./money";
import { NumbersOnlyNote, useNumbersOnly } from "./numbers-only";
import { SearchSelect } from "./search-select";

export type LineItem = {
  id: string;
  /** The item in the catalogue. Null for one that is typed in. */
  itemId: string | null;
  item: string;
  quantity: number | null;
  unitOfMeasure: string;
  /** Kobo. */
  unitCost: number | null;
};
export type LineItemField = "item" | "quantity" | "unitOfMeasure" | "unitCost";
export type LineItemErrors = Record<string, Partial<Record<LineItemField, string>>>;
type CatalogueChoice = { id: string; name: string; unitOfMeasure: string; /** Kobo, for one. */ estimate: number };
const UNLISTED = "unlisted";

export const newLineItem = (): LineItem => ({ id: crypto.randomUUID(), itemId: null, item: "", quantity: null, unitOfMeasure: "", unitCost: null });
/** Kobo, rounded once per line. Null until both figures are in. */
export const lineTotal = ({ quantity, unitCost }: LineItem): number | null =>
  quantity === null || unitCost === null ? null : Math.round(quantity * unitCost);
export const linesTotal = (lines: LineItem[]): number => lines.reduce((sum, line) => sum + (lineTotal(line) ?? 0), 0);

export function QuantityInput({ control, value, onChange, onBlur }: { control: FieldControl; value: number | null; onChange: (value: number | null) => void; onBlur?: () => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const numbers = useNumbersOnly("decimal");
  return (
    <>
    <Input
      {...control}
      aria-invalid={numbers.message ? true : control["aria-invalid"]}
      inputMode="decimal"
      autoComplete="off"
      className="text-right tabular-nums"
      value={draft ?? value ?? ""}
      onChange={(event) => {
        const text = numbers.accept(event.target.value)?.replace(/,/g, "");
        if (text === undefined) return;
        setDraft(text);
        onChange(/^\d+\.?\d*$|^\.\d+$/.test(text) ? Number(text) : null);
      }}
      onBlur={() => {
        setDraft(null);
        numbers.clear();
        onBlur?.();
      }}
    />
    <NumbersOnlyNote message={numbers.message} />
    </>
  );
}

type LineItemsEditorProps = {
  lines: LineItem[];
  onChange: (lines: LineItem[]) => void;
  errors?: LineItemErrors;
  /** With a catalogue, an item is chosen from it, or typed in after "Item not listed". */
  catalogue?: CatalogueChoice[];
  itemLabel?: string;
  /** The id of an input, so that an error summary can link to it. */
  idFor?: (index: number, field: LineItemField) => string;
  /** When a field is left. */
  onLeave?: (index: number, field: LineItemField) => void;
};

/** Rows on wide screens, stacked cards on phones. */
export function LineItemsEditor({ lines, onChange, errors = {}, catalogue, itemLabel = "Item", idFor, onLeave }: LineItemsEditorProps) {
  const idPrefix = useId();
  const addButton = useRef<HTMLButtonElement>(null);
  const [focusLine, setFocusLine] = useState<string | null>(null);
  // Lines where "Item not listed" was chosen and nothing is typed yet.
  const [unlisted, setUnlisted] = useState<string[]>([]);
  const list = useRef<HTMLOListElement>(null);
  const inputId = (index: number, field: LineItemField) => idFor?.(index, field) ?? `${idPrefix}-${lines[index].id}-${field}`;

  useEffect(() => {
    if (focusLine) list.current?.querySelector<HTMLInputElement>(`[data-line="${focusLine}"] input`)?.focus();
  }, [focusLine]);

  const edit = (id: string, change: Partial<LineItem>) =>
    onChange(lines.map((line) => (line.id === id ? { ...line, ...change } : line)));

  return (
    <div className="flex flex-col gap-3">
      <ol ref={list} className="flex flex-col gap-3">
        {lines.map((line, index) => {
          const lineErrors = errors[line.id] ?? {};
          const isListed = line.itemId !== null;
          const isTyped = !catalogue || (!isListed && (line.item !== "" || unlisted.includes(line.id)));
          const leave = (field: LineItemField) => () => onLeave?.(index, field);
          return (
            <li key={line.id} data-line={line.id} className="rounded-lg border bg-card p-4">
              <div className="mb-2 flex items-center justify-between gap-3">
                <h3 className="font-medium">Line {index + 1}</h3>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove line ${index + 1}${line.item ? `: ${line.item}` : ""}`}
                  onClick={() => {
                    onChange(lines.filter(({ id }) => id !== line.id));
                    addButton.current?.focus();
                  }}
                >
                  <Trash2Icon aria-hidden />
                </Button>
              </div>
              <div className="grid grid-cols-2 items-start gap-3 sm:grid-cols-[2fr_1fr_1fr_1.5fr]">
                <div className="flex flex-col gap-3 max-sm:col-span-2">
                  {catalogue && (
                    <Field label={itemLabel} id={isTyped ? undefined : inputId(index, "item")} error={isTyped ? undefined : lineErrors.item}>
                      {(control) => (
                        <SearchSelect
                          {...control}
                          options={[...catalogue.map((item) => ({ value: item.id, label: item.name })), { value: UNLISTED, label: "Item not listed" }]}
                          always={UNLISTED}
                          value={line.itemId ?? (isTyped ? UNLISTED : "")}
                          onBlur={leave("item")}
                          onChange={(id) => {
                            const item = catalogue.find((candidate) => candidate.id === id);
                            setUnlisted(item ? unlisted.filter((lineId) => lineId !== line.id) : [...unlisted, line.id]);
                            edit(line.id, item ? { itemId: item.id, item: item.name, unitOfMeasure: item.unitOfMeasure, unitCost: item.estimate } : { itemId: null, item: "", unitOfMeasure: "", unitCost: null });
                          }}
                        />
                      )}
                    </Field>
                  )}
                  {isTyped && (
                    <Field label={catalogue ? "Name of the item" : itemLabel} id={inputId(index, "item")} error={lineErrors.item}>
                      {(control) => <Input {...control} value={line.item} onBlur={leave("item")} onChange={(event) => edit(line.id, { item: event.target.value })} />}
                    </Field>
                  )}
                </div>
                <Field label="Quantity" id={inputId(index, "quantity")} error={lineErrors.quantity}>
                  {(control) => <QuantityInput control={control} onBlur={leave("quantity")} value={line.quantity} onChange={(quantity) => edit(line.id, { quantity })} />}
                </Field>
                <Field label="Measure" id={inputId(index, "unitOfMeasure")} error={lineErrors.unitOfMeasure}>
                  {(control) => <Input {...control} value={line.unitOfMeasure} readOnly={isListed} className="read-only:bg-muted" onBlur={leave("unitOfMeasure")} onChange={(event) => edit(line.id, { unitOfMeasure: event.target.value })} />}
                </Field>
                <div className="max-sm:col-span-2">
                  <Field label="Estimated unit cost" id={inputId(index, "unitCost")} error={lineErrors.unitCost}>
                    {(control) => <MoneyInput {...control} value={line.unitCost} onBlur={leave("unitCost")} onChange={(unitCost) => edit(line.id, { unitCost })} />}
                  </Field>
                </div>
              </div>
              <p className="mt-3 flex justify-between gap-4 border-t pt-3">
                <span className="text-muted-foreground">Line total</span>
                <Money value={lineTotal(line) ?? 0} className="font-medium" />
              </p>
            </li>
          );
        })}
      </ol>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button
          ref={addButton}
          variant="outline"
          onClick={() => {
            const line = newLineItem();
            onChange([...lines, line]);
            setFocusLine(line.id);
          }}
        >
          <PlusIcon aria-hidden />
          Add line
        </Button>
        <p aria-live="polite" className="font-semibold">Total <Money value={linesTotal(lines)} /></p>
      </div>
    </div>
  );
}
