"use client";

import { useQuery } from "@tanstack/react-query";
import { QueryView } from "@/components/shared/query-view";
import { DetailSkeleton } from "@/components/shared/states";
import { queries } from "@/lib/api/queries";
import { PersonAppraisals } from "@/modules/appraisals/person-appraisals";

export function StaffAppraisals({ id }: { id: string }) {
  const appraisals = useQuery(queries.staffAppraisals(id));
  return <QueryView query={appraisals} skeleton={<DetailSkeleton />}>{({ data }) => <PersonAppraisals data={data} noneText="No appraisal is in progress." />}</QueryView>;
}
