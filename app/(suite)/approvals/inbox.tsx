"use client";

import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { RequestDetail } from "@/components/approvals/request-detail";
import { RequestRow, RequestRowsSkeleton, WaitingTime } from "@/components/approvals/request-row";
import { decisionMessage } from "@/components/approvals/request-text";
import { ApprovalTrailCompact } from "@/components/shared/approval-trail";
import { Field } from "@/components/shared/field";
import { PageHeader } from "@/components/shared/page-header";
import { Pagination } from "@/components/shared/pagination";
import { EmptyState, RequestFailed } from "@/components/shared/states";
import { StatusTabs } from "@/components/shared/status-tabs";
import { useSession } from "@/components/shell/session-context";
import { Button } from "@/components/ui/button";
import { SearchSelect } from "@/components/shared/search-select";
import { useIsDesktop } from "@/hooks/use-is-desktop";
import { useListParams } from "@/hooks/use-list-params";
import { AGES, queries, readInboxAddress } from "@/lib/api/queries";
import type { ApprovalDetail, InboxTab } from "@/lib/api/types";
import { cn } from "@/lib/utils";
import { approvalTypes, isSignatoryOnly, requestName } from "@/modules/registry";

const EMPTY: Record<InboxTab, string> = {
  waiting: "Nothing is waiting on you.",
  done: "You have not acted on any request yet.",
  delegated: "No request has gone to a deputy for you.",
};
const ageLabel = (days: number) => `More than ${days} ${days === 1 ? "day" : "days"}`;

