import { cn } from "@/lib/utils";

/** Amber for what waits on this person; plain for anything else, such as unread notifications. */
export function CountBadge({ count, meaning, isYourTurn = false, className }: { count: number; meaning: string; isYourTurn?: boolean; className?: string }) {
  if (count === 0) return null;
  return (
    <span
      className={cn(
        "inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-xs font-semibold tabular-nums",
        isYourTurn ? "bg-your-turn text-your-turn-foreground" : "bg-primary text-primary-foreground",
        className,
      )}
    >
      <span aria-hidden>{count > 99 ? "99+" : count}</span>
      <span className="sr-only"> {count} {meaning}</span>
    </span>
  );
}
