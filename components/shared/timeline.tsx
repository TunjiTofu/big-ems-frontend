import type { ReactNode } from "react";
import { RelativeTime } from "./relative-time";

export type TimelineEvent = {
  id: string;
  /** What happened, for example "Moved from Checkout to Stockroom". */
  title: string;
  person: string;
  /** UTC timestamp. */
  at: string;
  detail?: ReactNode;
};

/** Dated history, newest first, as the caller orders it. */
export function Timeline({ events }: { events: TimelineEvent[] }) {
  return (
    <ol className="flex flex-col">
      {events.map((event) => (
        <li key={event.id} className="relative flex flex-col gap-0.5 border-l-2 pb-5 pl-5 last:border-transparent last:pb-0">
          <span aria-hidden className="absolute top-1.5 -left-[6px] size-2.5 rounded-full bg-primary" />
          <p className="font-medium">{event.title}</p>
          <p className="type-small text-muted-foreground">{event.person}, <RelativeTime value={event.at} /></p>
          {event.detail && <div className="mt-1">{event.detail}</div>}
        </li>
      ))}
    </ol>
  );
}
