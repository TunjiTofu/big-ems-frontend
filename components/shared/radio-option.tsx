"use client";

import type { ReactNode } from "react";
import { useIsReady } from "@/hooks/use-is-ready";
import { cn } from "@/lib/utils";

type RadioOptionProps = {
  /** The same for every option in one question. */
  name: string;
  isChosen: boolean;
  onChoose: () => void;
  onBlur?: () => void;
  children: ReactNode;
};

/** One answer in a list of answers. The whole row is the touch target. */
export function RadioOption({ name, isChosen, onChoose, onBlur, children }: RadioOptionProps) {
  const isReady = useIsReady();
  return (
    <label className={cn("flex min-h-11 items-start gap-3 px-3 py-2.5 hover:bg-accent/50 sm:min-h-9 sm:py-2", isChosen && "bg-accent")}>
      <input type="radio" name={name} checked={isChosen} disabled={!isReady} onChange={onChoose} onBlur={onBlur} className="mt-0.5 size-5 shrink-0 accent-primary outline-offset-2 focus-visible:outline-2 sm:size-4" />
      <span className="min-w-0 flex-1">{children}</span>
    </label>
  );
}
