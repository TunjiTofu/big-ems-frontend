import { DetailsList } from "@/components/shared/details-list";
import { Money } from "@/components/shared/money";
import { RelativeTime } from "@/components/shared/relative-time";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import type { VoucherCharge } from "@/lib/api/types";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import { compareSections } from "@/modules/vouchers/rules";
import type { Voucher } from "./dialogs";

/** Every charge, newest first. One that was removed stays, crossed out. */
export function ChargeList({ charges, onRemove }: { charges: VoucherCharge[]; onRemove?: (charge: VoucherCharge) => void }) {
  if (charges.length === 0) return <p className="text-muted-foreground">Nothing has been charged yet.</p>;
  return (
    <ul className="divide-y">
      {[...charges].reverse().map((charge) => (
        <li key={charge.id} className="flex items-start justify-between gap-3 py-2 first:pt-0">
          <div className="min-w-0">
            <p className={cn("break-words", charge.removed && "text-muted-foreground line-through")}>{charge.description}</p>
            {charge.working && charge.working !== "Estimate" && <p className="type-small text-muted-foreground tabular-nums">{charge.working}</p>}
            <p className="type-small text-muted-foreground">{charge.by}, <RelativeTime value={charge.at} /></p>
            {charge.paidByGuest && !charge.removed && <p className="type-small font-medium">Paid by the guest</p>}
            {charge.removed && <p className="type-small">Removed by {charge.removed.by}: {charge.removed.reason}</p>}
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1">
            <Money value={charge.amount} className={cn("font-medium", charge.removed && "text-muted-foreground line-through")} />
            {onRemove && !charge.removed && !charge.isRoom && <Button variant="ghost" className="-mr-3 text-destructive" aria-label={`Remove ${charge.description}, ${formatMoney(charge.amount)}`} onClick={() => onRemove(charge)}>Remove</Button>}
          </div>
        </li>
      ))}
    </ul>
  );
}

const TOP_UP_STATES = { waiting: "Waiting for signatures", approved: "Approved", returned: "Returned", declined: "Declined", withdrawn: "Withdrawn at check-out" } as const;

/** The stay, what was used against what was approved, and the payment. */
export function StayCards({ item }: { item: Voucher }) {
  const { stay, charges, charged, balance, topUps, settlement, payer } = item.info;
  if (!stay) return null;
  const rows = compareSections(item.info);
  return (
    <>
      <SectionCard title="Stay">
        <DetailsList rows={[
          ["Checked in", `${formatDate(stay.checkedInOn)}, by ${stay.checkedInBy}`],
          ["Room numbers", stay.roomNumbers],
          ["Checked out", stay.checkedOutOn && `${formatDate(stay.checkedOutOn)}, by ${stay.checkedOutBy}`],
          [stay.checkedOutOn ? "Not used" : "Balance remaining", <strong key="balance">{formatMoney(balance)}</strong>],
        ]} />
      </SectionCard>
      <SectionCard title="Approved and used" padded={false}>
        {/* The wrapper scrolls on narrow phones, never the page. */}
        <div className="overflow-x-auto px-4 pb-4 sm:px-5 sm:pb-5" tabIndex={0} role="region" aria-label="Approved and used, by section">
          <table className="w-full tabular-nums max-sm:text-sm">
            <thead><tr className="border-b text-left text-muted-foreground"><th scope="col" className="py-2 pr-3 font-medium">Section</th><th scope="col" className="py-2 pr-3 text-right font-medium">Approved</th><th scope="col" className="py-2 text-right font-medium">Used</th></tr></thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-b">
                  <th scope="row" className="py-2 pr-3 text-left font-normal">{row.name}</th>
                  <td className="py-2 pr-3 text-right"><Money value={row.approved} /></td>
                  <td className="py-2 text-right"><Money value={row.actual} className={cn(row.actual > row.approved && row.id !== "T" && "font-semibold")} /></td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr className="font-semibold"><th scope="row" className="py-2 pr-3 text-left">Total</th><td className="py-2 pr-3 text-right"><Money value={item.amount ?? 0} /></td><td className="py-2 text-right"><Money value={charged} /></td></tr></tfoot>
          </table>
        </div>
      </SectionCard>
      <SectionCard title="Charges"><ChargeList charges={charges} /></SectionCard>
      {topUps.length > 0 && <SectionCard title="Top-ups"><TopUpList topUps={topUps} /></SectionCard>}
      {settlement && (
        <SectionCard title="Payment">
          <DetailsList rows={[["Amount", formatMoney(settlement.amount)], ["Paid by", payer], ["Date paid", formatDate(settlement.on)], ["Payment reference", settlement.reference], ["Recorded", `${settlement.by}, ${formatDateTime(settlement.at)}`]]} />
        </SectionCard>
      )}
    </>
  );
}

export function TopUpList({ topUps }: { topUps: Voucher["info"]["topUps"] }) {
  return (
    <ul className="divide-y">
      {[...topUps].reverse().map((topUp) => (
        <li key={topUp.id} className="flex justify-between gap-3 py-2 first:pt-0">
          <div className="min-w-0"><p className="font-medium">{TOP_UP_STATES[topUp.state]}</p><p className="break-words">{topUp.reason}</p><p className="type-small text-muted-foreground">{topUp.by}, <RelativeTime value={topUp.at} /></p></div>
          <Money value={topUp.amount} className="font-medium" />
        </li>
      ))}
    </ul>
  );
}
