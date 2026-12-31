import "server-only";
import { HydrationBoundary, QueryClient, dehydrate } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { ApiOptions } from "@/lib/api/client";
import { serverApi } from "@/lib/api/server";

type PrefetchedProps = {
  /** Passes `?__delay` and `?__fail` on. */
  searchParams?: Record<string, string | string[] | undefined>;
  load: (client: QueryClient, api: ApiOptions) => Promise<void>[];
  children: ReactNode;
};

/** Loads a screen's data on the server, so it arrives with the page. A failed load is tried again in the browser. */
export async function Prefetched({ searchParams, load, children }: PrefetchedProps) {
  const api = await serverApi(searchParams);
  const client = new QueryClient();
  await Promise.all(load(client, api));
  return <HydrationBoundary state={dehydrate(client)}>{children}</HydrationBoundary>;
}
