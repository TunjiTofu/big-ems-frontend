import type { Metadata } from "next";
import Image from "next/image";
import { Suspense } from "react";
import { Skeleton } from "@/components/shared/states";
import { OpenForm } from "./open-form";

export const metadata: Metadata = { title: "Open a shared file", robots: { index: false, follow: false }, referrer: "no-referrer" };

/** For people outside BIG. It says nothing about the file until the password is right. */
export default function SharedPage({ params }: PageProps<"/shared/[token]">) {
  return (
    <main className="mx-auto flex w-full max-w-[480px] flex-1 flex-col justify-center p-4 sm:p-6">
      <div className="flex flex-col gap-5 rounded-lg border bg-card p-4 sm:p-6">
        <div className="flex items-center gap-4">
          <Image src="/big-logo.png" alt="Babcock Investment Group" width={43} height={48} priority />
          <h1 className="type-page-title">Open a shared file</h1>
        </div>
        <Suspense fallback={<div role="status"><span className="sr-only">Loading</span><Skeleton className="h-32 rounded-lg" /></div>}>
          <Loaded params={params} />
        </Suspense>
      </div>
    </main>
  );
}

async function Loaded({ params }: Pick<PageProps<"/shared/[token]">, "params">) {
  return <OpenForm token={decodeURIComponent((await params).token)} />;
}
