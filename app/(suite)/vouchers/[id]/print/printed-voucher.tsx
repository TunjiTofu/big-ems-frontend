"use client";

import { useQuery } from "@tanstack/react-query";
import { PrinterIcon } from "lucide-react";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { PrintLayout } from "@/components/shared/print-layout";
import { QueryView } from "@/components/shared/query-view";
import { DetailSkeleton, EmptyState } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { queries } from "@/lib/api/queries";
import { todayInLagos } from "@/lib/dates";
import { formatDate, formatDateTime, formatNumber } from "@/lib/format";
import { SECTION_IDS, SECTION_NAMES } from "@/modules/vouchers/rules";

/** The voucher in the order of the paper form: guest, sections A to E, grand total, payer and signatures. */
export function PrintedVoucher({ id, appUrl }: { id: string; appUrl: string }) {
  const query = useQuery(queries.approval(id));
  const back = { href: `/vouchers/${id}`, label: `Guest voucher ${id}` };
  return (
    <QueryView query={query} skeleton={<DetailSkeleton />}>
      {({ data: item }) => {
        const { info } = item;
        if (info.kind !== "voucher" || !info.verifyToken) {
          return (
            <div className="flex flex-col gap-4">
              <PageHeader title="Print guest voucher" back={back} />
              <EmptyState action={{ label: "Open the voucher", href: back.href }}>Only an approved voucher can be printed.</EmptyState>
            </div>
          );
        }
        // While a top-up is being signed, the signatures for the voucher itself are the earlier ones.
        const isTopUp = info.topUps.length > 0;
        const signed = [...(isTopUp ? item.earlierSteps : []), ...(isTopUp ? [] : item.steps)].filter((step) => step.state === "done" && step.role !== "Submitted");
        const latest = [...new Map(signed.map((step) => [step.role, step])).values()];
        const more = info.topUps.filter(({ state }) => state === "approved").reduce((sum, { amount }) => sum + amount, 0);
        const facts: [string, string][] = [
          ["Date", formatDate(todayInLagos(new Date(item.submittedAt)))], ["Department", info.department], [info.guests.length === 1 ? "Guest" : "Guests", info.guests.join(", ")],
          ["Check-in", formatDate(item.dates!.start)], ["Check-out", formatDate(item.dates!.end)], ["Nights", formatNumber(info.nights)], ["Who pays", info.payer], ["Requested by", item.requester.name],
        ];
        return (
          <div className="flex flex-col gap-4 sm:gap-6">
            <div className="print:hidden"><PageHeader title="Print guest voucher" back={back} primaryAction={<Button onClick={() => window.print()}><PrinterIcon aria-hidden /> Print voucher</Button>} /></div>
            <PrintLayout
              organisation="guest-house"
              title="Administrative guests payment voucher"
              reference={item.id}
              verifyUrl={`${appUrl}/verify/${info.verifyToken}`}
              signatures={latest.map((step) => ({ role: step.role, name: step.signedFor ? `${step.person?.name} for ${step.signedFor}` : (step.person?.name ?? null), signedAt: step.actedAt && formatDateTime(step.actedAt) }))}
            >
              <div className="flex flex-col gap-5">
                <dl className="grid grid-cols-1 gap-x-8 gap-y-2 min-[480px]:grid-cols-2">
                  {facts.map(([label, value]) => <div key={label} className="min-w-0"><dt className="type-small text-muted-foreground">{label}</dt><dd className="break-words tabular-nums">{value}</dd></div>)}
                </dl>
                {SECTION_IDS.map((sectionId) => {
                  const section = info.sections.find((candidate) => candidate.id === sectionId);
                  return (
                    <section key={sectionId} className="break-inside-avoid">
                      <h3 className="flex justify-between gap-4 border-b pb-1 font-semibold"><span>{sectionId}. {SECTION_NAMES[sectionId]}</span><Money value={section?.subtotal ?? 0} /></h3>
                      {section ? (
                        <ul>
                          {section.lines.map((line, index) => (
                            <li key={index} className="flex justify-between gap-4 pt-1"><span className="min-w-0">{line.description}{line.working && <span className="type-small block text-muted-foreground tabular-nums">{line.working}</span>}</span><Money value={line.amount} /></li>
                          ))}
                        </ul>
                      ) : <p className="type-small pt-1 text-muted-foreground">None</p>}
                    </section>
                  );
                })}
                {more > 0 && <p className="flex justify-between gap-4 font-semibold"><span>Approved top-ups</span><Money value={more} /></p>}
                <p className="flex justify-between gap-4 border-t-2 border-foreground pt-2 text-lg font-semibold"><span>Grand total</span><Money value={item.amount ?? 0} /></p>
              </div>
            </PrintLayout>
          </div>
        );
      }}
    </QueryView>
  );
}
