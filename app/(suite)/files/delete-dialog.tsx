"use client";

import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import type { FileItem } from "@/lib/api/types";

/** Asks first only for a folder, because everything inside goes with it. A single file has Undo. */
export function DeleteDialog({ item, open, onOpenChange, onDelete }: { item: Pick<FileItem, "name">; open: boolean; onOpenChange: (open: boolean) => void; onDelete: () => Promise<void> }) {
  return (
    <ConfirmDialog open={open} onOpenChange={onOpenChange} title={`Delete the folder ${item.name}?`} confirmLabel="Delete folder" cancelLabel="Keep folder" onConfirm={onDelete}>
      Everything in it moves to the recycle bin, and nobody can open it there. You can restore it from the bin.
    </ConfirmDialog>
  );
}
