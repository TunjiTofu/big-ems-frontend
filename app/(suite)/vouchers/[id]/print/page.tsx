import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { queries } from "@/lib/api/queries";
import { PrintedVoucher } from "./printed-voucher";

export const metadata: Metadata = { title: "Print guest voucher" };

export default function PrintVoucherPage({ params, searchParams }: PageProps<"/vouchers/[id]/print">) {
  return (
    <Screen title="Print guest voucher" params={params} searchParams={searchParams} load={(client, api, context) => [client.prefetchQuery(queries.approval(context.params.id, api))]}>
      {({ params: { id } }) => <PrintedVoucher id={id} appUrl={process.env.APP_URL ?? ""} />}
    </Screen>
  );
}
