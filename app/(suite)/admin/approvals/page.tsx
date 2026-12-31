import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { queries } from "@/lib/api/queries";
import { RulesScreen } from "./rules-screen";

export const metadata: Metadata = { title: "Approval rules" };

export default function ApprovalRulesPage({ searchParams }: PageProps<"/admin/approvals">) {
  return (
    <Screen title="Approval rules" permissions={["approval_rules.view"]} searchParams={searchParams} load={(client, api) => [client.prefetchQuery(queries.ruleBook(api)), client.prefetchQuery(queries.orgNodes(api))]}>
      <RulesScreen />
    </Screen>
  );
}
