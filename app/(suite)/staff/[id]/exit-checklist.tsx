"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { DetailsList } from "@/components/shared/details-list";
import { SectionCard } from "@/components/shared/section-card";
import { Checkbox } from "@/components/ui/checkbox";
import { messageOf } from "@/hooks/use-submit";
import { queries } from "@/lib/api/queries";
import { saveExitTasks } from "@/lib/api/staff";
import type { StaffDetail, StaffExit } from "@/lib/api/types";
import { formatDate } from "@/lib/format";

/** Clearance can take longer than the last day, so the list stays open until every line is done. */
export function ExitChecklist({ person, exit }: { person: StaffDetail; exit: StaffExit }) {
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: (done: string[]) => saveExitTasks(person.id, done),
    onSuccess: (response) => queryClient.setQueryData(queries.staffMember(person.id).queryKey, response),
  });
  const done = exit.tasks.filter((task) => task.done).map((task) => task.id);
  return (
    <SectionCard title="Exit checklist">
      <div className="flex flex-col gap-3">
        <DetailsList rows={[["Last day", formatDate(exit.lastDay)], ["Reason", exit.reason], ["Progress", `${done.length} of ${exit.tasks.length} done`]]} />
        <fieldset disabled={save.isPending} className="flex flex-col">
          <legend className="sr-only">Exit checklist</legend>
          {exit.tasks.map((task) => (
            <Checkbox key={task.id} className="w-full" checked={task.done} onChange={() => save.mutate(task.done ? done.filter((id) => id !== task.id) : [...done, task.id])}>{task.label}</Checkbox>
          ))}
        </fieldset>
        {save.isError && <p role="alert" className="text-destructive">{messageOf(save.error)}</p>}
      </div>
    </SectionCard>
  );
}
