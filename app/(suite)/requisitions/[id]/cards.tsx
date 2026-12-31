import { DetailsList } from "@/components/shared/details-list";
import { Money } from "@/components/shared/money";
import { Notice } from "@/components/shared/notice";
import { SectionCard } from "@/components/shared/section-card";
import { Timeline } from "@/components/shared/timeline";
import type { ApprovalDetail, CashAdvance, RequisitionDecisionInfo } from "@/lib/api/types";
import { formatDate, formatDateTime, formatMoney, formatNumber } from "@/lib/format";
import { balanceText, spentOf } from "@/modules/requisitions/rules";

type Requisition = ApprovalDetail & { info: RequisitionDecisionInfo };
const STARTED = ["approved", "being_fulfilled", "partly_fulfilled", "fulfilled"];

/** What was asked for, what has arrived and what is still to come. Shows once the request is approved. */
export function SupplyCard({ item }: { item: Requisition }) {
  const { lines, supplies, started } = item.info;
  if (!STARTED.includes(item.status)) return null;
  return (
    <SectionCard title="Fulfilment">
      <div className="flex flex-col gap-4">
        {started && supplies.length === 0 && <p>{started.by} started on this at {formatDateTime(started.at)}.</p>}
        <ul className="divide-y">
          {lines.map((line) => {
            const balance = Math.round((line.quantity - line.supplied) * 1000) / 1000;
            return (
              <li key={line.id} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-2 first:pt-0">
                <span className="min-w-0 break-words">{line.description} <span className="text-muted-foreground">({line.unitOfMeasure})</span></span>
                <span className="tabular-nums">
                  {formatNumber(line.supplied)} of {formatNumber(line.quantity)} supplied{balance > 0 ? <strong className="font-medium">, {formatNumber(balance)} to come</strong> : ""}
                </span>
              </li>
            );
          })}
        </ul>
        {supplies.length === 0 ? (
          <p className="text-muted-foreground">Nothing has been supplied yet.</p>
        ) : (
          <div className="flex flex-col gap-3 border-t pt-4">
            <h3 className="font-medium">What was supplied</h3>
            <Timeline
              events={[...supplies].reverse().map((supply) => ({
                id: supply.id, title: `Supplied on ${formatDate(supply.date)}`, person: `Recorded by ${supply.by}`, at: supply.at,
                detail: (
                  <>
                    <ul>
                      {supply.lines.map(({ lineId, quantity }) => {
                        const line = lines.find((candidate) => candidate.id === lineId);
                        return <li key={lineId} className="break-words tabular-nums">{line?.description} ({line?.unitOfMeasure}): {formatNumber(quantity)}</li>;
                      })}
                    </ul>
                    {supply.note && <p className="break-words">{supply.note}</p>}
                  </>
                ),
              }))}
            />
          </div>
        )}
      </div>
    </SectionCard>
  );
}

/** Advance, spent, and the balance to return or claim. */
export function AdvanceSums({ advance, spent }: { advance: number; spent: number }) {
  const balance = balanceText(advance, spent);
  return <DetailsList rows={[["Advance", formatMoney(advance)], ["Spent", formatMoney(spent)], [balance.label, <strong key="balance">{formatMoney(balance.amount)}</strong>]]} />;
}

/** Shows once there is money to account for. */
export function AdvanceCard({ item, advance }: { item: Requisition; advance: CashAdvance }) {
  const { released, retirement, returned, accepted, retireBy, daysOverdue } = advance;
  if (!released) return null;
  return (
    <SectionCard title="Cash advance">
      <div className="flex flex-col gap-4">
        {returned && <Notice tone="warning"><p className="font-medium">{returned.by} returned the receipts:</p><p>{returned.comment}</p></Notice>}
        {daysOverdue > 0 && <Notice tone="warning">{formatNumber(daysOverdue)} {daysOverdue === 1 ? "day" : "days"} overdue.</Notice>}
        <DetailsList
          rows={[
            ["Released", `${formatDate(released.on)}, by ${released.by}`],
            ["Payment reference", released.reference],
            ["Retire by", formatDate(retireBy)],
            ["Receipts sent", retirement && formatDateTime(retirement.submittedAt)],
            ["Accepted", accepted && `${accepted.by}, ${formatDateTime(accepted.at)}`],
          ]}
        />
        {retirement && (
          <div className="flex flex-col gap-3 border-t pt-4">
            <h3 className="font-medium">Receipts</h3>
            {retirement.receipts.length === 0 ? (
              <p>None of the money was spent.</p>
            ) : (
              <ul className="divide-y">
                {retirement.receipts.map((receipt) => (
                  <li key={receipt.id} className="flex justify-between gap-4 py-2 first:pt-0">
                    <span className="min-w-0"><span className="block break-words">{receipt.description}</span><span className="type-small block text-muted-foreground tabular-nums">{formatDate(receipt.date)}</span></span>
                    <Money value={receipt.amount} />
                  </li>
                ))}
              </ul>
            )}
            <AdvanceSums advance={item.amount ?? 0} spent={spentOf(retirement.receipts)} />
            <DetailsList rows={[["Files", retirement.attachments.map((file) => file.name).join(", ")], ["Note", retirement.note]]} />
          </div>
        )}
      </div>
    </SectionCard>
  );
}
