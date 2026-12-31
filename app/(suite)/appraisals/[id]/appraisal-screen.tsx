"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { DetailsList } from "@/components/shared/details-list";
import { Notice } from "@/components/shared/notice";
import { PageHeader } from "@/components/shared/page-header";
import { QueryView } from "@/components/shared/query-view";
import { SectionCard } from "@/components/shared/section-card";
import { DetailSkeleton } from "@/components/shared/states";
import { StatusBadge } from "@/components/shared/status-badge";
import { Stepper } from "@/components/shared/stepper";
import { Timeline } from "@/components/shared/timeline";
import { useSession } from "@/components/shell/session-context";
import { queries } from "@/lib/api/queries";
import type { AppraisalDetail } from "@/lib/api/types";
import { todayInLagos } from "@/lib/dates";
import { formatDate, formatDateRange } from "@/lib/format";
import { STAGE_LABELS, stagesFor } from "@/modules/appraisals/rules";
import { daysLeft, holderText } from "@/modules/appraisals/text";
import { AppealForm, AppealDecision, GoalsDecision, ResponseForm, SecondReview } from "./answers";
import { GoalsForm } from "./goals-form";
import { AppealCard, GoalsView, MeetingView, OutcomeCard, ReviewsView } from "./record";
import { ReviewForm } from "./review-form";

/** What every form on this page is given. `onDone` shows the updated appraisal with a message. */
export type StageProps = { appraisal: AppraisalDetail; onDone: (updated: AppraisalDetail, message: string) => Promise<void> };

export function AppraisalScreen({ id }: { id: string }) {
  const appraisal = useQuery(queries.appraisal(id));
  return <QueryView query={appraisal} skeleton={<DetailSkeleton />}>{({ data }) => <Loaded appraisal={data} />}</QueryView>;
}

function Loaded({ appraisal }: { appraisal: AppraisalDetail }) {
  const { me, can } = useSession();
  const queryClient = useQueryClient();
  const [message, setMessage] = useState<string | null>(null);
  const { person, stage, waitsOn, dueDate, actions, type } = appraisal;
  const isOwn = person.id === me.id;
  const today = todayInLagos();
  const stages = stagesFor(type);
  const isFinished = stage === "outcome" && waitsOn === null;
  const onDone: StageProps["onDone"] = async (updated, text) => {
    queryClient.setQueryData(queries.appraisal(appraisal.id).queryKey, { data: updated });
    setMessage(text);
    await queryClient.invalidateQueries({ predicate: ({ queryKey }) => queryKey[0] !== "draft" && !(queryKey[1] === "one" && queryKey[2] === appraisal.id) });
  };
  const seesTeam = can("appraisal.review") || can("appraisal.view");
  const props = { appraisal, onDone };

  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      <PageHeader
        title={isOwn ? appraisal.cycle : person.name}
        back={isOwn || !seesTeam ? { href: "/appraisals", label: "My appraisals" } : { href: "/appraisals/team", label: "Team appraisals" }}
        status={
          appraisal.isYourTurn ? <StatusBadge status="awaiting_approval" isYourTurn /> : isFinished ? <StatusBadge status="completed" /> : waitsOn && dueDate < today ? <StatusBadge status="overdue" /> : null
        }
        description={isOwn ? "Your appraisal" : `${appraisal.cycle} · ${appraisal.jobTitle}, ${appraisal.department}`}
      />
      <Stepper label="Stages" steps={stages.map((name) => STAGE_LABELS[name])} current={stages.indexOf(stage)} isFinished={isFinished} />
      {message && <Notice tone="success" takesFocus>{message}</Notice>}
      {!appraisal.isOpen && <Notice tone="info">This cycle is closed{isFinished ? "." : ", and this appraisal was not finished."} Nothing here can be changed.</Notice>}
      {waitsOn && !appraisal.isYourTurn && (
        <Notice tone="info">
          {STAGE_LABELS[stage]} is with {holderText(appraisal)}. Due {formatDate(dueDate)}.
          {isOwn && stage === "meeting" && waitsOn.actor === "manager" && " You can read your manager's ratings below, ready for the meeting."}
        </Notice>
      )}
      {appraisal.note && <Notice tone="warning"><p className="font-medium">It was sent back by {appraisal.note.by}:</p><p>{appraisal.note.text}</p></Notice>}

      <div className="grid items-start gap-4 sm:gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="flex min-w-0 flex-col gap-4 sm:gap-6">
          <OutcomeCard appraisal={appraisal} isOwn={isOwn} />
          <AppealCard appraisal={appraisal} />
          {actions.includes("set_goals") && <GoalsForm {...props} />}
          {actions.includes("self_review") && <ReviewForm key="self" mode="self" {...props} />}
          {actions.includes("manager_review") && <ReviewForm key="manager" mode="manager" {...props} />}
          {actions.includes("record_meeting") && <ReviewForm key="meeting" mode="meeting" {...props} />}
          {/* Read first, then answer. */}
          <MeetingView appraisal={appraisal} />
          {!actions.some((action) => ["self_review", "manager_review", "record_meeting"].includes(action)) && <ReviewsView appraisal={appraisal} />}
          {!appraisal.self && !actions.includes("set_goals") && !actions.includes("self_review") && <GoalsView appraisal={appraisal} />}
          {actions.includes("decide_goals") && <GoalsDecision {...props} />}
          {actions.includes("respond") && <ResponseForm {...props} />}
          {actions.includes("second_review") && <SecondReview {...props} />}
          {actions.includes("decide_appeal") && <AppealDecision {...props} />}
          {actions.includes("appeal") && <AppealForm {...props} />}
        </div>
        <div className="flex min-w-0 flex-col gap-4 sm:gap-6">
          <SectionCard title="Details">
            <DetailsList
              rows={[
                ["Period", formatDateRange(appraisal.period.start, appraisal.period.end)],
                ["This stage", waitsOn && `Due ${formatDate(dueDate)}, ${daysLeft(dueDate, today).toLowerCase()}`],
                ["Manager", appraisal.manager?.name ?? "Not set"],
                ["Second level", appraisal.secondReviewer?.name ?? "Nobody. The step is skipped"],
              ]}
            />
          </SectionCard>
          <SectionCard title="History">
            {appraisal.history.length === 0 ? <p>Nothing has been sent yet.</p> : <Timeline events={appraisal.history} />}
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
