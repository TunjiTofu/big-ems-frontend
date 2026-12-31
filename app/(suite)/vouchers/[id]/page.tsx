import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { queries } from "@/lib/api/queries";
import { VoucherDetail } from "./voucher-detail";

export async function generateMetadata({ params }: PageProps<"/vouchers/[id]">): Promise<Metadata> {
  return { title: `Guest voucher ${decodeURIComponent((await params).id)}` };
}

export default function VoucherPage({ params, searchParams }: PageProps<"/vouchers/[id]">) {
  return (
    <Screen title="Guest voucher" params={params} searchParams={searchParams} load={(client, api, context) => [client.prefetchQuery(queries.approval(context.params.id, api))]}>
      {({ params: { id } }) => <VoucherDetail id={id} />}
    </Screen>
  );
}
