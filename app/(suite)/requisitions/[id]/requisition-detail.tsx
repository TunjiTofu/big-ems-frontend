"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { RequestDetail } from "@/components/approvals/request-detail";
import { currentStepOf } from "@/components/approvals/request-text";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Notice } from "@/components/shared/notice";
import { useSession } from "@/components/shell/session-context";
import { Button, buttonVariants } from "@/components/ui/button";
import { queries } from "@/lib/api/queries";
import { cancelRequisition, startRequisition } from "@/lib/api/requisitions";
import type { ApprovalDetail, RequisitionAction } from "@/lib/api/types";
import { messageOf } from "@/hooks/use-submit";
import { AdvanceCard, SupplyCard } from "./cards";
import { AcceptDialog, ReleaseDialog, type Requisition, ReturnDialog, SupplyDialog } from "./dialogs";

const isRequisition = (item: ApprovalDetail): item is Requisition => item.info.kind === "requisition";
type Open = "cancel" | "fulfil" | "release" | "accept" | "return";

export function RequisitionDetail({ id }: { id: string }) {
  const queryClient = useQueryClient();
  const { me, can } = useSession();
  const search = useSearchParams();
  const [open, setOpen] = useState<{ dialog: Open; item: Requisition } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const close = () => setOpen(null);

  const apply = async (item: ApprovalDetail, text: string) => {
    queryClient.setQueryData(queries.approval(id).queryKey, { data: item });
    setOpen(null);
    setFailure(null);
    setMessage(text);
    await queryClient.invalidateQueries({ predicate: ({ queryKey }) => queryKey[0] !== "draft" && !(queryKey[1] === "one" && queryKey[2] === id) });
  };
  const start = async () => {
    try {
      await apply((await startRequisition(id)).data, "This is marked as being fulfilled. The person who asked can see it.");
    } catch (problem) {
      setMessage(null);
      setFailure(messageOf(problem));
    }
  };

  return (
    <>
      <RequestDetail
        id={id}
        variant="page"
        back={{ href: "/requisitions", label: can("requisition.create") || can("requisition.view") ? "Requisitions" : "Home" }}
        extras={(item) => {
          if (!isRequisition(item)) return {};
          const has = (action: RequisitionAction) => item.info.actions.includes(action);
          const show = (dialog: Open) => () => setOpen({ dialog, item });
          const step = currentStepOf(item);
          const isOwn = item.requester.id === me.id;
          const sent = isOwn && search.get("sent") !== null && step?.person ? `Sent to ${step.person.name}, ${step.role}.` : null;
          const retired = isOwn && search.get("retired") !== null && item.status === "retirement_submitted" ? "Your receipts are with Group Finance." : null;
          const text = message ?? sent ?? retired;
          return {
            notice: failure ? <p role="alert" className="rounded-lg bg-danger p-3 text-danger-foreground">{failure}</p> : text && <Notice tone="success" takesFocus>{text}</Notice>,
            primaryAction: has("edit") ? (
              <Link href={`/requisitions/${id}/edit`} className={buttonVariants()}>Change and send again</Link>
            ) : has("retire") ? (
              <Link href={`/requisitions/${id}/retire`} className={buttonVariants()}>Retire this advance</Link>
            ) : has("release") ? (
              <Button onClick={show("release")}>Mark as released</Button>
            ) : has("review") ? (
              <Button onClick={show("accept")}>Accept receipts</Button>
            ) : (
              has("fulfil") && <Button onClick={show("fulfil")}>Record supply</Button>
            ),
            menu: [
              ...(has("start") ? [{ label: "Mark as being fulfilled", onSelect: () => void start() }] : []),
              ...(has("review") ? [{ label: "Return receipts", onSelect: show("return") }] : []),
              ...(has("cancel") ? [{ label: "Cancel requisition", destructive: true, onSelect: show("cancel") }] : []),
            ],
            details: item.info.advance ? <AdvanceCard item={item} advance={item.info.advance} /> : <SupplyCard item={item} />,
          };
        }}
      />
      {open?.dialog === "fulfil" && <SupplyDialog item={open.item} onClose={close} onDone={apply} />}
      {open?.dialog === "release" && <ReleaseDialog item={open.item} onClose={close} onDone={apply} />}
      {open?.dialog === "accept" && <AcceptDialog item={open.item} onClose={close} onDone={apply} />}
      {open?.dialog === "return" && <ReturnDialog item={open.item} onClose={close} onDone={apply} />}
      <ConfirmDialog
        open={open?.dialog === "cancel"}
        onOpenChange={(isOpen) => !isOpen && close()}
        title={`Cancel requisition ${id}?`}
        confirmLabel="Cancel requisition"
        cancelLabel="Keep requisition"
        onConfirm={async () => apply((await cancelRequisition(id)).data, "The requisition is cancelled.")}
      >
        {open?.item.status === "approved" ? "It is already approved. The money goes back to the limit, and your approvers are told. It cannot be undone." : "This ends your request. It cannot be undone."}
      </ConfirmDialog>
    </>
  );
}
