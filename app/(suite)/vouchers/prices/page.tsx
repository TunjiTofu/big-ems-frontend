import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { queries } from "@/lib/api/queries";
import { Prices } from "./prices";

export const metadata: Metadata = { title: "Guest house prices" };

export default function PricesPage({ searchParams }: PageProps<"/vouchers/prices">) {
  return (
    <Screen title="Guest house prices" permissions={["voucher.price.edit", "voucher.price.view"]} searchParams={searchParams} load={(client, api) => [client.prefetchQuery(queries.voucherPrices(api))]}>
      <Prices />
    </Screen>
  );
}
