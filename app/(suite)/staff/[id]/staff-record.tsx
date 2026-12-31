"use client";

import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { DetailsList } from "@/components/shared/details-list";
import { Notice } from "@/components/shared/notice";
import { PageHeader } from "@/components/shared/page-header";
import { QueryView } from "@/components/shared/query-view";
import { SectionCard } from "@/components/shared/section-card";
import { DetailSkeleton } from "@/components/shared/states";
import { StatusBadge } from "@/components/shared/status-badge";
import { StatusTabs } from "@/components/shared/status-tabs";
import { Timeline } from "@/components/shared/timeline";
import { useSession } from "@/components/shell/session-context";
import { useListParams } from "@/hooks/use-list-params";
import { queries } from "@/lib/api/queries";
import type { StaffDetail } from "@/lib/api/types";
import { formatDate } from "@/lib/format";
import { Expiry } from "@/modules/staff/expiry";
import { EMPLOYMENT_TYPES } from "@/modules/staff/labels";
import { DocumentList, PayCard, contactText } from "@/modules/staff/record-cards";
import { AddDocument } from "./add-document";
import { ExitChecklist } from "./exit-checklist";
import { StaffAppraisals } from "./staff-appraisals";
import { StaffLeave } from "./staff-leave";

const TABS = ["overview", "employment", "documents", "history", "leave", "appraisals"] as const;
type Tab = (typeof TABS)[number];
const LABELS: Record<Tab, string> = { overview: "Overview", employment: "Employment", documents: "Documents", history: "History", leave: "Leave", appraisals: "Appraisals" };

export function StaffRecord({ id }: { id: string }) {
  const query = useQuery(queries.staffMember(id));
  return <QueryView query={query} skeleton={<DetailSkeleton />}>{({ data }) => <Loaded person={data} />}</QueryView>;
}

function Loaded({ person }: { person: StaffDetail }) {
  const router = useRouter();
  const { me, can } = useSession();
  const { params, update, addressOf } = useListParams();
  const tab = TABS.find((name) => name === params.get("tab")) ?? "overview";
  const canManage = can("staff.edit");
  const hasLeft = person.status === "ended";
  const place = [person.unit?.name, person.department?.name].filter(Boolean).join(", ");
  const addressFor = (value: string) => ({ tab: value === "overview" ? null : value, added: null, saved: null });
  const message = params.get("added") ? `${person.name} is added. The staff number is ${person.staffNo}.` : params.get("saved") ? savedMessage(person) : null;

  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      <PageHeader
        title={person.name}
        status={<StatusBadge status={person.status} />}
        description={[person.staffNo, person.jobTitle, place].filter(Boolean).join(" · ")}
        back={{ href: "/staff", label: "Staff" }}
        menu={
          canManage && !hasLeft
            ? [
                { label: "Change employment", onSelect: () => router.push(`/staff/${person.id}/change`) },
                ...(person.exit || person.id === me.id ? [] : [{ label: "End employment", destructive: true, onSelect: () => router.push(`/staff/${person.id}/exit`) }]),
              ]
            : []
        }
      />
      {message && <Notice tone="success" takesFocus>{message}</Notice>}
      {person.exit && !person.exit.hasLeft && <Notice tone="warning">Employment ends on {formatDate(person.exit.lastDay)}. The account closes for every module after that day.</Notice>}
      <StatusTabs label="Staff record" value={tab} tabs={TABS.map((value) => ({ value, label: LABELS[value] }))} hrefFor={(value) => addressOf(addressFor(value))} onChange={(value) => update(addressFor(value))} />
      {tab === "overview" && <Overview person={person} />}
      {tab === "employment" && <Employment person={person} />}
      {tab === "documents" && (
        <SectionCard title="Documents">
          {person.documents ? (
            <div className="flex max-w-[720px] flex-col gap-4">
              <DocumentList documents={person.documents} />
              {canManage && <AddDocument personId={person.id} />}
            </div>
          ) : (
            <Hidden>documents</Hidden>
          )}
        </SectionCard>
      )}
      {tab === "history" && <History person={person} />}
      {tab === "leave" && <StaffLeave id={person.id} />}
      {tab === "appraisals" && <StaffAppraisals id={person.id} />}
    </div>
  );
}

