"use client";

import { CalendarIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { type DateLimits, dateProblem } from "@/lib/date-limits";
import { type CalendarDate, isoWeekday, parseTypedDate } from "@/lib/dates";
import { formatDate } from "@/lib/format";
import { Field, type FieldControl } from "./field";

export type DateRangeValue = { start: CalendarDate | null; end: CalendarDate | null };

// The calendar works in local dates. Only year, month and day cross over, so nothing shifts.
const toLocal = (date: CalendarDate) => {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(year, month - 1, day);
};
const fromLocal = (date: Date): CalendarDate =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((part) => String(part).padStart(2, "0")).join("-");

/** Days outside the limits cannot be picked, and months without a single choice cannot be opened. */
const calendarLimits = ({ min, max }: DateLimits) => ({
  disabled: [...(min ? [{ before: toLocal(min) }] : []), ...(max ? [{ after: toLocal(max) }] : [])],
  startMonth: min ? toLocal(min) : undefined,
  endMonth: max ? toLocal(max) : undefined,
});

type DateInputProps = { control: FieldControl; value: CalendarDate | null; onChange: (date: CalendarDate | null) => void; onInvalid: (isInvalid: boolean) => void };

function DateInput({ control, value, onChange, onInvalid }: DateInputProps) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <Input
      {...control}
      autoComplete="off"
      className="tabular-nums"
      value={draft ?? (value ? formatDate(value) : "")}
      onChange={(event) => {
        setDraft(event.target.value);
        // A full date counts at once. Waiting for blur would move the form under a click on "Save".
        const date = parseTypedDate(event.target.value);
        if (date) onInvalid(false);
        // Half a date is no date. Else pressing Enter would send the one from before.
        if (date !== value) onChange(date);
      }}
      onBlur={() => {
        if (draft === null) return;
        const date = parseTypedDate(draft);
        const isInvalid = date === null && draft.trim() !== "";
        onInvalid(isInvalid);
        onChange(date);
        // Keep what was typed when it cannot be read, so it can be corrected.
        if (!isInvalid) setDraft(null);
      }}
    />
  );
}

type DateFieldProps = DateLimits & {
  id?: string;
  label: string;
  optional?: boolean;
  hint?: string;
  error?: string | null;
  value: CalendarDate | null;
  onChange: (date: CalendarDate | null) => void;
  onBlur?: () => void;
};

/** One date, typed or picked. Give `max` today for anything that has already happened. */
export function DateField({ id, label, optional, hint, error, value, min, max, onChange, onBlur }: DateFieldProps) {
  const [isInvalid, setIsInvalid] = useState(false);
  const [picks, setPicks] = useState(0);
  return (
    <Field id={id} label={label} optional={optional} hint={hint} error={isInvalid ? UNREADABLE : (value && dateProblem(value, { min, max })) || error}>
      {(control) => (
        <div className="flex gap-2" onBlur={onBlur}>
          <DateInput key={picks} control={control} value={value} onChange={onChange} onInvalid={setIsInvalid} />
          <Popover>
            <PopoverTrigger render={<Button variant="outline" size="icon" aria-label={`Pick a date: ${label}`} />}>
              <CalendarIcon aria-hidden />
            </PopoverTrigger>
            <PopoverContent align="end" aria-label="Calendar" className="w-auto">
              <Calendar
                mode="single"
                {...calendarLimits({ min, max })}
                weekStartsOn={1}
                defaultMonth={value ? toLocal(value) : undefined}
                selected={value ? toLocal(value) : undefined}
                onSelect={(date) => {
                  setIsInvalid(false);
                  setPicks((count) => count + 1);
                  onChange(date ? fromLocal(date) : null);
                }}
                labels={{ labelDayButton: (date) => formatDate(fromLocal(date)) }}
              />
            </PopoverContent>
          </Popover>
        </div>
      )}
    </Field>
  );
}

