import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { FormSkeleton } from "@/components/shared/states";
import { queries } from "@/lib/api/queries";
import { EditVoucher } from "../../voucher-form";

export const metadata: Metadata = { title: "Change guest voucher" };

export default function EditVoucherPage({ params, searchParams }: PageProps<"/vouchers/[id]/edit">) {
  return (
    <Screen
      title="Change guest voucher"
      permissions={["voucher.edit"]}
      params={params}
      searchParams={searchParams}
      skeleton={<FormSkeleton fieldCount={5} />}
      load={(client, api, { params: { id } }) => [client.prefetchQuery(queries.voucherForm(id, api)), client.prefetchQuery(queries.approval(id, api)), client.prefetchQuery(queries.draft(`voucher-${id}`, api))]}
    >
      {({ params: { id } }) => <EditVoucher id={id} />}
    </Screen>
  );
}
