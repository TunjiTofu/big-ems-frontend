"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Notice, SampleTag } from "@/components/shared/notice";
import { PageHeader } from "@/components/shared/page-header";
import { QueryView } from "@/components/shared/query-view";
import { SectionCard } from "@/components/shared/section-card";
import { DetailSkeleton } from "@/components/shared/states";
import { useSession } from "@/components/shell/session-context";
import { Button } from "@/components/ui/button";
import { removeRule } from "@/lib/api/admin";
import { queries } from "@/lib/api/queries";
import type { ApprovalModule, ApprovalRule, OrgNode, RuleBook } from "@/lib/api/types";
import { formatMoney, formatNumber } from "@/lib/format";
import { useAdmin } from "../messages";
import { RuleDialog } from "./rule-dialog";
import { TestRequest } from "./test-request";

const TITLES: Record<ApprovalModule, string> = { leave: "Leave", requisition: "Requisitions", voucher: "Guest vouchers" };
const NAMES: Record<ApprovalModule, string> = { leave: "leave request", requisition: "requisition", voucher: "guest voucher" };
type Open = { kind: "edit"; rule: ApprovalRule | null; module: ApprovalModule } | { kind: "remove"; rule: ApprovalRule } | null;

export function RulesScreen() {
  const { can } = useSession();
  const { done } = useAdmin();
  const book = useQuery(queries.ruleBook());
  const nodes = useQuery(queries.orgNodes()).data?.data ?? [];
  const [open, setOpen] = useState<Open>(null);
  const close = () => setOpen(null);
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Approval rules" description="Who approves what. The most exact rule wins. Requests that are already sent keep the rule they were sent with." primaryAction={can("approval_rules.create") && <Button onClick={() => setOpen({ kind: "edit", rule: null, module: "requisition" })}>Add a rule</Button>} />
      <QueryView query={book} skeleton={<DetailSkeleton />}>
        {({ data }) => (
          <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_24rem]">
            <div className="flex min-w-0 flex-col gap-4">
              {data.warnings.length > 0 && <Notice tone="warning"><p className="font-medium">Check these rules</p><ul className="mt-1 list-disc pl-5">{data.warnings.map(({ message, ruleIds }) => <li key={message + ruleIds.join()}>{message}</li>)}</ul></Notice>}
              {data.rules.some(({ sample }) => sample) && <p className="flex flex-wrap items-center gap-2 text-muted-foreground"><SampleTag /> Rules with this mark wait for BIG to confirm them.</p>}
              {(["leave", "requisition", "voucher"] as const).map((module) => (
                <SectionCard key={module} title={TITLES[module]} padded={false}>
                  <ul className="divide-y border-t">
                    {data.rules.filter((rule) => rule.module === module).sort((a, b) => b.priority - a.priority || (a.minAmount ?? 0) - (b.minAmount ?? 0)).map((rule) => (
                      <li key={rule.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-4 py-3 sm:px-5">
                        <div className="min-w-0 flex-1 basis-72"><Sentence rule={rule} book={data} nodes={nodes} />{rule.sample && <SampleTag />}</div>
                        <div className="flex gap-1">
                          {can("approval_rules.edit") && <Button variant="outline" aria-label={`Change: ${inWords(rule, data, nodes)}`} onClick={() => setOpen({ kind: "edit", rule, module })}>Change</Button>}
                          {can("approval_rules.delete") && <Button variant="ghost" aria-label={`Switch off: ${inWords(rule, data, nodes)}`} onClick={() => setOpen({ kind: "remove", rule })}>Switch off</Button>}
                        </div>
                      </li>
                    ))}
                    {!data.rules.some((rule) => rule.module === module) && <li className="px-4 py-3 text-muted-foreground sm:px-5">No rule yet. Nobody can send one of these.</li>}
                  </ul>
                </SectionCard>
              ))}
            </div>
            <TestRequest book={data} nodes={nodes} />
            {open?.kind === "edit" && <RuleDialog key={open.rule?.id ?? "new"} rule={open.rule} startWith={open.module} book={data} nodes={nodes} onClose={close} onDone={(text) => { close(); done(text); }} />}
            <ConfirmDialog
              open={open?.kind === "remove"} onOpenChange={(isOpen) => !isOpen && close()} title="Switch off this rule?" confirmLabel="Switch off" cancelLabel="Keep rule"
              onConfirm={async () => { if (open?.kind === "remove") { await removeRule(open.rule.id); close(); done("The rule is switched off for new requests."); } }}
            >
              {open?.kind === "remove" && `${inWords(open.rule, data, nodes)} `}New requests no longer follow it. Requests already sent keep it.
            </ConfirmDialog>
          </div>
        )}
      </QueryView>
    </div>
  );
}

type Part = { text: string; isChoice?: true };
/** The rule as one sentence, with what an admin chose in bold. */
function partsOf(rule: ApprovalRule, book: RuleBook, nodes: OrgNode[]): Part[] {
  const type = book.requestTypes[rule.module].find(({ id }) => id === rule.requestType)?.name;
  const category = book.itemCategories.find(({ id }) => id === rule.itemCategory)?.name;
  const place = rule.org_node_id ? (nodes.find(({ id }) => id === rule.org_node_id)?.name ?? "one unit") : "any unit";
  const parts: Part[] = [{ text: "When a " }, { text: NAMES[rule.module], isChoice: true }];
  if (type) parts.push({ text: " for " }, { text: rule.module === "leave" && !/leave/i.test(type) ? `${type.toLowerCase()} leave` : type.toLowerCase(), isChoice: true });
  if (category) parts.push({ text: " with items from " }, { text: category.toLowerCase(), isChoice: true });
  parts.push({ text: " from " }, { text: place, isChoice: true });
  if (rule.module === "requisition") {
    const from = rule.minAmount ?? 0;
    if (rule.maxAmount !== null) parts.push({ text: " is between " }, { text: formatMoney(from), isChoice: true }, { text: " and " }, { text: formatMoney(rule.maxAmount), isChoice: true });
    else if (from > 0) parts.push({ text: " is " }, { text: `${formatMoney(from)} or more`, isChoice: true });
    else parts.push({ text: " is for any amount" });
  } else if (rule.maxDays !== null) parts.push({ text: " is for " }, { text: `${formatNumber(rule.maxDays)} days or fewer`, isChoice: true });
  else parts.push({ text: " is sent" });
  parts.push({ text: ", it goes to " });
  rule.steps.forEach(({ label }, index) => parts.push(...(index > 0 ? [{ text: ", then " }] : []), { text: label, isChoice: true }));
  return [...parts, { text: "." }];
}
const inWords = (rule: ApprovalRule, book: RuleBook, nodes: OrgNode[]) => partsOf(rule, book, nodes).map(({ text }) => text).join("");
const Sentence = ({ rule, book, nodes }: { rule: ApprovalRule; book: RuleBook; nodes: OrgNode[] }) => (
  <p className="break-words">{partsOf(rule, book, nodes).map(({ text, isChoice }, index) => (isChoice ? <strong key={index} className="font-semibold">{text}</strong> : text))}</p>
);
