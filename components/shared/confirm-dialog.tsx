"use client";

import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ApiError } from "@/lib/api/client";

type ConfirmDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Names the action and the record: "Cancel leave request LV-0021?" */
  title: string;
  /** What happens, and that it cannot be undone. */
  children: ReactNode;
  /** The action, not "OK": "Cancel request". */
  confirmLabel: string;
  /** The way out: "Keep request". */
  cancelLabel: string;
  onConfirm: () => Promise<void>;
};

/** Only for actions that cannot be undone. */
export function ConfirmDialog({ open, onOpenChange, title, children, confirmLabel, cancelLabel, onConfirm }: ConfirmDialogProps) {
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const change = (next: boolean) => {
    if (isPending) return;
    setError(null);
    onOpenChange(next);
  };
  const confirm = async () => {
    setIsPending(true);
    setError(null);
    try {
      await onConfirm();
      onOpenChange(false);
    } catch (problem) {
      setError(problem instanceof ApiError ? problem.message : "That did not work. Try again in a moment.");
    } finally {
      setIsPending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogContent role="alertdialog" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{children}</DialogDescription>
        </DialogHeader>
        {error && <p role="alert" className="text-destructive">{error}</p>}
        <DialogFooter>
          <Button variant="outline" disabled={isPending} onClick={() => change(false)}>{cancelLabel}</Button>
          <Button variant="destructive" disabled={isPending} onClick={confirm}>
            {isPending ? "Working…" : confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
