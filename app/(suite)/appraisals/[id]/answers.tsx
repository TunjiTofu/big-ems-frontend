"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { FormProblems, LongTextField } from "@/components/shared/form-parts";
import { RadioOption } from "@/components/shared/radio-option";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { fieldId, useSubmit } from "@/hooks/use-submit";
import { decideAppeal, decideGoals, respondToAppraisal, sendAppeal, sendSecondReview } from "@/lib/api/appraisals";
import type { AppraisalDetail, ItemResponse } from "@/lib/api/types";
import type { StageProps } from "./appraisal-screen";

type Choice<T extends string> = {
  value: T;
  label: string;
  /** What happens next. */
  hint: string;
  /** What to say when the comment is missing. Leave out where it is optional. */
  needsComment?: string;
  /** Offers a comment that nobody has to write. */
  takesComment?: true;
  button: string;
  done: (updated: AppraisalDetail) => string;
};
type AnswerProps<T extends string> = StageProps & {
  title: string;
  question: string;
  choices: Choice<T>[];
  commentHint?: string;
  send: (input: { action: T; comment: string }) => Promise<ItemResponse<AppraisalDetail>>;
};
type Values = { action: string; comment: string };

/** One question with a few answers, and a comment. */
function AnswerForm<T extends string>({ title, question, choices, commentHint, send, onDone }: AnswerProps<T>) {
  const form = useForm<Values>({
    resolver: zodResolver(
      z.object({ action: z.string().min(1, "Choose an answer."), comment: z.string().trim().max(1000, "Shorten the comment to 1,000 characters or fewer.") }).superRefine(({ action, comment }, context) => {
        const message = choices.find((choice) => choice.value === action)?.needsComment;
        if (message && !comment) context.addIssue({ code: "custom", path: ["comment"], message });
      }),
    ) as never,
    mode: "onTouched", shouldFocusError: false, defaultValues: { action: "", comment: "" },
  });
  const action = useWatch({ control: form.control, name: "action" });
  const chosen = choices.find((choice) => choice.value === action);
  const { submit, problems, failure, isBusy } = useSubmit(form, async ({ action: answer, comment }) => {
    const { data } = await send({ action: answer as T, comment: chosen?.needsComment || chosen?.takesComment ? comment : "" });
    await onDone(data, choices.find((choice) => choice.value === answer)!.done(data));
  });
  return (
    <SectionCard title={title}>
      <form noValidate onSubmit={submit} aria-label={title} className="flex max-w-[720px] flex-col gap-4">
        <FormProblems problems={problems} failure={failure} />
        <Controller
          control={form.control}
          name="action"
          render={({ field, fieldState }) => (
            <fieldset id={fieldId("action")} tabIndex={-1} className="flex min-w-0 flex-col outline-none">
              <legend className="mb-2 font-medium">{question}</legend>
              <div className="divide-y overflow-hidden rounded-md border">
                {choices.map((choice) => (
                  <RadioOption key={choice.value} name={`${fieldId("action")}-${title}`} isChosen={field.value === choice.value} onBlur={field.onBlur} onChoose={() => {
                    field.onChange(choice.value);
                    if (form.formState.isSubmitted) void form.trigger();
                  }}>
                    <span className="font-medium">{choice.label}</span>
                    <span className="block text-muted-foreground">{choice.hint}</span>
                  </RadioOption>
                ))}
              </div>
              {fieldState.error && <p className="type-small mt-1.5 text-destructive">{fieldState.error.message}</p>}
            </fieldset>
          )}
        />
        {(chosen?.needsComment || chosen?.takesComment) && <LongTextField form={form} name="comment" label="Comment" optional={!chosen.needsComment} hint={commentHint} />}
        <Button type="submit" disabled={isBusy} className="w-fit">{isBusy ? "Sending…" : (chosen?.button ?? "Send answer")}</Button>
      </form>
    </SectionCard>
  );
}
const withNext = ({ waitsOn }: AppraisalDetail) => (waitsOn ? ` It is now with ${waitsOn.name ?? waitsOn.role}.` : "");

export function GoalsDecision(props: StageProps) {
  const { id, person } = props.appraisal;
  return (
    <AnswerForm
      {...props} title="Agree the goals" question="Are these the right targets and weights?" commentHint={`${person.name} can read this.`} send={(input) => decideGoals(id, input)}
      choices={[
        { value: "agree", label: "Agree", hint: "The self-review opens.", button: "Agree goals", done: () => `Goals agreed. ${person.name} can start the self-review.` },
        { value: "return", label: "Return for changes", hint: "They change the goals and send them again.", needsComment: "Write what has to change.", button: "Return goals", done: () => `Goals returned to ${person.name}.` },
      ]}
    />
  );
}

