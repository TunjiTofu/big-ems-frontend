"use client";

import { useQuery } from "@tanstack/react-query";
import { PrinterIcon } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { PrintLayout } from "@/components/shared/print-layout";
import { QueryView } from "@/components/shared/query-view";
import { DetailSkeleton, EmptyState } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { queries } from "@/lib/api/queries";
import { addDays, todayInLagos } from "@/lib/dates";
import { formatDate, formatDateRange, formatDateTime } from "@/lib/format";
import { leaveTypeName, plural } from "@/modules/leave/request-rules";

export function Letter({ id, appUrl }: { id: string; appUrl: string }) {
  const query = useQuery(queries.approval(id));
  const back = { href: `/leave/${id}`, label: `Leave request ${id}` };
  return (
    <QueryView query={query} skeleton={<DetailSkeleton />}>
      {({ data: item }) => {
        const { info, dates } = item;
        if (info.kind !== "leave" || !info.verifyToken || !info.resumption || !dates) {
          return (
            <div className="flex flex-col gap-4">
              <PageHeader title="Leave approval letter" back={back} />
              <EmptyState action={{ label: "Open the request", href: back.href }}>There is no letter until everyone has approved the leave.</EmptyState>
            </div>
          );
        }
        const signed = item.steps.filter((step) => step.state === "done" && step.role !== "Submitted");
        const approvedOn = todayInLagos(new Date(signed.at(-1)!.actedAt!));
        const end = info.recall ? addDays(info.recall.returnOn, -1) : dates.end;
        return (
          <div className="flex flex-col gap-4 sm:gap-6">
            <div className="print:hidden">
              <PageHeader title="Leave approval letter" back={back} primaryAction={<Button onClick={() => window.print()}><PrinterIcon aria-hidden /> Print letter</Button>} />
            </div>
            <PrintLayout
              organisation="big"
              title="Leave approval letter"
              reference={item.id}
              verifyUrl={`${appUrl}/verify/${info.verifyToken}`}
              signatures={signed.map((step) => ({ role: step.role, name: step.signedFor ? `${step.person?.name} for ${step.signedFor}` : (step.person?.name ?? null), signedAt: step.actedAt && formatDateTime(step.actedAt) }))}
            >
              <div className="flex flex-col gap-4">
                <p>{formatDate(approvedOn)}</p>
                <p>Dear {item.requester.name},</p>
                <p>
                  Your {leaveTypeName(info.leaveType)} is approved for <strong className="tabular-nums">{formatDateRange(dates.start, end)}</strong>, {plural(info.days.workingDays - (info.recall?.creditedDays ?? 0), "working day")}.
                  {" "}You are expected back at work on <strong className="tabular-nums">{formatDate(info.resumption.expectedOn)}</strong>.
                </p>
                {info.recall && <p>This leave was shortened by a recall on {formatDate(todayInLagos(new Date(info.recall.at)))}.</p>}
                {info.reliefOfficer && <p>{info.reliefOfficer} covers your work while you are away.</p>}
                <p>Please confirm your return in BIG-EMS on your first day back.</p>
              </div>
            </PrintLayout>
          </div>
        );
      }}
    </QueryView>
  );
}
