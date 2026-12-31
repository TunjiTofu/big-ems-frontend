import type { Metadata } from "next";
import Image from "next/image";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Skeleton } from "@/components/shared/states";
import { getSession } from "@/lib/session/server";
import { safeReturnPath } from "@/lib/session/shared";
import { DemoSignIn } from "./demo-sign-in";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  return (
    <main className="mx-auto flex w-full max-w-[1040px] flex-1 flex-col justify-center p-4 sm:p-6">
      <div className="flex flex-col gap-5 rounded-lg border bg-card p-4 sm:p-6">
        <div className="flex items-center gap-4">
          <Image src="/big-logo.png" alt="Babcock Investment Group" width={51} height={56} priority />
          <h1 className="type-page-title">Sign in to BIG-EMS</h1>
        </div>
        <Suspense fallback={<Skeleton className="h-64 rounded-lg" />}>
          <SignInMethod searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}

async function SignInMethod({ searchParams }: Pick<PageProps<"/sign-in">, "searchParams">) {
  await connection();
  const { next, reason } = await searchParams;
  const returnTo = safeReturnPath(typeof next === "string" ? next : null);
  // Keycloak takes this place. Until then there is no way in without the mock API.
  if (process.env.MOCK_API !== "1") {
    return <p>Sign-in is not connected yet. Ask BIG ICT when it will be ready.</p>;
  }
  if (await getSession()) redirect(returnTo);
  return (
    <>
      {reason === "idle" && (
        <p role="status" className="rounded-lg bg-progress p-3 text-progress-foreground">
          You were signed out because BIG-EMS was not used for a while. Sign in to go back to your page.
        </p>
      )}
      <DemoSignIn returnTo={returnTo} />
    </>
  );
}
