"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { useState } from "react";
import { FilterRow, UnitFilter } from "@/components/shared/list-filters";
import { PageHeader } from "@/components/shared/page-header";
import { QueryView } from "@/components/shared/query-view";
import { EmptyState, Skeleton } from "@/components/shared/states";
import { useSession } from "@/components/shell/session-context";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useListParams } from "@/hooks/use-list-params";
import { queries, readUnit } from "@/lib/api/queries";
import type { AwayPerson, LeaveCalendar } from "@/lib/api/types";
import { type CalendarDate, isoWeekday, todayInLagos } from "@/lib/dates";
import { formatDate, formatDateRange } from "@/lib/format";
import { cn } from "@/lib/utils";
import { monthOf, nextMonth, previousMonth, readMonth, weeksOf } from "./month";

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const monthName = (month: string) => `${MONTHS[Number(month.slice(5)) - 1]} ${month.slice(0, 4)}`;
const SHOWN = 3;

type Day = { date: CalendarDate; holiday: string | null; isWorkday: boolean; away: AwayPerson[] };
const toDay = (date: CalendarDate, { workingWeek, holidays, people }: LeaveCalendar): Day => {
  const holiday = holidays.find((item) => item.date === date)?.name ?? null;
  const isWorkday = workingWeek.includes(isoWeekday(date)) && !holiday;
  // Rest days inside somebody's leave are not days they are missed.
  return { date, holiday, isWorkday, away: isWorkday ? people.filter((person) => person.start <= date && date <= person.end) : [] };
};

/** Who is away. It never says which type of leave. */
export function LeaveCalendarView() {
  const { can, unitId } = useSession();
  const { params, update } = useListParams();
  const month = readMonth(params);
  const unit = can("leave.view") ? readUnit(params, unitId) : undefined;
  const calendar = useQuery({ ...queries.leaveCalendar(month, unit), placeholderData: keepPreviousData });
  const thisMonth = monthOf(todayInLagos());
  const go = (next: string) => update({ month: next === thisMonth ? null : next });

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Leave calendar" description={can("leave.view") ? "Approved leave of the people you oversee." : "Approved leave in your department."} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex items-center gap-2 max-sm:w-full">
          <Button variant="outline" size="icon" aria-label="Previous month" onClick={() => go(previousMonth(month))}><ChevronLeftIcon aria-hidden /></Button>
          <h2 aria-live="polite" className="type-section-title min-w-40 text-center max-sm:flex-1">{monthName(month)}</h2>
          <Button variant="outline" size="icon" aria-label="Next month" onClick={() => go(nextMonth(month))}><ChevronRightIcon aria-hidden /></Button>
          {month !== thisMonth && <Button variant="outline" onClick={() => go(thisMonth)}>This month</Button>}
        </div>
        {can("leave.view") && <FilterRow><UnitFilter permission="leave.view" value={unit} onChange={(value) => update({ unit: value })} /></FilterRow>}
      </div>
      <QueryView query={calendar} skeleton={<Skeleton className="h-96 rounded-lg" />}>
        {({ data }) => (
          <div aria-busy={calendar.isPlaceholderData} className={cn(calendar.isPlaceholderData && "opacity-60")}>
            <MonthGrid month={month} calendar={data} />
            <DayList month={month} calendar={data} />
          </div>
        )}
      </QueryView>
    </div>
  );
}

function MonthGrid({ month, calendar }: { month: string; calendar: LeaveCalendar }) {
  const [open, setOpen] = useState<Day | null>(null);
  const today = todayInLagos();
  return (
    <div className="overflow-hidden rounded-lg border bg-card max-lg:hidden">
      <table className="w-full table-fixed border-collapse">
        <caption className="sr-only">People on leave in {monthName(month)}, {calendar.place}</caption>
        <thead className="bg-muted">
          <tr>{WEEKDAYS.map((name) => <th key={name} scope="col" className="border-b px-2 py-2 text-left font-medium">{name}</th>)}</tr>
        </thead>
        <tbody>
          {weeksOf(month).map((week) => (
            <tr key={week[0]}>
              {week.map((date) => {
                if (monthOf(date) !== month) return <td key={date} className="border-r border-b bg-background last:border-r-0" />;
                const day = toDay(date, calendar);
                return (
                  <td key={date} className={cn("h-28 border-r border-b p-2 align-top last:border-r-0", !day.isWorkday && "bg-muted")}>
                    <div className="flex flex-col gap-1">
                      <span className={cn("w-fit tabular-nums", date === today && "rounded-sm bg-primary px-1.5 font-semibold text-primary-foreground")}>
                        {Number(date.slice(8))}
                        {date === today && <span className="sr-only">, today</span>}
                      </span>
                      {day.holiday && <span className="type-small font-medium">{day.holiday}</span>}
                      {day.away.length > 0 && (
                        <ul className="flex flex-col gap-1">
                          {day.away.slice(0, SHOWN).map((person) => (
                            <li key={`${person.id}-${person.start}`} title={person.name} className="type-small truncate rounded-sm bg-progress px-1.5 py-0.5 text-progress-foreground">{person.name}</li>
                          ))}
                        </ul>
                      )}
                      {day.away.length > SHOWN && (
                        <button type="button" className="type-small w-fit rounded-sm px-1.5 text-primary hover:underline focus-visible:outline-2" onClick={() => setOpen(day)} aria-label={`${day.away.length - SHOWN} more on ${formatDate(date)}`}>
                          {day.away.length - SHOWN} more
                        </button>
                      )}
                    </div>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <Dialog open={open !== null} onOpenChange={(isOpen) => !isOpen && setOpen(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Away on {open && formatDate(open.date)}</DialogTitle>
            <DialogDescription>{calendar.place}</DialogDescription>
          </DialogHeader>
          {open && <People people={open.away} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

const People = ({ people }: { people: AwayPerson[] }) => (
  <ul className="flex flex-col gap-2">
    {people.map((person) => (
      <li key={`${person.id}-${person.start}`} className="min-w-0">
        <p className="break-words">{person.name}</p>
        <p className="type-small text-muted-foreground tabular-nums">{person.unit}, {formatDateRange(person.start, person.end)}</p>
      </li>
    ))}
  </ul>
);

/** Phones and tablets: only the days with something on them. */
function DayList({ month, calendar }: { month: string; calendar: LeaveCalendar }) {
  const today = todayInLagos();
  const days = weeksOf(month).flat().filter((date) => monthOf(date) === month).map((date) => toDay(date, calendar)).filter((day) => day.holiday || day.away.length > 0);
  if (days.length === 0) return <div className="rounded-lg border bg-card lg:hidden"><EmptyState>Nobody is away in {monthName(month)}.</EmptyState></div>;
  return (
    <ol aria-label={`People on leave in ${monthName(month)}`} className="flex flex-col divide-y rounded-lg border bg-card lg:hidden">
      {days.map((day) => (
        <li key={day.date} className="flex flex-col gap-2 p-4">
          <h3 className="font-medium tabular-nums">{WEEKDAYS[isoWeekday(day.date) - 1]}, {formatDate(day.date)}{day.date === today && " (today)"}</h3>
          {day.holiday && <p className="w-fit rounded-sm bg-muted px-2 py-0.5">Public holiday: {day.holiday}</p>}
          {day.away.length > 0 && <People people={day.away} />}
        </li>
      ))}
    </ol>
  );
}