export function ResponseForm(props: StageProps) {
  const { id } = props.appraisal;
  return (
    <AnswerForm
      {...props} title="Your answer" question="Have you read the agreed scores?" commentHint="Your manager and those who check this appraisal can read this." send={(input) => respondToAppraisal(id, input)}
      choices={[
        { value: "acknowledged", label: "Acknowledge", hint: "I have read these scores and we talked about them. This does not say that I agree with them.", takesComment: true, button: "Acknowledge", done: (updated) => `You have acknowledged your scores.${withNext(updated)}` },
        { value: "disagreed", label: "Disagree with comment", hint: "Your comment goes to the second-level reviewer with the scores.", needsComment: "Write what you disagree with.", button: "Send comment", done: (updated) => `Your comment is sent.${withNext(updated)}` },
      ]}
    />
  );
}

export function SecondReview(props: StageProps) {
  const { id, manager, person, type } = props.appraisal;
  return (
    <AnswerForm
      {...props} title="Second-level review" question="Are these scores fair?" commentHint="The manager can read this." send={(input) => sendSecondReview(id, input)}
      choices={[
        { value: "confirm", label: "Confirm", hint: type === "annual" ? "It goes to Group HR for calibration." : `${person.name} gets the outcome.`, button: "Confirm scores", done: (updated) => `Scores confirmed.${withNext(updated) || ` ${person.name} can see the outcome.`}` },
        { value: "return", label: "Return to the manager", hint: "They look at the scores again with the person.", needsComment: "Write what the manager has to look at again.", button: "Return to manager", done: () => `Returned to ${manager?.name ?? "the manager"}.` },
      ]}
    />
  );
}

export function AppealDecision(props: StageProps) {
  const { id, manager, person } = props.appraisal;
  const needsComment = "Write the reason for your decision.";
  return (
    <AnswerForm
      {...props} title="Decide the appeal" question="What happens to the scores?" commentHint={`${person.name} can read this.`} send={(input) => decideAppeal(id, input)}
      choices={[
        { value: "review_again", label: "Review the scores again", hint: "The manager holds another meeting, and every later step is done again.", needsComment, button: "Send back for review", done: () => `The appraisal is back with ${manager?.name ?? "the manager"}.` },
        { value: "keep", label: "Keep the outcome", hint: "The appeal closes, and the score stays.", needsComment, button: "Keep the outcome", done: () => "The appeal is closed. The outcome stays." },
      ]}
    />
  );
}

/** Closed until it is wanted, so that an outcome does not open with a complaint form. */
export function AppealForm({ appraisal, onDone }: StageProps) {
  const [isOpen, setIsOpen] = useState(false);
  const form = useForm<{ reason: string }>({
    resolver: zodResolver(z.object({ reason: z.string().trim().min(1, "Write why you appeal.").max(2000, "Shorten this to 2,000 characters or fewer.") })) as never,
    mode: "onTouched", shouldFocusError: false, defaultValues: { reason: "" },
  });
  const { submit, problems, failure, isBusy } = useSubmit(form, async ({ reason }) => {
    const { data } = await sendAppeal(appraisal.id, reason);
    await onDone(data, `Your appeal is sent.${withNext(data)}`);
  });
  return (
    <SectionCard title="Do you think this outcome is wrong?">
      {isOpen ? (
        <form noValidate onSubmit={submit} aria-label="Appeal" className="flex max-w-[720px] flex-col gap-4">
          <FormProblems problems={problems} failure={failure} />
          <LongTextField form={form} name="reason" label="Why do you appeal?" hint="Say which score is wrong and what shows it. Your manager can read this." />
          <div className="flex flex-wrap gap-3">
            <Button type="submit" disabled={isBusy}>{isBusy ? "Sending…" : "Send appeal"}</Button>
            <Button variant="outline" disabled={isBusy} onClick={() => setIsOpen(false)}>Go back</Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-col gap-3">
          <p>You can appeal once for each appraisal, while the cycle is open.</p>
          <Button variant="outline" className="w-fit" onClick={() => setIsOpen(true)}>Appeal</Button>
        </div>
      )}
    </SectionCard>
  );
}
