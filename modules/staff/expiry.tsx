import { TONE_CLASSES } from "@/components/shared/status";
import { type CalendarDate, todayInLagos } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { expiryOf } from "./labels";

export function Expiry({ date, words }: { date: CalendarDate; words?: { past: string; future: string } }) {
  const { text, tone } = expiryOf(date, todayInLagos(), words);
  return <span className={cn("tabular-nums", tone ? cn("type-small w-fit rounded-sm px-2 py-0.5 font-medium", TONE_CLASSES[tone]) : "text-muted-foreground")}>{text}</span>;
}
