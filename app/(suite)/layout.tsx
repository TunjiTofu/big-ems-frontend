import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { type ReactNode, Suspense } from "react";
import { AppShell, ShellSkeleton } from "@/components/shell/app-shell";
import { SIDEBAR_COOKIE } from "@/lib/preferences";
import { getSession, getUnitId } from "@/lib/session/server";
import { PATH_HEADER, signInAddress } from "@/lib/session/shared";

export default function SuiteLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<ShellSkeleton />}>
      <SignedIn>{children}</SignedIn>
    </Suspense>
  );
}

async function SignedIn({ children }: { children: ReactNode }) {
  const session = await getSession();
  if (!session) redirect(signInAddress((await headers()).get(PATH_HEADER)));
  const { me } = session;
  const preferences = await cookies();
  return (
    <AppShell
      // A new person starts with a clean shell.
      key={me.id}
      me={me}
      unitId={await getUnitId()}
      isSidebarCollapsed={preferences.get(SIDEBAR_COOKIE)?.value === "collapsed"}
    >
      {children}
    </AppShell>
  );
}
