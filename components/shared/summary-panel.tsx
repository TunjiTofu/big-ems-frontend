"use client";

import { ChevronDownIcon, ChevronUpIcon } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type SummaryRow = { label: string; value: ReactNode; isProblem?: boolean };

type SummaryPanelProps = {
  title: string;
  rows: SummaryRow[];
  total: SummaryRow;
  /** For example "This will go to: Unit Manager → Group Finance". */
  children?: ReactNode;
  /** False keeps it in the page on phones. */
  pinned?: boolean;
};

const Row = ({ label, value, isProblem }: SummaryRow) => (
  <div className={cn("flex items-baseline justify-between gap-4", isProblem && "text-destructive")}>
    <dt>{label}</dt>
    <dd className="text-right tabular-nums">{value}</dd>
  </div>
);

/** Beside a form on wide screens; a bar at the bottom of the screen on phones. */
export function SummaryPanel({ title, rows, total, children, pinned = true }: SummaryPanelProps) {
  const [isOpen, setIsOpen] = useState(false);
  const titleId = useId();
  const detailsId = useId();
  return (
    <>
      <section
        aria-labelledby={titleId}
        className={cn(
          "border bg-card p-4 sm:static sm:rounded-lg sm:p-5 lg:sticky lg:top-20",
          pinned ? "fixed inset-x-0 bottom-(--shell-bottom,0px) z-30 border-x-0 sm:z-auto sm:border-x" : "rounded-lg",
        )}
      >
        <h2 id={titleId} className="type-section-title max-sm:sr-only">{title}</h2>
        <div id={detailsId} className={cn("flex flex-col gap-3 max-sm:mb-3 max-sm:max-h-[50dvh] max-sm:overflow-y-auto sm:mt-3", !isOpen && "max-sm:hidden")}>
          <dl className="flex flex-col gap-2">{rows.map((row) => <Row key={row.label} {...row} />)}</dl>
          {children}
        </div>
        <div className="flex items-center justify-between gap-3 sm:mt-3 sm:border-t sm:pt-3">
          <dl className="flex-1 font-semibold" aria-live="polite"><Row {...total} /></dl>
          <Button
            variant="outline"
            size="icon"
            className="sm:hidden"
            aria-expanded={isOpen}
            aria-controls={detailsId}
            aria-label={isOpen ? "Hide details" : "Show details"}
            onClick={() => setIsOpen(!isOpen)}
          >
            {isOpen ? <ChevronDownIcon aria-hidden /> : <ChevronUpIcon aria-hidden />}
          </Button>
        </div>
      </section>
      {/* Room for the fixed bar, so it never covers the end of the page. */}
      {pinned && <div aria-hidden className="h-20 sm:hidden" />}
    </>
  );
}
