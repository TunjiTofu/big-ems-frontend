"use client";

import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/shared/page-header";
import { QueryView } from "@/components/shared/query-view";
import { DetailSkeleton } from "@/components/shared/states";
import { queries } from "@/lib/api/queries";
import { PersonAppraisals } from "@/modules/appraisals/person-appraisals";

export function MyAppraisals() {
  const appraisals = useQuery(queries.myAppraisals());
  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      <PageHeader title="My appraisals" />
      <QueryView query={appraisals} skeleton={<DetailSkeleton />}>
        {({ data }) => <PersonAppraisals data={data} noneText="You have no appraisal in progress. Group HR opens the next cycle." />}
      </QueryView>
    </div>
  );
}