/** One inbox for every module. Desktop shows the list and the request side by side; phones show one at a time. */
export function Inbox() {
  const { me, can, unitId } = useSession();
  const queryClient = useQueryClient();
  const isDesktop = useIsDesktop();
  const isSignatory = isSignatoryOnly(can);
  const { params, update, addressOf } = useListParams();
  const query = readInboxAddress(params, unitId);
  const { tab } = query;
  const inbox = useQuery({ ...queries.inbox(query), placeholderData: keepPreviousData });
  const rows = inbox.data?.data ?? [];

  const openId = params.get("item");
  // Desktop has room, so it opens the first request without being asked.
  const shownId = openId ?? (isDesktop && !inbox.isPlaceholderData ? (rows[0]?.id ?? null) : null);

  const [message, setMessage] = useState<string | null>(null);
  const messageRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (message) messageRef.current?.focus();
  }, [message]);
  // Leaving the page clears it.
  useEffect(() => () => setMessage(null), []);

  // Opening a request keeps the page of the list; `page` is named so that it is not reset.
  const itemAddress = (id: string | null) => ({ item: id, page: params.get("page") });
  const open = (id: string | null) => {
    setMessage(null);
    update(itemAddress(id));
  };
  const change = (updates: Record<string, string | null>) => {
    setMessage(null);
    update({ ...updates, item: null });
  };
  const afterDecision = async (item: ApprovalDetail) => {
    // The list first, so that the decided request does not flash back into view.
    await queryClient.invalidateQueries({ queryKey: ["approvals", "inbox"] });
    setMessage(decisionMessage(item));
    if (openId) update(itemAddress(null), { replace: true });
  };

  const { filters, controls } = useInboxFilters(query, rows.map((row) => row.module));
  const counts = inbox.data?.meta.counts;
  const title = isSignatory ? (tab === "done" ? "Signed" : "Waiting for you") : "Approvals";

  return (
    <div className="flex flex-col gap-4">
      <div className={cn("flex flex-col gap-4", openId && "max-lg:hidden")}>
        <PageHeader title={title} />
        {!isSignatory && (
          <StatusTabs
            label="Approvals"
            value={tab}
            hrefFor={(value) => addressOf({ tab: value === "waiting" ? null : value, item: null })}
            onChange={(value) => change({ tab: value === "waiting" ? null : value })}
            tabs={[
              { value: "waiting", label: "Waiting on me", count: counts?.waiting, isYourTurn: true },
              { value: "done", label: "Done by me", count: counts?.done },
              { value: "delegated", label: "Delegated", count: counts?.delegated },
            ]}
          />
        )}
        {(controls.length > 0 || filters.length > 0) && (
          <div className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap">
            {controls.map(({ key, label, value, options }) => (
              <Field key={key} label={label}>
                {(control) => (
                  <SearchSelect {...control} className="sm:w-48" options={options} value={value} onChange={(next) => change({ [key]: next || null })} />
                )}
              </Field>
            ))}
          </div>
        )}
      </div>

      {message && (
        <p ref={messageRef} role="status" tabIndex={-1} className="rounded-lg bg-success p-3 text-success-foreground outline-none">{message}</p>
      )}
      {openId && (
        <Button variant="ghost" className="-ml-3 w-fit text-primary lg:hidden" onClick={() => open(null)}>
          <ArrowLeftIcon aria-hidden /> Back to the list
        </Button>
      )}

      <div className={cn("grid items-start gap-6", shownId && "lg:grid-cols-[minmax(18rem,2fr)_minmax(0,3fr)]")}>
        <div className={cn("flex min-w-0 flex-col gap-3", openId && "max-lg:hidden")}>
          <div className={cn("overflow-hidden rounded-lg border bg-card", inbox.isPlaceholderData && "opacity-60")} aria-busy={inbox.isFetching}>
            {inbox.isPending ? (
              <RequestRowsSkeleton count={5} />
            ) : inbox.isError && !inbox.data ? (
              <RequestFailed error={inbox.error} onRetry={() => void inbox.refetch()} />
            ) : rows.length === 0 ? (
              filters.length > 0 ? (
                <EmptyState action={{ label: "Clear filters", onClick: () => change({ type: null, unit: unitId ? "all" : null, age: null }) }}>
                  Nothing matches these filters: {filters.join(", ")}.
                </EmptyState>
              ) : (
                <EmptyState>{EMPTY[tab]}</EmptyState>
              )
            ) : (
              <ul className="divide-y" aria-label={title}>
                {rows.map((item) => (
                  <li key={item.id}>
                    <RequestRow item={item} href={addressOf(itemAddress(item.id))} onOpen={() => open(item.id)} isSelected={item.id === shownId}>
                      {tab === "waiting" ? (
                        <WaitingTime item={item} />
                      ) : (
                        <ApprovalTrailCompact steps={item.steps} currentPersonId={me.id} />
                      )}
                    </RequestRow>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {inbox.data && rows.length > 0 && <Pagination meta={inbox.data.meta} onPageChange={(page) => update({ page: page > 1 ? page : null, item: null })} />}
        </div>
        {shownId && (
          <div className={cn("min-w-0", !openId && "max-lg:hidden")}>
            <RequestDetail key={shownId} id={shownId} variant="pane" onDecided={afterDecision} focusOnOpen={!isDesktop} />
          </div>
        )}
      </div>
    </div>
  );
}

type Control = { key: string; label: string; value: string; options: { value: string; label: string }[] };

/** The filters worth showing to this person, and those in use, in words. */
function useInboxFilters(query: ReturnType<typeof readInboxAddress>, modulesInList: string[]) {
  const { can } = useSession();
  const nodes = useQuery(queries.orgNodes());
  // A deputy can hold types they do not approve themselves.
  const types = approvalTypes().filter((type) => can(type.permission) || modulesInList.includes(type.id) || type.id === query.module);
  const units = (nodes.data?.data ?? []).filter(
    (node) => (node.kind === "unit" || node.kind === "office") && types.some((type) => can(type.permission, { orgPath: node.path })),
  );
  const unitName = nodes.data?.data.find((node) => node.id === query.orgNodeId)?.name;

  const controls: Control[] = [];
  if (types.length > 1) {
    controls.push({ key: "type", label: "Type", value: query.module ?? "", options: [{ value: "", label: "All types" }, ...types.map(({ id, label }) => ({ value: id, label }))] });
  }
  if (units.length > 1) {
    controls.push({ key: "unit", label: "Unit", value: query.orgNodeId ?? "all", options: [{ value: "all", label: "All units" }, ...units.map(({ id, name }) => ({ value: id, label: name }))] });
  }
  controls.push({
    key: "age",
    label: query.tab === "done" ? "Decided" : "Waiting",
    value: query.olderThanDays ? String(query.olderThanDays) : "",
    options: [{ value: "", label: "Any time" }, ...AGES.map((days) => ({ value: String(days), label: query.tab === "done" ? `${ageLabel(days)} ago` : ageLabel(days) }))],
  });
  const filters = [
    query.module && `Type: ${requestName(query.module)}`,
    query.orgNodeId && `Unit: ${unitName ?? "chosen unit"}`,
    query.olderThanDays && `Age: ${ageLabel(query.olderThanDays).toLowerCase()}`,
  ].filter((text) => typeof text === "string");
  return { controls, filters };
}
