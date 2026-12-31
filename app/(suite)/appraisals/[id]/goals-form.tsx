"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { DraftStatus, FormProblems, TextField } from "@/components/shared/form-parts";
import { QueryView } from "@/components/shared/query-view";
import { SectionCard } from "@/components/shared/section-card";
import { FormSkeleton } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { useDraft } from "@/hooks/use-draft";
import { fieldId, useSubmit } from "@/hooks/use-submit";
import { sendGoals } from "@/lib/api/appraisals";
import { queries } from "@/lib/api/queries";
import type { Draft } from "@/lib/api/types";
import { cn } from "@/lib/utils";
import { measureHint, parseAmount, totalOf, weightProblem } from "@/modules/appraisals/rules";
import type { StageProps } from "./appraisal-screen";

const schema = z
  .object({
    kpis: z.array(z.object({
      id: z.string(),
      target: z.string().trim().min(1, "Enter a target.").refine((value) => !value || (parseAmount(value) ?? 0) > 0, "Enter a target above zero, for example 95."),
      weight: z.string().trim().refine((value) => /^\d{1,3}$/.test(value) && Number(value) >= 1 && Number(value) <= 100, "Enter a whole number from 1 to 100."),
    })),
  })
  .superRefine(({ kpis }, context) => {
    const problem = weightProblem(totalOf(kpis.map((kpi) => ({ weight: Number(kpi.weight) }))));
    if (problem) context.addIssue({ code: "custom", path: ["weights"], message: problem });
  });
/** `weights` only carries the message about the total. */
type Values = z.infer<typeof schema> & { weights?: never };

export function GoalsForm(props: StageProps) {
  const draft = useQuery(queries.draft(draftName(props)));
  return <QueryView query={draft} skeleton={<FormSkeleton fieldCount={6} />}>{({ data }) => <Form {...props} draft={data} />}</QueryView>;
}
const draftName = ({ appraisal }: StageProps) => `appraisal-${appraisal.id}-goals`;

function Form({ draft, ...props }: StageProps & { draft: Draft | null }) {
  const { appraisal, onDone } = props;
  const saved = (draft?.values as Values | undefined)?.kpis ?? [];
  const form = useForm<Values>({
    resolver: zodResolver(schema) as never, mode: "onTouched", shouldFocusError: false,
    defaultValues: {
      kpis: appraisal.kpis.map(({ id, target, weight }) => ({ id, target: String(target), weight: String(weight), ...saved.find((kpi) => kpi.id === id) })),
    },
  });
  const saver = useDraft(draftName(props), form, draft?.savedAt ?? null);
  const kpis = useWatch({ control: form.control, name: "kpis" });
  const total = kpis.reduce((sum, kpi) => sum + (Number(kpi.weight) || 0), 0);
  const problem = weightProblem(total);
  useEffect(() => {
    if (!problem) form.clearErrors("weights");
  }, [problem, form]);
  const { submit, problems, failure, isBusy } = useSubmit(form, async (values) => {
    saver.stop();
    try {
      const { data } = await sendGoals(appraisal.id, values.kpis.map((kpi) => ({ id: kpi.id, target: parseAmount(kpi.target)!, weight: Number(kpi.weight) })));
      await saver.clear();
      await onDone(data, `Goals sent to ${appraisal.manager?.name ?? "your manager"}. You can start your self-review once they agree.`);
    } catch (error) {
      saver.resume();
      throw error;
    }
  });
  return (
    <SectionCard title="Goals">
      <form noValidate onSubmit={submit} aria-label="Goals" className="flex max-w-[720px] flex-col gap-4">
        <p>These KPIs come from the template for your role. Set a target and a weight for each one with your manager. A higher weight counts for more.</p>
        <FormProblems problems={problems} failure={failure} />
        {appraisal.kpis.map((kpi, index) => (
          <div key={kpi.id} role="group" aria-label={kpi.name} className="flex flex-col gap-3 border-t pt-4">
            <div>
              <h3 className="font-medium">{kpi.name}</h3>
              <p className="type-small text-muted-foreground">{kpi.direction === "higher" ? "A higher result is better." : "A lower result is better."}</p>
            </div>
            <div className="grid grid-cols-2 items-start gap-3 sm:max-w-md">
              <TextField form={form} name={`kpis.${index}.target`} label="Target" hint={measureHint(kpi.measure)} inputMode="decimal" maxLength={15} />
              <TextField form={form} name={`kpis.${index}.weight`} label="Weight" hint="In %" inputMode="numeric" maxLength={3} />
            </div>
          </div>
        ))}
        <p id={fieldId("weights")} tabIndex={-1} role="status" className={cn("rounded-md p-3 font-medium outline-none tabular-nums", problem ? "bg-danger text-danger-foreground" : "bg-success text-success-foreground")}>
          {problem ?? "The weights total 100%."}
        </p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button type="submit" disabled={isBusy}>{isBusy ? "Sending…" : "Send goals to manager"}</Button>
          <DraftStatus savedAt={saver.savedAt} hasFailed={saver.hasFailed} />
        </div>
      </form>
    </SectionCard>
  );
}
