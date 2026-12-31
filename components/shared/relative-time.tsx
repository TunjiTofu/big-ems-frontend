"use client";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useNow } from "@/hooks/use-now";
import { formatDateTime, formatRelativeTime } from "@/lib/format";

/** "3 hours ago" for the last 24 hours, with the exact time on hover or focus. */
export function RelativeTime({ value }: { value: string }) {
  const now = useNow();
  const exact = formatDateTime(value);
  const text = now ? formatRelativeTime(value, now) : exact;
  if (text === exact) return <time dateTime={value} className="tabular-nums">{exact}</time>;
  return (
    <Tooltip>
      <TooltipTrigger
        render={<time dateTime={value} tabIndex={0} />}
        className="rounded-sm tabular-nums underline decoration-dotted underline-offset-3"
      >
        {text}
      </TooltipTrigger>
      <TooltipContent>{exact}</TooltipContent>
    </Tooltip>
  );
}
