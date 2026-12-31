"use client";

import { useMemo } from "react";
import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList } from "@/components/ui/combobox";
import type { OrgNode } from "@/lib/api/types";
import type { FieldControl } from "./field";

type OrgOption = OrgNode & { depth: number; trail: string };

/** Puts children under parents and works out how far to indent each one. */
export function toTree(nodes: OrgNode[]): OrgOption[] {
  const ids = new Set(nodes.map((node) => node.id));
  const walk = (parentId: string | null, depth: number, trail: string[]): OrgOption[] =>
    nodes
      // A node whose parent is out of scope becomes a top entry.
      .filter((node) => (parentId === null ? node.parentId === null || !ids.has(node.parentId) : node.parentId === parentId))
      .flatMap((node) => [
        { ...node, depth, trail: [...trail, node.name].join(", ") },
        ...walk(node.id, depth + 1, [...trail, node.name]),
      ]);
  return walk(null, 0, []);
}

type OrgPickerProps = {
  control: FieldControl;
  /** Every node from the API. */
  nodes: OrgNode[];
  /** Whether this person may choose a node, usually `can(permission, { orgPath: node.path })`. */
  isInScope: (node: OrgNode) => boolean;
  value: string | null;
  onChange: (nodeId: string | null) => void;
};

export function OrgPicker({ control, nodes, isInScope, value, onChange }: OrgPickerProps) {
  const options = useMemo(() => toTree(nodes.filter(isInScope)), [nodes, isInScope]);
  const selected = options.find((option) => option.id === value) ?? null;
  return (
    <Combobox
      items={options}
      value={selected}
      onValueChange={(option: OrgOption | null) => onChange(option?.id ?? null)}
      itemToStringLabel={(option: OrgOption) => option.name}
      isItemEqualToValue={(a: OrgOption, b: OrgOption) => a.id === b.id}
      // Matching the whole trail keeps a unit's departments in view when its name is typed.
      filter={(option: OrgOption, query: string) => option.trail.toLowerCase().includes(query.trim().toLowerCase())}
    >
      <ComboboxInput {...control} placeholder="Unit or department" className="w-full" showClear={selected !== null} />
      <ComboboxContent>
        <ComboboxEmpty>No unit or department matches.</ComboboxEmpty>
        <ComboboxList aria-label="Units and departments">
          {(option: OrgOption) => (
            <ComboboxItem key={option.id} value={option} aria-label={option.trail}>
              <span style={{ paddingInlineStart: `${option.depth * 1.25}rem` }} className={option.depth === 0 ? "font-medium" : undefined}>
                {option.name}
              </span>
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
