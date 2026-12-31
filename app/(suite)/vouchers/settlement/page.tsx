import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { queries, readPage } from "@/lib/api/queries";
import { readSettlementTab } from "../address";
import { Settlement } from "./settlement";

export const metadata: Metadata = { title: "Voucher settlement" };

export default function SettlementPage({ searchParams }: PageProps<"/vouchers/settlement">) {
  return (
    <Screen
      title="Voucher settlement"
      permissions={["voucher.settle"]}
      searchParams={searchParams}
      load={(client, api, { search }) => [client.prefetchQuery(queries.settlementList({ tab: readSettlementTab(search), payer: search.get("payer") ?? undefined, page: readPage(search) }, api))]}
    >
      <Settlement />
    </Screen>
  );
}
