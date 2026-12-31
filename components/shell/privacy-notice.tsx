"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ApiError } from "@/lib/api/client";
import { acceptPrivacyNotice } from "@/lib/api/session";

/** Shown once a day, on the first page a person opens. The wording is a sample until BIG approves its own. */
export function PrivacyNotice({ isAccepted }: { isAccepted: boolean }) {
  const [isOpen, setIsOpen] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Opening hides the page behind it, so it waits until React has taken over all of that page.
  useEffect(() => {
    if (isAccepted) return;
    let timer: ReturnType<typeof setTimeout>;
    const open = () => {
      timer = setTimeout(() => setIsOpen(true), 300);
    };
    if (document.readyState === "complete") open();
    else window.addEventListener("load", open, { once: true });
    return () => {
      window.removeEventListener("load", open);
      clearTimeout(timer);
    };
  }, [isAccepted]);
  const accept = async () => {
    setIsPending(true);
    setError(null);
    try {
      await acceptPrivacyNotice();
      setIsOpen(false);
    } catch (problem) {
      setError(problem instanceof ApiError ? problem.message : "That did not work. Try again in a moment.");
    } finally {
      setIsPending(false);
    }
  };
  return (
    <Dialog open={isOpen}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>How BIG-EMS uses your information</DialogTitle>
          <DialogDescription>Sample wording. BIG will supply the approved notice.</DialogDescription>
        </DialogHeader>
        <ul className="flex list-disc flex-col gap-2 pl-5">
          <li>BIG-EMS keeps the information that your work and requests need.</li>
          <li>Only people whose role needs it can see your bank details, salary inputs and medical notes. Each viewing is recorded.</li>
          <li>You can see your own record and ask for a correction.</li>
        </ul>
        {error && <p role="alert" className="text-destructive">{error}</p>}
        <DialogFooter>
          <Button disabled={isPending} onClick={accept}>{isPending ? "Saving…" : "I have read this"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
