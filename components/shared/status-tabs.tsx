"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { formatNumber } from "@/lib/format";

export type StatusTab = { value: string; label: string; count?: number; isYourTurn?: boolean };

type StatusTabsProps = {
  label: string;
  tabs: StatusTab[];
  value: string;
  hrefFor: (value: string) => string;
  onChange: (value: string) => void;
};

/** The tabs above a list, each with its count. They are links, so a tab can be bookmarked. */
export function StatusTabs({ label, tabs, value, hrefFor, onChange }: StatusTabsProps) {
  const list = useRef<HTMLUListElement>(null);
  // On phones a long row scrolls. The open tab has to be in sight.
  useEffect(() => {
    const row = list.current;
    const active = row?.querySelector<HTMLElement>("[aria-current]");
    if (!row || !active) return;
    const [seen, wanted] = [row.getBoundingClientRect(), active.getBoundingClientRect()];
    if (wanted.right > seen.right) row.scrollLeft += wanted.right - seen.right;
    else if (wanted.left < seen.left) row.scrollLeft -= seen.left - wanted.left;
  }, [value, tabs.length]);
  return (
    <nav aria-label={label} className="border-b">
      <ul ref={list} className="-mb-px flex gap-1 overflow-x-auto max-sm:justify-between">
        {tabs.map((tab) => {
          const isActive = tab.value === value;
          return (
            <li key={tab.value}>
              <Link
                href={hrefFor(tab.value)}
                prefetch={false}
                aria-current={isActive ? "page" : undefined}
                onNavigate={(event) => {
                  event.preventDefault();
                  onChange(tab.value);
                }}
                className={cn(
                  "flex h-11 items-center gap-1 border-b-2 border-transparent px-0.5 max-sm:text-sm sm:gap-2 whitespace-nowrap -outline-offset-2 hover:text-primary focus-visible:outline-2 sm:px-3",
                  isActive ? "border-primary font-medium text-primary" : "text-muted-foreground",
                )}
              >
                {tab.label}
                {tab.count !== undefined && (
                  <span
                    className={cn(
                      "rounded-full px-1.5 text-xs/5 font-semibold tabular-nums",
                      tab.isYourTurn && tab.count > 0 ? "bg-your-turn text-your-turn-foreground" : "bg-neutral text-neutral-foreground",
                    )}
                  >
                    {formatNumber(tab.count)}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
