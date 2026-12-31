"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { signOut } from "@/lib/session/client";

const WARNING_MS = 2 * 60_000;
const CHECK_MS = 1_000;
// Shared by every open tab, so working in one keeps the others signed in. It holds a time only.
const STORAGE_KEY = "big-ems-last-activity";
const EVENTS = ["pointerdown", "keydown", "scroll"] as const;

/** Warns two minutes before signing an idle person out, then brings them back to the same page. */
export function IdleSignOut({ minutes }: { minutes: number }) {
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const isWarning = useRef(false);
  const isLeaving = useRef(false);

  const recordActivity = useCallback(() => {
    isWarning.current = false;
    setSecondsLeft(null);
    localStorage.setItem(STORAGE_KEY, String(Date.now()));
  }, []);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, String(Date.now()));
    // Once the warning shows, only its button counts.
    const onActivity = () => {
      if (!isWarning.current) localStorage.setItem(STORAGE_KEY, String(Date.now()));
    };
    const check = () => {
      if (isLeaving.current) return;
      const idleFor = Date.now() - Number(localStorage.getItem(STORAGE_KEY) ?? Date.now());
      const left = minutes * 60_000 - idleFor;
      if (left <= 0) {
        isLeaving.current = true;
        const returnTo = `${window.location.pathname}${window.location.search}`;
        signOut({ returnTo, reason: "idle" }).catch(() => {
          // Offline: the next check tries again.
          isLeaving.current = false;
        });
        return;
      }
      isWarning.current = left <= WARNING_MS;
      setSecondsLeft(isWarning.current ? Math.ceil(left / 1000) : null);
    };
    for (const event of EVENTS) window.addEventListener(event, onActivity, { passive: true, capture: true });
    const timer = setInterval(check, CHECK_MS);
    return () => {
      for (const event of EVENTS) window.removeEventListener(event, onActivity, { capture: true });
      clearInterval(timer);
    };
  }, [minutes]);

  const left = secondsLeft ?? 0;
  return (
    <Dialog open={secondsLeft !== null} onOpenChange={(open) => !open && recordActivity()}>
      <DialogContent role="alertdialog" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Are you still there?</DialogTitle>
          <DialogDescription>
            You will be signed out in{" "}
            <span className="tabular-nums">{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}</span>{" "}
            because BIG-EMS has not been used for a while.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => void signOut().catch(() => {})}>Sign out now</Button>
          <Button autoFocus onClick={recordActivity}>Stay signed in</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
