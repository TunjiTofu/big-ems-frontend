"use client";

import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useSession } from "@/components/shell/session-context";
import { queries } from "@/lib/api/queries";
import type { Permission } from "@/lib/permissions";
import { Field } from "./field";
import { SearchSelect } from "./search-select";

/** The row of filters above a list: two columns on phones, one line on wider screens. */
export const FilterRow = ({ children }: { children: ReactNode }) => <div className="grid grid-cols-2 gap-3 empty:hidden sm:flex sm:flex-wrap print:hidden">{children}</div>;

type FilterProps = { label: string; value: string; options: { value: string; label: string }[]; onChange: (value: string | null) => void };
export function FilterSelect({ label, value, options, onChange }: FilterProps) {
  return (
    <Field label={label}>
      {(control) => (
        <SearchSelect {...control} className="sm:w-48" options={options} value={value} onChange={(next) => onChange(next || null)} />
      )}
    </Field>
  );
}

/** The units a person may look into with this permission, and the name of any place. */
export function usePlaces(permission: Permission) {
  const { can } = useSession();
  const nodes = useQuery(queries.orgNodes()).data?.data ?? [];
  return {
    nodes,
    units: nodes.filter((node) => (node.kind === "unit" || node.kind === "office") && can(permission, { orgPath: node.path })),
    nameOf: (id: string | undefined) => nodes.find((node) => node.id === id)?.name ?? "chosen unit",
  };
}

/** Shows only to people who see more than one unit. `all` overrides the unit switcher. */
export function UnitFilter({ permission, value, onChange }: { permission: Permission; value: string | undefined; onChange: (unit: string) => void }) {
  const { units } = usePlaces(permission);
  if (units.length < 2) return null;
  return <FilterSelect label="Unit" value={value ?? "all"} options={[{ value: "all", label: "All units" }, ...units.map(({ id, name }) => ({ value: id, label: name }))]} onChange={(unit) => onChange(unit ?? "all")} />;
}
