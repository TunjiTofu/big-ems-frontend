"use client";

import { FileIcon } from "lucide-react";
import { useState } from "react";
import { DetailsList } from "@/components/shared/details-list";
import { Button } from "@/components/ui/button";
import { messageOf } from "@/hooks/use-submit";
import { showPayDetails } from "@/lib/api/staff";
import type { Contact, PayDetails, StaffDocument } from "@/lib/api/types";
import { todayInLagos } from "@/lib/dates";
import { formatDate } from "@/lib/format";
import { Expiry } from "./expiry";
import { DOCUMENT_TYPES } from "./labels";

export const contactText = (contact: Contact | null) => contact && [contact.name, contact.relationship, contact.phone].filter(Boolean).join(", ");

/** Bank, tax and pension numbers stay hidden until someone asks. Each look is recorded. */
export function PayCard({ personId, pay }: { personId: string; pay: PayDetails }) {
  const [shown, setShown] = useState<PayDetails | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { bankName, accountName, accountNumber, taxId, pensionProvider, pensionPin } = shown ?? pay;
  const show = async () => {
    setIsLoading(true);
    setError(null);
    try {
      setShown((await showPayDetails(personId)).data);
    } catch (problem) {
      setError(messageOf(problem));
    } finally {
      setIsLoading(false);
    }
  };
  return (
    <div className="flex flex-col gap-3">
      <DetailsList
        rows={[
          ["Bank", bankName], ["Name on account", accountName], ["Account number", accountNumber],
          ["Tax ID", taxId], ["Pension provider", pensionProvider], ["Pension PIN", pensionPin],
        ]}
      />
      {error && <p role="alert" className="text-destructive">{error}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="outline" disabled={isLoading} aria-pressed={shown !== null} onClick={() => (shown ? setShown(null) : void show())}>
          {isLoading ? "Loading…" : shown ? "Hide numbers" : "Show numbers"}
        </Button>
        <p className="type-small text-muted-foreground">Each time someone shows these numbers, it is recorded.</p>
      </div>
    </div>
  );
}

/** Those that need attention come first. */
export function DocumentList({ documents }: { documents: StaffDocument[] }) {
  const today = todayInLagos();
  const sorted = [...documents].sort((a, b) => (a.expiresOn ?? "9999").localeCompare(b.expiresOn ?? "9999"));
  if (sorted.length === 0) return <p>No documents yet.</p>;
  return (
    <ul className="divide-y">
      {sorted.map((item) => (
        <li key={item.id} className="flex gap-3 py-3 first:pt-0 last:pb-0" data-expired={item.expiresOn !== null && item.expiresOn < today}>
          <FileIcon aria-hidden className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
          <div className="flex min-w-0 flex-1 flex-wrap items-start justify-between gap-x-4 gap-y-1">
            <div className="min-w-0">
              <p className="font-medium break-words">{item.name || DOCUMENT_TYPES[item.type]}</p>
              <p className="type-small break-all text-muted-foreground">{item.fileName}</p>
              <p className="type-small text-muted-foreground">Added {formatDate(todayInLagos(new Date(item.addedAt)))} by {item.addedBy}</p>
            </div>
            {item.expiresOn ? <Expiry date={item.expiresOn} /> : <span className="text-muted-foreground">Does not expire</span>}
          </div>
        </li>
      ))}
    </ul>
  );
}
