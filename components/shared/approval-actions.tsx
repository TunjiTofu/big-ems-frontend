"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { ApiError } from "@/lib/api/client";
import type { ApprovalAction } from "@/lib/api/types";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Field } from "./field";

export type ApprovalOutcome = { action: ApprovalAction; person: string; at: string };

type ApprovalActionsProps = {
  /** For example "requisition RQ-0031". */
  record: string;
  /** The amount or dates that the confirmation names: "₦305,000" or "11–22 Jan 2027". */
  subject: string;
  /** Who approves after this person, for example "Babajide Bamidorofe, Group HR". Null on the last step. */
  nextApprover: string | null;
  requesterId: string;
  currentPersonId: string;
  /** Who the request is with now. Null once it is finished. */
  approverId: string | null;
  /** Set when somebody has already acted on this step. */
  outcome?: ApprovalOutcome | null;
  onAct: (action: ApprovalAction, comment: string) => Promise<void>;
  /** Reloads the record after somebody else has acted. */
  onRefresh: () => void;
  /** False keeps the buttons in the page on phones. */
  pinned?: boolean;
  /** For a check that is not a signature: other words for Approve, and no Decline. */
  confirm?: { button: string; busy: string; explanation: string };
};

const COPY = {
  approve: { button: "Approve", busy: "Approving…", past: "approved" },
  return: { button: "Return", busy: "Returning…", past: "returned" },
  decline: { button: "Decline", busy: "Declining…", past: "declined" },
} as const;

const EXPLANATION: Record<Exclude<ApprovalAction, "approve">, string> = {
  return: "It goes back to the requester, who can change it and send it again. Say what needs to change.",
  decline: "This ends the request. The requester would have to start a new one. Say why.",
};

export function ApprovalActions({
  record, subject, nextApprover, requesterId, currentPersonId, approverId, outcome, onAct, onRefresh, pinned = true, confirm,
}: ApprovalActionsProps) {
  const [action, setAction] = useState<ApprovalAction | null>(null);
  // Keeps the wording steady while the dialog closes.
  const [shown, setShown] = useState<ApprovalAction>("approve");
  const [comment, setComment] = useState("");
  const [commentError, setCommentError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);

  if (outcome) {
    return (
      <p role="status" className="rounded-lg border bg-card p-4">
        Already {COPY[outcome.action].past} by {outcome.person} at {formatDateTime(outcome.at)}.
      </p>
    );
  }
  // Nobody sees these on their own request, even if the API names them as the approver.
  if (approverId !== currentPersonId || requesterId === currentPersonId) return null;

  const open = (next: ApprovalAction) => {
    setShown(next);
    setAction(next);
    setComment("");
    setCommentError(null);
    setError(null);
  };
  const submit = async () => {
    if (shown !== "approve" && comment.trim() === "") {
      setCommentError(shown === "return" ? "Write a comment that says what needs to change." : "Write a comment that says why.");
      document.getElementById("approval-comment")?.focus();
      return;
    }
    setIsPending(true);
    setError(null);
    try {
      await onAct(shown, comment.trim());
      setAction(null);
    } catch (problem) {
      if (problem instanceof ApiError && problem.status === 409) {
        // Somebody else acted first. The refreshed record says who and when.
        setAction(null);
        onRefresh();
      } else {
        setError(problem instanceof ApiError ? problem.message : "That did not work. Try again in a moment.");
      }
    } finally {
      setIsPending(false);
    }
  };

  const isConfirm = shown === "approve" && confirm !== undefined;
  const copy = isConfirm ? confirm : COPY[shown];
  return (
    <>
      <div
        role="group"
        aria-label={`Your decision on ${record}`}
        className={cn(
          "flex gap-2 max-sm:*:flex-1 print:hidden",
          pinned && "max-sm:fixed max-sm:inset-x-0 max-sm:bottom-(--shell-bottom,0px) max-sm:z-30 max-sm:border-t max-sm:bg-card max-sm:p-3",
        )}
      >
        <Button onClick={() => open("approve")}>{confirm?.button ?? "Approve"}</Button>
        <Button variant="outline" onClick={() => open("return")}>Return</Button>
        {!confirm && <Button variant="destructive" onClick={() => open("decline")}>Decline</Button>}
      </div>
      {pinned && <div aria-hidden className="h-[68px] sm:hidden" />}

      <Dialog open={action !== null} onOpenChange={(isOpen) => !isOpen && !isPending && setAction(null)}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>{copy.button} {isConfirm && "for "}{record}?</DialogTitle>
            <DialogDescription>
              {isConfirm ? confirm.explanation : <>You are {shown === "approve" ? "approving" : shown === "return" ? "returning" : "declining"}{" "}
              <strong className="text-foreground tabular-nums">{subject}</strong>.{" "}
              {shown !== "approve" ? EXPLANATION[shown] : nextApprover ? `It then goes to ${nextApprover}.` : "This is the last approval."}</>}
            </DialogDescription>
          </DialogHeader>
          <Field id="approval-comment" label="Comment" optional={shown === "approve"} error={commentError}>
            {(control) => (
              <Textarea
                {...control}
                value={comment}
                onChange={(event) => {
                  setComment(event.target.value);
                  setCommentError(null);
                }}
              />
            )}
          </Field>
          {error && <p role="alert" className="text-destructive">{error}</p>}
          <DialogFooter>
            <Button variant="outline" disabled={isPending} onClick={() => setAction(null)}>Go back</Button>
            <Button variant={shown === "decline" ? "destructive" : "default"} disabled={isPending} onClick={submit}>
              {isPending ? copy.busy : isConfirm ? copy.button : `${copy.button} ${subject}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
