import type { ReactNode } from "react";

/** Labels and values, one per line, or stacked in a narrow side panel. Lines without a value are left out. */
export function DetailsList({ rows }: { rows: [label: string, value: ReactNode][] }) {
  return (
    <dl className="@container divide-y">
      {rows.map(([label, value]) =>
        value === null || value === undefined || value === false || value === "" ? null : (
          <div key={label} className="grid gap-x-3 py-2 @min-[17rem]:grid-cols-[minmax(6.5rem,10rem)_minmax(0,1fr)] first:pt-0 last:pb-0">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="break-words tabular-nums">{value}</dd>
          </div>
        ),
      )}
    </dl>
  );
}
