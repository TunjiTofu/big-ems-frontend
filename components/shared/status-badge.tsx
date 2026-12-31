import { cn } from "@/lib/utils";
import { STATUSES, type Status, TONE_CLASSES } from "./status";

const BADGE = "type-small inline-flex w-fit items-center rounded-sm px-2 py-0.5 font-medium whitespace-nowrap";

/** Amber appears only when the record waits on the person looking at it. */
export function StatusBadge({ status, isYourTurn = false }: { status: Status; isYourTurn?: boolean }) {
  const { label, tone } = STATUSES[status];
  return (
    <span className={cn(BADGE, TONE_CLASSES[isYourTurn ? "your-turn" : tone])}>
      {isYourTurn ? "Your turn" : label}
    </span>
  );
}
