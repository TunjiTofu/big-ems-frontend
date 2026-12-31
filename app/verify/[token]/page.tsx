import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Skeleton } from "@/components/shared/states";
import { buttonVariants } from "@/components/ui/button";
import { ApiError } from "@/lib/api/client";
import { serverApi } from "@/lib/api/server";
import type { Verification } from "@/lib/api/types";
import { verifyDocument } from "@/lib/api/vouchers";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Check a document", robots: { index: false, follow: false }, referrer: "no-referrer" };

/** For anybody who scans the QR code of a printed voucher or leave letter. It never names a person or an amount. */
export default function VerifyPage({ params, searchParams }: PageProps<"/verify/[token]">) {
  return (
    <main className="mx-auto flex w-full max-w-[480px] flex-1 flex-col justify-center p-4 sm:p-6">
      <div className="flex flex-col gap-5 rounded-lg border bg-card p-4 sm:p-6">
        <div className="flex items-center gap-4">
          <Image src="/big-logo.png" alt="Babcock Investment Group" width={43} height={48} priority />
          <h1 className="type-page-title">Check a document</h1>
        </div>
        <Suspense fallback={<div role="status"><span className="sr-only">Checking</span><Skeleton className="h-48 rounded-lg" /></div>}>
          <Answer params={params} searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}

async function read({ params, searchParams }: Pick<PageProps<"/verify/[token]">, "params" | "searchParams">): Promise<Verification | "unknown" | "failed"> {
  await connection();
  try {
    return (await verifyDocument(decodeURIComponent((await params).token), await serverApi(await searchParams))).data;
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return error.status === 404 ? "unknown" : "failed";
  }
}

const Result = ({ tone, children }: { tone: string; children: string }) => <p className={cn("rounded-lg p-4 text-lg font-semibold", tone)}>{children}</p>;

async function Answer(props: Pick<PageProps<"/verify/[token]">, "params" | "searchParams">) {
  const document = await read(props);
  if (document === "failed") return <p role="alert" className="rounded-lg bg-warning p-4 text-warning-foreground">This could not be checked. Reload the page in a moment.</p>;
  if (document === "unknown") {
    return (
      <>
        <Result tone="bg-danger text-danger-foreground">Not valid</Result>
        <p>This code belongs to no current document. It may have been changed since this copy was printed. Ask the person who gave it to you for a new copy.</p>
      </>
    );
  }
  const { kind, reference, isValid, reason, start, end } = document;
  const isVoucher = kind === "voucher";
  return (
    <>
      <Result tone={isValid ? "bg-success text-success-foreground" : "bg-danger text-danger-foreground"}>{isValid ? "Valid" : "Not valid"}</Result>
      {reason && <p>{reason}</p>}
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 tabular-nums">
        <div className="col-span-2"><dt className="type-small text-muted-foreground">{isVoucher ? "Guest voucher" : "Leave approval letter"}</dt><dd className="font-semibold">{reference}</dd></div>
        <div><dt className="type-small text-muted-foreground">{isVoucher ? "Check-in" : "First day"}</dt><dd>{formatDate(start)}</dd></div>
        <div><dt className="type-small text-muted-foreground">{isVoucher ? "Check-out" : "Last day"}</dt><dd>{formatDate(end)}</dd></div>
      </dl>
      <p className="type-small text-muted-foreground">Compare the number and the dates with the paper. For privacy, this page shows no names or amounts.</p>
      <Link href={isVoucher ? `/vouchers/${reference}` : `/leave/${reference}`} prefetch={false} className={cn(buttonVariants({ variant: "outline" }), "w-fit")}>Staff: open it in BIG-EMS</Link>
    </>
  );
}
