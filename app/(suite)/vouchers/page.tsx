import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { queries, readPage } from "@/lib/api/queries";
import { readListAddress } from "./address";
import { Vouchers } from "./vouchers";

export const metadata: Metadata = { title: "Guest vouchers" };

export default function VouchersPage({ searchParams }: PageProps<"/vouchers">) {
  return (
    <Screen
      title="Guest vouchers"
      permissions={["voucher.create", "voucher.view"]}
      searchParams={searchParams}
      load={(client, api, { search, can }) => {
        const { isReports, group, department, payer, from, to } = readListAddress(search, can);
        return [
          ...(isReports ? [] : [client.prefetchQuery(queries.vouchers({ group, department, payer, from, to, page: readPage(search) }, api))]),
          ...(can("voucher.create") ? [client.prefetchQuery(queries.draft("voucher", api))] : []),
        ];
      }}
    >
      <Vouchers />
    </Screen>
  );
}
