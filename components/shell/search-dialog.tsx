"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { SearchIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { queries } from "@/lib/api/queries";
import { visibleModules } from "@/modules/registry";
import { useSession } from "./session-context";

const PEOPLE = 5;

/** Finds screens in the module registry, and staff for those who may see them. */
export function SearchDialog() {
  const { can } = useSession();
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const words = query.trim().toLowerCase().split(/\s+/);
  const results = visibleModules(can)
    .flatMap((entry) => entry.navItems.map((item) => ({ ...item, module: entry.label })))
    .filter((item) => words.every((word) => `${item.module} ${item.label}`.toLowerCase().includes(word)));
  // People are looked up a moment after the last letter, and only from two letters on.
  const text = query.trim();
  const [settled, setSettled] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setSettled(text), 300);
    return () => clearTimeout(timer);
  }, [text]);
  const looksForPeople = isOpen && can("staff.view") && text.length > 1;
  const found = useQuery({ ...queries.staff({ search: settled, perPage: PEOPLE }), enabled: looksForPeople && settled.length > 1, placeholderData: keepPreviousData });
  const people = looksForPeople ? (found.data?.data ?? []) : [];
  const isLooking = looksForPeople && !found.isError && (settled !== text || found.isFetching);
  const count = results.length + people.length;
  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        setIsOpen(open);
        if (open) setQuery("");
      }}
    >
      <DialogTrigger render={<Button variant="ghost" size="icon" aria-label="Search" />}>
        <SearchIcon aria-hidden className="size-5" />
      </DialogTrigger>
      <DialogContent className="top-4 translate-y-0 sm:top-24 sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Search</DialogTitle>
          <DialogDescription>{can("staff.view") ? "Find a screen, or a person by name or staff number." : "Find a screen by name."}</DialogDescription>
        </DialogHeader>
        <Input type="search" aria-label="Search" autoComplete="off" value={query} onChange={(event) => setQuery(event.target.value)} />
        <p role="status" className="sr-only">{isLooking ? "Searching…" : `${count} ${count === 1 ? "result" : "results"}`}</p>
        {found.isError && looksForPeople && <p role="alert" className="text-destructive">Staff could not be searched. Try again in a moment.</p>}
        {count === 0 ? (
          isLooking ? <p>Searching…</p> : <p>Nothing matches “{query.trim()}”. Check the spelling or try another word.</p>
        ) : (
          <ul className="flex max-h-[50dvh] flex-col overflow-y-auto">
            {results.map((item) => (
              <li key={item.href}>
                <Link href={item.href} onClick={() => setIsOpen(false)} className="flex min-h-11 items-center justify-between gap-3 rounded-md px-3 -outline-offset-2 hover:bg-accent focus-visible:outline-2">
                  {item.label}
                  <span className="type-small text-muted-foreground">{item.module}</span>
                </Link>
              </li>
            ))}
            {people.map((person) => (
              <li key={person.id}>
                <Link href={`/staff/${person.id}`} onClick={() => setIsOpen(false)} className="flex min-h-11 items-center justify-between gap-3 rounded-md px-3 -outline-offset-2 hover:bg-accent focus-visible:outline-2">
                  <span className="min-w-0 break-words">{person.name}</span>
                  <span className="type-small shrink-0 text-muted-foreground">{person.staffNo}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
