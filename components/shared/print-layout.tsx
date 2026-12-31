import Image from "next/image";
import { QRCodeSVG } from "qrcode.react";
import type { ReactNode } from "react";

export type Signature = { role: string; name: string | null; signedAt: string | null };

type PrintLayoutProps = {
  /** Guest vouchers carry the Guest House name and logo; everything else carries BIG's. */
  organisation: "big" | "guest-house";
  title: string;
  reference: string;
  signatures: Signature[];
  /** Full address of the public check page. */
  verifyUrl: string;
  children: ReactNode;
};

/** An A4 document: header, reference, content, signatures and a verification QR code. */
export function PrintLayout({ organisation, title, reference, signatures, verifyUrl, children }: PrintLayoutProps) {
  return (
    <article className="mx-auto flex w-full max-w-[210mm] flex-col gap-6 border bg-card p-6 sm:p-[15mm] print:max-w-none print:border-0 print:p-0">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b pb-4">
        <div className="flex items-center gap-3">
          {organisation === "big" ? (
            <Image src="/big-logo.png" alt="" width={43} height={48} loading="eager" />
          ) : (
            <Image src="/guest-house-logo.png" alt="" width={63} height={56} loading="eager" />
          )}
          <p className="font-semibold text-navy">
            {organisation === "big" ? "Babcock Investment Group" : "Babcock Guest House"}
          </p>
        </div>
        <p className="tabular-nums">No. <strong>{reference}</strong></p>
      </header>
      <h2 className="type-page-title">{title}</h2>
      <div>{children}</div>
      <footer className="flex break-inside-avoid flex-wrap items-end justify-between gap-6 border-t pt-4">
        <dl className="grid flex-1 grid-cols-1 gap-x-8 gap-y-4 min-[480px]:grid-cols-2">
          {signatures.map(({ role, name, signedAt }) => (
            <div key={role}>
              <dt className="type-small text-muted-foreground">{role}</dt>
              <dd className="mt-1 border-b border-input pb-1">{name ?? "Not signed"}</dd>
              {signedAt && <dd className="type-small mt-1 text-muted-foreground tabular-nums">{signedAt}</dd>}
            </div>
          ))}
        </dl>
        <div className="flex flex-col items-center gap-1">
          <QRCodeSVG value={verifyUrl} size={96} title={`QR code to check ${reference}`} />
          <p className="type-small text-muted-foreground">Scan to check</p>
        </div>
      </footer>
    </article>
  );
}