function savedMessage({ history }: StaffDetail): string {
  const latest = [...history].sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))[0];
  return latest.isPlanned ? `${latest.title}. This takes effect ${latest.type === "ended" ? "after" : "on"} ${formatDate(latest.effectiveDate)}.` : `${latest.title}. It is in the history.`;
}

const Hidden = ({ children }: { children: ReactNode }) => <p>Only Group HR and the person can see {children}.</p>;
const Columns = ({ children }: { children: ReactNode }) => <div className="grid items-start gap-4 sm:gap-6 lg:grid-cols-2">{children}</div>;

function Overview({ person }: { person: StaffDetail }) {
  const { personal, pay } = person;
  return (
    <Columns>
      <SectionCard title="Contact">
        <DetailsList
          rows={[
            ["Phone", person.phone ?? "No phone number"],
            ["Email", person.email ?? "No email address"],
            ["Emergency contact", contactText(person.emergencyContact) ?? "None recorded"],
            ["Line manager", person.lineManager?.name],
            ["Account", person.hasAccount ? "Can sign in" : "No account"],
          ]}
        />
      </SectionCard>
      <SectionCard title="Personal">
        {personal ? (
          <DetailsList rows={[["Date of birth", personal.dateOfBirth ? formatDate(personal.dateOfBirth) : "Not recorded"], ["Home address", personal.address], ["Next of kin", contactText(personal.nextOfKin) ?? "None recorded"]]} />
        ) : (
          <Hidden>personal details</Hidden>
        )}
      </SectionCard>
      <SectionCard title="Pay and bank">{pay ? <PayCard personId={person.id} pay={pay} /> : <Hidden>pay and bank details</Hidden>}</SectionCard>
      {person.exit && <ExitChecklist person={person} exit={person.exit} />}
    </Columns>
  );
}

function Employment({ person }: { person: StaffDetail }) {
  const planned = person.history.filter((entry) => entry.isPlanned);
  return (
    <Columns>
      <SectionCard title="Current employment">
        <DetailsList
          rows={[
            ["Job title", person.jobTitle],
            ["Unit", person.unit?.name],
            ["Department", person.department?.name],
            ["Grade", person.grade],
            ["Employment type", person.employmentType && EMPLOYMENT_TYPES[person.employmentType]],
            ["Line manager", person.lineManager?.name],
            ["Start date", person.startDate && formatDate(person.startDate)],
            ["End date", person.contractEnd && person.status === "active" && <Expiry key="end" date={person.contractEnd} words={{ past: "Ended", future: "Ends" }} />],
          ]}
        />
      </SectionCard>
      {planned.length > 0 && (
        <SectionCard title="Planned changes">
          <ul className="divide-y">
            {planned.map((entry) => (
              <li key={entry.id} className="py-2 first:pt-0 last:pb-0">
                <p className="font-medium">{entry.title}</p>
                <p className="type-small text-muted-foreground">Takes effect {entry.type === "ended" ? "after" : "on"} {formatDate(entry.effectiveDate)}</p>
              </li>
            ))}
          </ul>
        </SectionCard>
      )}
    </Columns>
  );
}

function History({ person }: { person: StaffDetail }) {
  return (
    <SectionCard title="History">
      <Timeline
        events={person.history.map((entry) => ({
          id: entry.id,
          title: entry.title,
          person: `Recorded by ${entry.recordedBy}`,
          at: entry.recordedAt,
          detail: (
            <>
              <p className="tabular-nums">{entry.isPlanned ? "Takes effect" : "Took effect"} {entry.type === "ended" ? "after" : "on"} {formatDate(entry.effectiveDate)}</p>
              {entry.reason && <p className="break-words">Reason: {entry.reason}</p>}
            </>
          ),
        }))}
      />
    </SectionCard>
  );
}
