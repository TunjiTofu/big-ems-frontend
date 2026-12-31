import { TriangleAlertIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Money } from "@/components/shared/money";
import { topUpOf } from "./request-text";
import type { ApprovalDetail, LeaveDecisionInfo, RequisitionDecisionInfo, VoucherSection } from "@/lib/api/types";
import { addDays } from "@/lib/dates";
import { formatDate, formatDateRange, formatMoney, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { costOf } from "@/modules/requisitions/rules";

const plural = (count: number, word: string) => `${formatNumber(count)} ${word}${Math.abs(count) === 1 ? "" : "s"}`;

/** "11–15 Jan 2027, 18 Jan 2027" instead of every date on its own. */
function inRanges(dates: string[]): string {
  const ranges: { start: string; end: string }[] = [];
  for (const date of dates) {
    const last = ranges.at(-1);
    if (last && addDays(last.end, 1) === date) last.end = date;
    else ranges.push({ start: date, end: date });
  }
  return ranges.map(({ start, end }) => formatDateRange(start, end)).join(", ");
}

function Fact({ label, children, isWide }: { label: string; children: ReactNode; isWide?: boolean }) {
  return (
    <div className={cn("min-w-0", isWide && "col-span-full")}>
      <dt className="type-small text-muted-foreground">{label}</dt>
      <dd className="break-words tabular-nums">{children}</dd>
    </div>
  );
}
const Facts = ({ children }: { children: ReactNode }) => <dl className="grid grid-cols-2 gap-x-4 gap-y-3">{children}</dl>;

function Warning({ children }: { children: ReactNode }) {
  return (
    <div className="flex gap-2.5 rounded-md bg-warning p-3 text-warning-foreground">
      <TriangleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** The few facts a decision rests on. They come before the buttons, and fit one phone screen. */
export function KeyFacts({ item }: { item: ApprovalDetail }) {
  const { info, dates, amount } = item;
  if (info.kind === "leave") {
    return (
      <Facts>
        <Fact label="Dates">{dates && formatDateRange(dates.start, dates.end)}</Fact>
        <Fact label="Leave type">{info.leaveType}</Fact>
        <Fact label="Length">{plural(info.days.workingDays, "working day")}</Fact>
        <Fact label="Balance after">
          {info.balance ? <span className={cn(info.balance.after < 0 && "text-destructive")}>{plural(info.balance.after, "day")}</span> : "No balance is kept for this type"}
        </Fact>
      </Facts>
    );
  }
  if (info.kind === "requisition") {
    const after = info.limit && info.limit.remaining - (info.limit.isReserved ? 0 : (amount ?? 0));
    return (
      <Facts>
        <Fact label="Total"><strong className="type-section-title break-all">{formatMoney(amount ?? 0)}</strong></Fact>
        <Fact label={info.limit?.isReserved ? "Limit remaining" : "Limit left after this"}>
          {after === null ? "No limit is set" : <span className={cn("break-all", after < 0 && "text-destructive")}>{after < 0 ? `Over by ${formatMoney(-after)}` : formatMoney(after)}</span>}
        </Fact>
        <Fact label="Type">{info.requisitionType}</Fact>
        <Fact label="Needed by">{formatDate(info.neededBy)}</Fact>
        {info.advance && <Fact label="Retire by">{formatDate(info.advance.retireBy)}</Fact>}
      </Facts>
    );
  }
  const topUp = topUpOf(info);
  if (topUp) {
    return (
      <Facts>
        <Fact label="Extra amount"><strong className="type-section-title break-all">{formatMoney(topUp.amount)}</strong></Fact>
        <Fact label="Approved now">{formatMoney(amount ?? 0)}</Fact>
        <Fact label="Total with this">{formatMoney((amount ?? 0) + topUp.amount)}</Fact>
        <Fact label="Payer">{info.payer}</Fact>
        <Fact label="Why more is needed" isWide>{topUp.reason}</Fact>
        <Fact label={info.guests.length === 1 ? "Guest" : "Guests"} isWide>{info.guests.join(", ")}</Fact>
      </Facts>
    );
  }
  const booked = info.sections.filter(({ id }) => id === "A" || id === "B").flatMap(({ lines }) => lines);
  return (
    <Facts>
      <Fact label={info.guests.length === 1 ? "Guest" : "Guests"} isWide>{info.guests.join(", ")}</Fact>
      <Fact label="Dates">{dates && formatDateRange(dates.start, dates.end)}, {plural(info.nights, "night")}</Fact>
      {item.status === "awaiting_room_check" && <Fact label="Rooms and halls" isWide>{booked.length === 0 ? "None asked for" : booked.map(({ description, working }) => `${description}, ${working?.split(" × ").slice(1).join(", ")}`).join("; ")}</Fact>}
      <Fact label="Department">{info.department}</Fact>
      <Fact label="Payer">{info.payer}</Fact>
      <Fact label="Grand total"><strong className="type-section-title break-all">{formatMoney(amount ?? 0)}</strong></Fact>
    </Facts>
  );
}

function LeaveInfo({ info }: { info: LeaveDecisionInfo }) {
  const { calendarDays, nonWorkingDays, holidays, workingDays } = info.days;
  const { clashes, staffing } = info;
  return (
    <>
      <p className="tabular-nums">
        {plural(calendarDays, "calendar day")}
        {nonWorkingDays > 0 && ` − ${plural(nonWorkingDays, "non-working day")}`}
        {holidays > 0 && ` − ${plural(holidays, "public holiday")}`} = {plural(workingDays, "working day")}.
        {info.balance && ` Balance before: ${plural(info.balance.before, "day")}. Balance after: ${plural(info.balance.after, "day")}.`}
      </p>
      <dl className="flex flex-col gap-3">
        {info.reason && <Fact label="Reason">{info.reason}</Fact>}
        {info.reliefOfficer && <Fact label="Relief officer">{info.reliefOfficer}</Fact>}
        {info.contact && <Fact label="Contact while away">{info.contact}</Fact>}
        {info.attachments === null ? (
          <Fact label="Files">A file is attached. Only Group HR can open it.</Fact>
        ) : (
          info.attachments.length > 0 && <Fact label="Files">{info.attachments.map((file) => file.name).join(", ")}</Fact>
        )}
      </dl>
      <div className="flex flex-col gap-2">
        <h3 className="font-medium">Others away on these dates</h3>
        {clashes.length === 0 ? (
          <p>Nobody else in the department is away.</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {clashes.map((person) => (
              <li key={`${person.name}-${person.start}`} className="flex flex-wrap justify-between gap-x-4">
                <span className="break-words">{person.name}</span>
                <span className="tabular-nums">{formatDateRange(person.start, person.end)}</span>
              </li>
            ))}
          </ul>
        )}
        {staffing.shortDates.length > 0 && (
          <Warning>
            If this is approved, the department has fewer than {plural(staffing.minimum, "person").replace("persons", "people")} on{" "}
            {inRanges(staffing.shortDates)}. This does not stop an approval.
          </Warning>
        )}
      </div>
    </>
  );
}

/** One priced line: what it is and how it was worked out on the left, the amount on the right. */
function PricedLine({ description, working, amount }: { description: string; working: string | null; amount: number }) {
  return (
    <li className="flex justify-between gap-4 py-2">
      <span className="min-w-0">
        <span className="block break-words">{description}</span>
        {working && <span className="type-small block text-muted-foreground tabular-nums">{working}</span>}
      </span>
      <Money value={amount} />
    </li>
  );
}
const TotalLine = ({ label, amount }: { label: string; amount: number }) => (
  <p className="flex flex-wrap justify-between gap-x-4 border-t pt-2 font-semibold"><span>{label}</span><Money value={amount} /></p>
);

function RequisitionInfo({ info, total }: { info: RequisitionDecisionInfo; total: number }) {
  return (
    <>
      <dl className="flex flex-col gap-3">
        <Fact label="Purpose">{info.purpose}</Fact>
        <Fact label="Budget line">{info.budgetLine}{info.limit && `, ${formatMoney(info.limit.remaining)} remaining now`}</Fact>
        {info.attachments.length > 0 && <Fact label="Files">{info.attachments.map((file) => file.name).join(", ")}</Fact>}
      </dl>
      {info.lines.length > 0 && <div className="flex flex-col">
        <h3 className="font-medium">Items</h3>
        <ul className="divide-y">
          {info.lines.map((line) => (
            <PricedLine key={line.id} description={line.description} working={`${formatNumber(line.quantity)} × ${formatMoney(line.unitCost)} per ${line.unitOfMeasure}`} amount={costOf(line)} />
          ))}
        </ul>
        <TotalLine label="Total" amount={total} />
      </div>}
    </>
  );
}

/** Sections A to E with their lines, and the grand total. */
export function VoucherSections({ sections, total }: { sections: VoucherSection[]; total: number }) {
  return (
    <div className="flex flex-col gap-4">
      {sections.map((section) => (
        <div key={section.id} className="flex flex-col">
          <h3 className="flex flex-wrap justify-between gap-x-4 font-medium">
            <span>{section.id}. {section.name}</span>
            <Money value={section.subtotal} />
          </h3>
          <ul className="divide-y">{section.lines.map((line, index) => <PricedLine key={index} {...line} />)}</ul>
        </div>
      ))}
      <TotalLine label="Grand total" amount={total} />
    </div>
  );
}

export function DecisionInfo({ item }: { item: ApprovalDetail }) {
  const { info } = item;
  if (info.kind === "leave") return <LeaveInfo info={info} />;
  if (info.kind === "requisition") return <RequisitionInfo info={info} total={item.amount ?? 0} />;
  return <VoucherSections sections={info.sections} total={info.sections.reduce((sum, { subtotal }) => sum + subtotal, 0)} />;
}
