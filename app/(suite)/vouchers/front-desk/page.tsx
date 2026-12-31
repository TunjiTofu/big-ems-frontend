import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { queries } from "@/lib/api/queries";
import { FrontDesk } from "./front-desk";

export const metadata: Metadata = { title: "Front desk" };

export default function FrontDeskPage({ searchParams }: PageProps<"/vouchers/front-desk">) {
  return (
    <Screen
      title="Front desk"
      permissions={["voucher.charge"]}
      searchParams={searchParams}
      load={(client, api, { search }) => {
        const id = search.get("voucher");
        return [id ? client.prefetchQuery(queries.approval(id, api)) : client.prefetchQuery(queries.frontDesk(api))];
      }}
    >
      <FrontDesk />
    </Screen>
  );
}
