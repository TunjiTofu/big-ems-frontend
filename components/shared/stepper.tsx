import { CheckIcon } from "lucide-react";
import { cn } from "@/lib/utils";

type StepperProps = {
  label: string;
  steps: string[];
  /** The step that is under way. */
  current: number;
  /** True when every step is done, the last one too. */
  isFinished?: boolean;
};

/** The stages of a record. On phones the bars show how far it is, and only the current step is named. */
export function Stepper({ label, steps, current, isFinished = false }: StepperProps) {
  return (
    <div className="flex flex-col gap-2">
      <p className="font-medium sm:hidden">{isFinished ? `${steps[current]}, finished` : `Step ${current + 1} of ${steps.length}: ${steps[current]}`}</p>
      <ol aria-label={label} className="flex gap-1.5 sm:gap-2">
        {steps.map((step, index) => {
          const isDone = index < current || isFinished;
          const isCurrent = index === current && !isFinished;
          return (
            <li key={step} aria-current={isCurrent ? "step" : undefined} className="flex min-w-0 flex-1 flex-col gap-1.5">
              <span aria-hidden className={cn("h-1.5 rounded-full", isDone || isCurrent ? "bg-primary" : "bg-border")} />
              <span className={cn("type-small flex items-start gap-1 max-sm:sr-only", isCurrent ? "font-semibold text-primary" : !isDone && "text-muted-foreground")}>
                {isDone && <CheckIcon aria-hidden className="mt-0.5 size-3.5 shrink-0 text-primary" />}
                <span className="min-w-0">{step}<span className="sr-only">{isDone ? ", done" : isCurrent ? ", now" : ", to come"}</span></span>
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
