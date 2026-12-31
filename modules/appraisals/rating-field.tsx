"use client";

import { RadioOption } from "@/components/shared/radio-option";
import type { Competency } from "@/lib/api/types";
import { cn } from "@/lib/utils";
import { LARGE_DIFFERENCE } from "./rules";

/** Marks two scores that are far apart, so that they are talked about. */
export const DifferenceMark = ({ from, to }: { from: number | null | undefined; to: number | null | undefined }) =>
  from && to && Math.abs(from - to) >= LARGE_DIFFERENCE ? <span className="type-small w-fit rounded-sm bg-warning px-2 py-0.5 font-medium text-warning-foreground">Large difference</span> : null;

type RatingFieldProps = {
  id: string;
  competency: Competency;
  value: number | null;
  onChange: (rating: number) => void;
  onBlur: () => void;
  error?: string;
  /** Earlier ratings, shown beside the level they chose: `{ "Self-rating": 4 }`. */
  others?: Record<string, number | undefined>;
};

/** A rating from 1 to 5, with what each level means beside it. */
export function RatingField({ id, competency, value, onChange, onBlur, error, others = {} }: RatingFieldProps) {
  return (
    <fieldset id={id} tabIndex={-1} aria-describedby={error ? `${id}-error` : undefined} className="flex min-w-0 flex-col gap-2 outline-none">
      <legend className="mb-2 font-medium">{competency.name}</legend>
      <div className={cn("divide-y overflow-hidden rounded-md border", error && "border-destructive")}>
        {competency.levels.map((level, index) => {
          const rating = index + 1;
          const marks = Object.entries(others).filter(([, other]) => other === rating).map(([name]) => name);
          return (
            <RadioOption key={rating} name={id} isChosen={value === rating} onChoose={() => onChange(rating)} onBlur={onBlur}>
              <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <span className="font-semibold tabular-nums">{rating}</span>
                <span className="min-w-0 flex-1 basis-48">{level}</span>
                {marks.map((name) => <span key={name} className="type-small rounded-sm bg-neutral px-1.5 py-0.5 text-neutral-foreground">{name}</span>)}
              </span>
            </RadioOption>
          );
        })}
      </div>
      {error && <p id={`${id}-error`} className="type-small text-destructive">{error}</p>}
    </fieldset>
  );
}
