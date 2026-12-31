"use client";

import { CircleCheckIcon, InfoIcon, TriangleAlertIcon } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

const TONES = {
  success: { className: "bg-success text-success-foreground", Icon: CircleCheckIcon },
  info: { className: "bg-progress text-progress-foreground", Icon: InfoIcon },
  warning: { className: "bg-warning text-warning-foreground", Icon: TriangleAlertIcon },
} as const;

type NoticeProps = {
  tone: keyof typeof TONES;
  /** Moves the keyboard and screen reader here, for a result that replaces the form or button just used. */
  takesFocus?: boolean;
  children: ReactNode;
};

/** A short message in the page. */
export function Notice({ tone, takesFocus = false, children }: NoticeProps) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!takesFocus) return;
    ref.current?.focus();
    // A dialog that closes now gives the keyboard back to its button a moment later, so ask once more.
    const timer = setTimeout(() => ref.current?.focus(), 0);
    return () => clearTimeout(timer);
  }, [takesFocus, children]);
  const { className, Icon } = TONES[tone];
  return (
    <div ref={ref} role={tone === "success" ? "status" : undefined} tabIndex={takesFocus ? -1 : undefined} className={cn("flex gap-2.5 rounded-lg p-3 outline-none print:hidden", className)}>
      <Icon aria-hidden className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0 break-words">{children}</div>
    </div>
  );
}

/** Marks a figure that BIG has not confirmed. */
export const SampleTag = () => <span className="type-small rounded-sm bg-neutral px-1.5 py-0.5 text-neutral-foreground">Sample</span>;
