import type { Metadata } from "next";
import { Screen } from "@/components/shared/screen";
import { TableSkeleton } from "@/components/shared/states";
import { queries } from "@/lib/api/queries";
import { AccessReviewsScreen } from "./access-reviews";
import { readReviewQuery } from "./read-query";

export const metadata: Metadata = { title: "Access reviews" };

export default function AccessReviewsPage({ searchParams }: PageProps<"/admin/access-reviews">) {
  return (
    <Screen title="Access reviews" permissions={["admin.reviews.view"]} searchParams={searchParams} skeleton={<TableSkeleton />} load={(client, api, { search }) => [client.prefetchQuery(queries.accessReviews(readReviewQuery(search), api))]}>
      <AccessReviewsScreen />
    </Screen>
  );
}
