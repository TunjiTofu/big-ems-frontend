import { SampleTag } from "@/components/shared/notice";
import type { LeaveBalance } from "@/lib/api/types";
import { formatNumber } from "@/lib/format";
import { plural } from "./request-rules";

/** Days left for each type of leave that keeps a balance. */
export function Balances({ balances, emptyText }: { balances: LeaveBalance[]; emptyText: string }) {
  if (balances.length === 0) return <p>{emptyText}</p>;
  return (
    <ul className="divide-y">
      {balances.map((balance) => (
        <li key={balance.typeId} className="flex flex-col gap-0.5 py-3 first:pt-0 last:pb-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-medium">{balance.name}</h3>
            {balance.sample && <SampleTag />}
          </div>
          <p className="tabular-nums"><strong className="type-section-title text-navy">{formatNumber(balance.remaining)}</strong> of {plural(balance.entitled, "day")} left</p>
          <p className="type-small text-muted-foreground tabular-nums">
            {formatNumber(balance.taken)} taken or booked{balance.pending > 0 && `, ${formatNumber(balance.pending)} waiting for approval`}
          </p>
        </li>
      ))}
    </ul>
  );
}
