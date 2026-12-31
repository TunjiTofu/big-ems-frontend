"use client";

import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { listDemoPeople } from "@/lib/api/session";

/** Shows the whole path working: screen, typed client, mock route and seed data. */
export function MockApiCheck() {
  const people = useQuery({
    queryKey: ["session", "people"],
    queryFn: ({ signal }) => listDemoPeople({ signal }),
    retry: false,
  });

  if (people.isPending) return <p role="status">Loading demo people…</p>;
  if (people.isError) {
    return (
      <div role="alert" className="flex flex-col items-start gap-3">
        <p>{people.error.message}</p>
        <Button className="h-11" onClick={() => people.refetch()}>Try again</Button>
      </div>
    );
  }
  if (people.data.data.length === 0) return <p>There are no demo people.</p>;
  return (
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {people.data.data.map((person) => (
        <li key={person.id}>
          <p className="font-medium">{person.demoRole}</p>
          <p className="type-small text-muted-foreground">{person.name}, {person.place}</p>
        </li>
      ))}
    </ul>
  );
}
