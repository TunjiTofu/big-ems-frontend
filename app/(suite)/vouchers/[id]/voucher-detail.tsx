"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { RequestDetail } from "@/components/approvals/request-detail";
import { currentStepOf } from "@/components/approvals/request-text";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Notice } from "@/components/shared/notice";
import { useSession } from "@/components/shell/session-context";
import { Button, buttonVariants } from "@/components/ui/button";
import type { ApprovalDetail, VoucherAction } from "@/lib/api/types";
import { cancelVoucher } from "@/lib/api/vouchers";
import { StayCards } from "../cards";
import { SettleDialog, type Voucher, isVoucher } from "../dialogs";
import { useApplied } from "../use-applied";

export function VoucherDetail({ id }: { id: string }) {
  const { me, can } = useSession();
  const router = useRouter();
  const search = useSearchParams();
  const applied = useApplied(id);
  const [open, setOpen] = useState<{ dialog: "cancel" | "settle"; item: Voucher } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const close = () => setOpen(null);
  const apply = async (item: ApprovalDetail, text: string) => {
    close();
    setMessage(text);
    await applied(item);
  };

  return (
    <>
      <RequestDetail
        id={id}
        variant="page"
        back={can("voucher.create") || can("voucher.view") ? { href: "/vouchers", label: "Guest vouchers" } : { href: "/approvals", label: "Approvals" }}
        extras={(item) => {
          if (!isVoucher(item)) return {};
          const has = (action: VoucherAction) => item.info.actions.includes(action);
          const step = currentStepOf(item);
          const isSent = item.requester.id === me.id && search.get("sent") !== null;
          const sent = !isSent ? null : step?.person ? `Sent to ${step.person.name}, ${step.role}.` : item.status === "approved" ? "The change is saved. The voucher is still approved." : null;
          const text = message ?? sent;
          const print = () => router.push(`/vouchers/${id}/print`);
          const isAtDesk = has("check_in") || has("charge");
          return {
            notice: text && <Notice tone="success" takesFocus>{text}</Notice>,
            primaryAction: has("edit") ? (
              <Link href={`/vouchers/${id}/edit`} className={buttonVariants()}>Change and send again</Link>
            ) : has("settle") ? (
              <Button onClick={() => setOpen({ dialog: "settle", item })}>Record payment</Button>
            ) : isAtDesk ? (
              <Link href={`/vouchers/front-desk?voucher=${id}`} className={buttonVariants()}>Open at the front desk</Link>
            ) : (
              has("print") && <Link href={`/vouchers/${id}/print`} className={buttonVariants({ variant: "outline" })}>Print</Link>
            ),
            menu: [
              ...(has("change") ? [{ label: "Change voucher", onSelect: () => router.push(`/vouchers/${id}/edit`) }] : []),
              ...(has("print") && (isAtDesk || has("settle")) ? [{ label: "Print", onSelect: print }] : []),
              ...(has("cancel") ? [{ label: "Cancel voucher", destructive: true, onSelect: () => setOpen({ dialog: "cancel", item }) }] : []),
            ],
            details: <StayCards item={item} />,
          };
        }}
      />
      {open?.dialog === "settle" && <SettleDialog item={open.item} onClose={close} onDone={apply} />}
      <ConfirmDialog
        open={open?.dialog === "cancel"}
        onOpenChange={(isOpen) => !isOpen && close()}
        title={`Cancel guest voucher ${id}?`}
        confirmLabel="Cancel voucher"
        cancelLabel="Keep voucher"
        onConfirm={async () => apply((await cancelVoucher(id)).data, "The voucher is cancelled.")}
      >
        {open?.item.status === "approved" ? "Everyone has signed it. The guest house and the signatories are told, and the guest cannot check in. It cannot be undone." : "This ends the voucher. It cannot be undone."}
      </ConfirmDialog>
    </>
  );
}
