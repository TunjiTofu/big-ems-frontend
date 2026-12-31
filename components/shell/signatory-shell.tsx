"use client";

import { ChevronDownIcon } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { CountBadge } from "./count-badge";
import { DelegationBanner } from "./delegation-banner";
import { ProfileMenu } from "./profile-menu";
import { useSession } from "./session-context";
import { LogoTile } from "./sidebar";
import { useShellSummary } from "./use-shell-summary";

/** For university signatories: no sidebar, two lists and the profile menu. */
export function SignatoryShell({ children }: { children: ReactNode }) {
  const { me } = useSession();
  const { approvalsWaiting } = useShellSummary();
  const isInbox = usePathname() === "/approvals";
  const isDone = useSearchParams().get("tab") === "done";
  const linkClass = (isActive: boolean) =>
    cn(
      "flex h-12 items-center gap-2 border-b-2 border-transparent px-2 -outline-offset-2 focus-visible:outline-2",
      isActive ? "border-primary font-medium text-primary" : "text-muted-foreground",
    );
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-40 border-b bg-card print:hidden">
        <div className="mx-auto flex h-14 max-w-[960px] items-center gap-3 px-4 sm:px-6">
          <LogoTile size={36} />
          <span className="type-section-title text-navy">BIG-EMS</span>
          <ProfileMenu trigger={<Button variant="ghost" className="ml-auto max-w-44 sm:max-w-60" />}>
            <span className="truncate">{me.name}</span>
            <ChevronDownIcon aria-hidden />
          </ProfileMenu>
        </div>
        <nav aria-label="Main" className="mx-auto max-w-[960px] px-2 sm:px-4">
          <ul className="flex gap-2">
            <li>
              <Link href="/approvals" aria-current={isInbox && !isDone ? "page" : undefined} className={linkClass(isInbox && !isDone)}>
                Waiting for you <CountBadge count={approvalsWaiting} meaning="waiting on you" isYourTurn />
              </Link>
            </li>
            <li>
              <Link href="/approvals?tab=done" aria-current={isInbox && isDone ? "page" : undefined} className={linkClass(isInbox && isDone)}>Signed</Link>
            </li>
          </ul>
        </nav>
      </header>
      <DelegationBanner />
      <main id="content" tabIndex={-1} className="mx-auto w-full max-w-[960px] flex-1 p-4 outline-none sm:p-6">{children}</main>
    </div>
  );
}