type DateRangePickerProps = {
  /** The first day that can be chosen. */
  min?: CalendarDate | null;
  startLabel?: string;
  endLabel?: string;
  value: DateRangeValue;
  onChange: (value: DateRangeValue) => void;
  /** ISO weekdays worked: 1 is Monday. */
  workingWeek?: readonly number[];
  holidays?: readonly { date: CalendarDate; name: string }[];
  /** Set these when an error summary has to link to the inputs. */
  startId?: string;
  endId?: string;
  startError?: string | null;
  /** From the form, for example an overlap. */
  error?: string | null;
};

const UNREADABLE = "Enter a date like 11 Jan 2027 or 11/01/2027.";

export function DateRangePicker({
  startLabel = "Start date", endLabel = "End date", value, onChange, workingWeek = [1, 2, 3, 4, 5], holidays = [], startId, endId, startError, error, min,
}: DateRangePickerProps) {
  const [invalid, setInvalid] = useState({ start: false, end: false });
  // Remounts the inputs after a pick, so an unreadable draft does not hide the new date.
  const [picks, setPicks] = useState(0);
  const { start, end } = value;

  const isBackwards = start !== null && end !== null && end < start;
  const endError = invalid.end
    ? UNREADABLE
    : isBackwards
      ? "The end date is before the start date. Choose a later end date."
      : error;

  const holidayOn = (date: Date) => holidays.find((holiday) => holiday.date === fromLocal(date));
  const isNonWorking = (date: Date) => !workingWeek.includes(isoWeekday(fromLocal(date)));

  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-[1fr_1fr_auto]">
        <Field id={startId} label={startLabel} error={invalid.start ? UNREADABLE : (start && dateProblem(start, { min })) || startError}>
          {(control) => (
            <DateInput
              key={picks}
              control={control}
              value={start}
              onChange={(date) => onChange({ start: date, end })}
              onInvalid={(isInvalid) => setInvalid((current) => ({ ...current, start: isInvalid }))}
            />
          )}
        </Field>
        <Field id={endId} label={endLabel} error={endError}>
          {(control) => (
            <DateInput
              key={picks}
              control={control}
              value={end}
              onChange={(date) => onChange({ start, end: date })}
              onInvalid={(isInvalid) => setInvalid((current) => ({ ...current, end: isInvalid }))}
            />
          )}
        </Field>
        <Popover>
          <PopoverTrigger render={<Button variant="outline" className="sm:mt-[26px]" />}>
            <CalendarIcon aria-hidden />
            Pick dates
          </PopoverTrigger>
          <PopoverContent align="end" aria-label="Calendar" className="w-auto">
            <Calendar
              mode="range"
              {...calendarLimits({ min })}
              weekStartsOn={1}
              defaultMonth={start ? toLocal(start) : undefined}
              selected={isBackwards ? undefined : { from: start ? toLocal(start) : undefined, to: end ? toLocal(end) : undefined }}
              onSelect={(range) => {
                setInvalid({ start: false, end: false });
                setPicks((count) => count + 1);
                onChange({ start: range?.from ? fromLocal(range.from) : null, end: range?.to ? fromLocal(range.to) : null });
              }}
              modifiers={{ holiday: (date) => holidayOn(date) !== undefined, nonWorking: isNonWorking }}
              modifiersClassNames={{
                nonWorking: "[&_button]:text-muted-foreground [&_button]:line-through",
                holiday: "[&_button]:underline [&_button]:decoration-2 [&_button]:underline-offset-4 [&_button]:font-semibold",
              }}
              labels={{
                labelDayButton: (date) => {
                  const holiday = holidayOn(date);
                  const note = holiday ? `, public holiday: ${holiday.name}` : isNonWorking(date) ? ", not a working day" : "";
                  return `${formatDate(fromLocal(date))}${note}`;
                },
              }}
            />
            <ul className="type-small flex flex-col gap-1 border-t pt-2 text-muted-foreground">
              <li><span className="line-through">12</span> Not a working day</li>
              <li><span className="font-semibold underline decoration-2 underline-offset-4">12</span> Public holiday</li>
            </ul>
          </PopoverContent>
        </Popover>
      </div>
    </div>
  );
}
