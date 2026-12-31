import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { RequestFailed } from "./states";

type QueryViewProps<T> = {
  query: UseQueryResult<T>;
  skeleton: ReactNode;
  children: (data: T) => ReactNode;
};

/** Loading, no permission, error with retry, or the data. Old data stays while new data loads. */
export function QueryView<T>({ query, skeleton, children }: QueryViewProps<T>) {
  if (query.data !== undefined) return children(query.data);
  if (query.isError) return <RequestFailed error={query.error} onRetry={() => void query.refetch()} />;
  return skeleton;
}
