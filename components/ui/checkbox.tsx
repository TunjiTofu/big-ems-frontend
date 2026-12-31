"use client";

import type { ComponentProps, ReactNode } from "react";
import { useIsReady } from "@/hooks/use-is-ready";
import { cn } from "@/lib/utils";

/** The browser's own checkbox with its label. The whole label is the touch target. */
export function Checkbox({ className, children, disabled, ...props }: Omit<ComponentProps<"input">, "type"> & { children: ReactNode }) {
  const isReady = useIsReady();
  return (
    <label className={cn("flex min-h-11 w-fit items-center gap-2.5 has-disabled:text-muted-foreground sm:min-h-8", className)}>
      <input type="checkbox" className="size-5 shrink-0 accent-primary outline-offset-2 focus-visible:outline-2 sm:size-4" {...props} disabled={disabled || !isReady} />
      {children}
    </label>
  );
}
