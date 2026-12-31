import "server-only";
import type { QueryClient } from "@tanstack/react-query";
import { type ReactNode, Suspense } from "react";
import type { ApiOptions } from "@/lib/api/client";
import type { Can, Permission } from "@/lib/permissions";
import { getSession, getUnitId } from "@/lib/session/server";
import { Prefetched } from "./prefetched";
import { DetailSkeleton, NoPermission } from "./states";

type Search = Promise<Record<string, string | string[] | undefined>>;
export type ScreenContext = { params: Record<string, string>; search: URLSearchParams; unitId: string | null; can: Can; personId: string };

type ScreenProps = {
  /** Names the page for screen readers when it is refused. */
  title: string;
  /** Any one of these opens the page. Leave out where the record itself decides, through the API. */
  permissions?: readonly Permission[];
  params?: Promise<Record<string, string>>;
  searchParams: Search;
  /** What the screen reads first. A failed load is tried again in the browser. */
  load: (client: QueryClient, api: ApiOptions, context: ScreenContext) => Promise<void>[];
  skeleton?: ReactNode;
  children: ReactNode | ((context: ScreenContext) => ReactNode);
};

/** The frame of a page: loading state, permission check for typed addresses, and its data loaded on the server. */
export function Screen({ skeleton = <DetailSkeleton />, ...props }: ScreenProps) {
  return (
    <Suspense fallback={skeleton}>
      <Loaded {...props} />
    </Suspense>
  );
}

async function Loaded({ title, permissions, params, searchParams, load, children }: Omit<ScreenProps, "skeleton">) {
  const session = await getSession();
  if (!session || (permissions && !permissions.some((permission) => session.can(permission)))) {
    return (
      <>
        <h1 className="sr-only">{title}</h1>
        <NoPermission />
      </>
    );
  }
  const query = await searchParams;
  const context: ScreenContext = {
    params: Object.fromEntries(Object.entries((await params) ?? {}).map(([key, value]) => [key, decodeURIComponent(value)])),
    search: new URLSearchParams(Object.entries(query).flatMap(([key, value]) => (typeof value === "string" ? [[key, value]] : []))),
    unitId: await getUnitId(),
    can: session.can,
    personId: session.me.id,
  };
  return (
    <Prefetched searchParams={query} load={(client, api) => load(client, api, context)}>
      {typeof children === "function" ? children(context) : children}
    </Prefetched>
  );
}
