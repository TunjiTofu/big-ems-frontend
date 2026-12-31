"use client";

import type { ReactNode } from "react";
import { PageTitleProvider } from "@/components/shared/page-title";
import { Skeleton } from "@/components/shared/states";
import type { Me } from "@/lib/api/types";
import { isSignatoryOnly } from "@/modules/registry";
import { BottomBar } from "./bottom-bar";
import { DelegationBanner } from "./delegation-banner";
import { IdleSignOut } from "./idle-sign-out";
import { PrivacyNotice } from "./privacy-notice";
import { SessionProvider, useSession } from "./session-context";
import { Sidebar } from "./sidebar";
import { SignatoryShell } from "./signatory-shell";
import { ModuleNav, TopBar } from "./top-bar";

type AppShellProps = { me: Me; unitId: string | null; isSidebarCollapsed: boolean; children: ReactNode };

export function AppShell({ me, unitId, isSidebarCollapsed, children }: AppShellProps) {
  return (
    <SessionProvider me={me} unitId={unitId}>
      <a href="#content" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-card focus:px-4 focus:py-2 focus:shadow-lg">
        Skip to content
      </a>
      <Frame isSidebarCollapsed={isSidebarCollapsed}>{children}</Frame>
      <PrivacyNotice isAccepted={me.privacyNoticeAccepted} />
      <IdleSignOut minutes={me.idleSignOutMinutes} />
    </SessionProvider>
  );
}

function Frame({ isSidebarCollapsed, children }: Pick<AppShellProps, "isSidebarCollapsed" | "children">) {
  const { can } = useSession();
  if (isSignatoryOnly(can)) return <SignatoryShell>{children}</SignatoryShell>;
  return (
    <PageTitleProvider>
      {/* --shell-bottom keeps action bars above the phone's bottom bar. */}
      <div className="flex min-h-dvh max-sm:[--shell-bottom:calc(4rem+1px+env(safe-area-inset-bottom))]">
        <Sidebar startsCollapsed={isSidebarCollapsed} />
        <div className="flex min-w-0 flex-1 flex-col pb-(--shell-bottom,0px) print:pb-0">
          <TopBar />
          <ModuleNav />
          <DelegationBanner />
          <main id="content" tabIndex={-1} className="mx-auto w-full max-w-[1488px] flex-1 p-4 outline-none sm:p-6 print:p-0">{children}</main>
        </div>
      </div>
      <BottomBar />
    </PageTitleProvider>
  );
}

/** Matches the shell while the session loads. */
export function ShellSkeleton() {
  return (
    <div role="status" className="flex min-h-dvh">
      <span className="sr-only">Loading BIG-EMS</span>
      <div className="hidden w-[72px] shrink-0 bg-sidebar sm:block lg:w-[248px]" />
      <div className="flex flex-1 flex-col">
        <div className="h-14 border-b bg-card sm:h-16" />
        <div className="flex flex-col gap-4 p-4 sm:p-6">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-40 rounded-lg" />
        </div>
      </div>
    </div>
  );
}
