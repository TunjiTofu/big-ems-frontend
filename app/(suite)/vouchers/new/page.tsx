import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { FormSkeleton } from "@/components/shared/states";
import { queries } from "@/lib/api/queries";
import { NewVoucher } from "../voucher-form";

export const metadata: Metadata = { title: "New guest voucher" };

export default function NewVoucherPage({ searchParams }: PageProps<"/vouchers/new">) {
  return (
    <Screen
      title="New guest voucher"
      permissions={["voucher.create"]}
      searchParams={searchParams}
      skeleton={<FormSkeleton fieldCount={5} />}
      load={(client, api) => [client.prefetchQuery(queries.voucherForm(undefined, api)), client.prefetchQuery(queries.draft("voucher", api))]}
    >
      <NewVoucher />
    </Screen>
  );
}
