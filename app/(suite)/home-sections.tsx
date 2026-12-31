"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowRightIcon } from "lucide-react";
import Link from "next/link";
import { RequestRow, RequestRowsSkeleton, WaitingTime } from "@/components/approvals/request-row";
import { requestAddress } from "@/components/approvals/request-text";
import { ApprovalTrailCompact } from "@/components/shared/approval-trail";
import { QueryView } from "@/components/shared/query-view";
import { RelativeTime } from "@/components/shared/relative-time";
import { SectionCard } from "@/components/shared/section-card";
import { Skeleton } from "@/components/shared/states";
import { StatusBadge } from "@/components/shared/status-badge";
import { ModuleList } from "@/components/shell/module-list";
import { useSession } from "@/components/shell/session-context";
import { queries } from "@/lib/api/queries";
import { formatNumber } from "@/lib/format";
import { homeWidgetsFor, quickActionsFor } from "@/modules/registry";

const SHOWN = 5;

/** The oldest five, whatever unit is chosen: nothing that waits on a person should be hidden from them. */
function NeedsYourAction() {
  const inbox = useQuery(queries.inbox({ tab: "waiting", page: 1 }));
  const total = inbox.data?.meta.total ?? 0;
  return (
    <SectionCard
      title="Needs your action"
      padded={false}
      link={{ label: total > SHOWN ? `All ${formatNumber(total)} approvals` : "All approvals", href: "/approvals" }}
    >
      <QueryView query={inbox} skeleton={<RequestRowsSkeleton />}>
        {({ data }) =>
          data.length === 0 ? (
            <p className="px-4 pb-4 sm:px-5 sm:pb-5">Nothing is waiting on you.</p>
          ) : (
            <ul className="divide-y border-t">
              {data.slice(0, SHOWN).map((item) => (
                <li key={item.id} className="last:*:rounded-b-lg">
                  <RequestRow item={item} href={`/approvals?item=${item.id}`}><WaitingTime item={item} /></RequestRow>
                </li>
              ))}
            </ul>
          )
        }
      </QueryView>
    </SectionCard>
  );
}

function MyRequests() {
  const { me } = useSession();
  const requests = useQuery(queries.myRequests());
  return (
    <SectionCard title="My requests" padded={false}>
      <QueryView query={requests} skeleton={<RequestRowsSkeleton count={2} />}>
        {({ data, meta }) =>
          data.length === 0 ? (
            <p className="px-4 pb-4 sm:px-5 sm:pb-5">You have no open requests.</p>
          ) : (
            <>
              <ul className="divide-y border-t">
                {data.map((item) => (
                  <li key={item.id} className="last:*:rounded-b-lg">
                    <RequestRow item={item} href={requestAddress(item)} showRequester={false}>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <StatusBadge status={item.status} isYourTurn={item.status === "awaiting_resumption"} />
                        {item.status === "awaiting_resumption" ? <span className="type-small text-muted-foreground">Confirm that you are back at work</span> : <ApprovalTrailCompact steps={item.steps} currentPersonId={me.id} />}
                      </div>
                    </RequestRow>
                  </li>
                ))}
              </ul>
              {meta.total > data.length && <p className="type-small border-t px-4 py-3 text-muted-foreground sm:px-5">And {formatNumber(meta.total - data.length)} more.</p>}
            </>
          )
        }
      </QueryView>
    </SectionCard>
  );
}

function Notices() {
  const notices = useQuery(queries.notices());
  return (
    <SectionCard title="Notices">
      <QueryView query={notices} skeleton={<Skeleton className="h-32" />}>
        {({ data }) =>
          data.length === 0 ? (
            <p>There are no notices.</p>
          ) : (
            <ul className="divide-y">
              {data.map((notice) => (
                <li key={notice.id} className="flex flex-col gap-0.5 py-3 first:pt-0 last:pb-0">
                  <h3 className="font-medium">{notice.title}</h3>
                  <p>{notice.body}</p>
                  <p className="type-small text-muted-foreground">{notice.audience}, <RelativeTime value={notice.publishedAt} /></p>
                </li>
              ))}
            </ul>
          )
        }
      </QueryView>
    </SectionCard>
  );
}

export function HomeSections() {
  const { can } = useSession();
  const actions = quickActionsFor(can);
  const widgets = homeWidgetsFor(can);
  return (
    <div className="grid items-start gap-4 sm:gap-6 lg:grid-cols-3">
      <div className="flex min-w-0 flex-col gap-4 sm:gap-6 lg:col-span-2">
        <NeedsYourAction />
        {(can("leave.create") || can("requisition.create") || can("voucher.create")) && <MyRequests />}
        {/* Smaller screens reach the modules from the bottom bar or the icon rail. */}
        <section aria-labelledby="modules" className="flex flex-col gap-3 max-lg:hidden">
          <h2 id="modules" className="type-section-title">Modules</h2>
          <ModuleList />
        </section>
      </div>
      <div className="grid min-w-0 items-start gap-4 sm:grid-cols-2 sm:gap-6 lg:grid-cols-1">
        {actions.length > 0 && (
          <SectionCard title="Quick actions" padded={false}>
            <ul className="divide-y border-t">
              {actions.map((action) => (
                <li key={action.href} className="last:*:rounded-b-lg">
                  <Link href={action.href} className="flex min-h-11 items-center justify-between gap-3 px-4 text-primary -outline-offset-2 hover:bg-accent focus-visible:outline-2 sm:px-5">
                    {action.label} <ArrowRightIcon aria-hidden className="size-4" />
                  </Link>
                </li>
              ))}
            </ul>
          </SectionCard>
        )}
        {widgets.map(({ id, Widget }) => <Widget key={id} />)}
        <Notices />
      </div>
    </div>
  );
}
