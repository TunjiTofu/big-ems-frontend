"use client";

import { useQuery } from "@tanstack/react-query";
import { ChevronRightIcon } from "lucide-react";
import { useState } from "react";
import { EmptyState, ErrorState, Skeleton } from "@/components/shared/states";
import { ApiError } from "@/lib/api/client";
import { listDemoPeople } from "@/lib/api/session";
import { signIn } from "@/lib/session/client";
import { groupDemoPeople } from "./demo-roles";

/** Signs in as a demo person. It exists only while the mock API is on. */
export function DemoSignIn({ returnTo }: { returnTo: string }) {
  const people = useQuery({ queryKey: ["demo-people"], queryFn: ({ signal }) => listDemoPeople({ signal }) });
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const choose = async (personId: string) => {
    if (pendingId) return;
    setPendingId(personId);
    setError(null);
    try {
      await signIn(personId, returnTo);
    } catch (problem) {
      setError(problem instanceof ApiError ? problem.message : "That did not work. Try again in a moment.");
      setPendingId(null);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <p>
        <span className="type-small mr-2 rounded-sm bg-neutral px-2 py-0.5 font-medium text-neutral-foreground">Demo</span>
        Choose a person to see BIG-EMS as they do. These people are not real.
      </p>
      {error && <p role="alert" className="text-destructive">{error}</p>}
      {people.isPending ? (
        <div role="status" className="flex flex-col gap-2">
          <span className="sr-only">Loading demo people</span>
          {Array.from({ length: 6 }, (_, index) => <Skeleton key={index} className="h-14 rounded-md" />)}
        </div>
      ) : people.isError ? (
        <ErrorState error={people.error} onRetry={() => people.refetch()} />
      ) : people.data.data.length === 0 ? (
        <EmptyState>There are no demo people.</EmptyState>
      ) : (
        <div className="grid items-start gap-x-6 gap-y-6 md:grid-cols-2">
          {groupDemoPeople(people.data.data).map((group, index) => (
            <section key={group.title} aria-labelledby={`demo-group-${index}`} className="flex flex-col gap-2">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <h2 id={`demo-group-${index}`} className="type-section-title">{group.title}</h2>
                <p className="type-small text-muted-foreground">{group.note}</p>
              </div>
              <ol className="divide-y overflow-hidden rounded-lg border">
                {group.people.map((person) => (
                  <li key={person.id}>
                    <button
                      type="button"
                      aria-disabled={pendingId !== null}
                      onClick={() => choose(person.id)}
                      className="flex min-h-14 w-full items-center justify-between gap-3 px-3 py-2 text-left -outline-offset-2 hover:bg-accent focus-visible:outline-2 aria-disabled:opacity-60"
                    >
                      <span className="min-w-0">
                        <span className="block font-medium">{person.demoRole}</span>
                        {person.does && <span className="type-small block">{person.does}</span>}
                        <span className="type-small block text-muted-foreground">
                          {pendingId === person.id ? "Signing in…" : `${person.name}, ${person.place}`}
                        </span>
                      </span>
                      <ChevronRightIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                    </button>
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
