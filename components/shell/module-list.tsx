"use client";

import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { mainMenu } from "@/modules/registry";
import { useSession } from "./session-context";

type Tile = { href: string; label: string; icon: LucideIcon };

function Tiles({ items, onNavigate }: { items: readonly Tile[]; onNavigate?: () => void }) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {items.map(({ href, label, icon: Icon }) => (
        <li key={href}>
          <Link
            href={href}
            onClick={onNavigate}
            className="flex h-full min-h-20 flex-col justify-between gap-3 rounded-lg border bg-card p-4 font-medium hover:border-primary focus-visible:outline-2"
          >
            <Icon aria-hidden className="size-5 text-primary" />
            {label}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** What a person may open, as home tiles and in the phone's Modules drawer. */
export function ModuleList({ onNavigate }: { onNavigate?: () => void }) {
  const { can } = useSession();
  const { modules, groups } = mainMenu(can);
  return (
    <div className="flex flex-col gap-5">
      {modules.length > 0 && <Tiles items={modules} onNavigate={onNavigate} />}
      {groups.map((group) => (
        <section key={group.label} aria-label={group.label} className="flex flex-col gap-3">
          <h3 className="type-small font-medium text-muted-foreground">{group.label}</h3>
          <Tiles items={group.items} onNavigate={onNavigate} />
        </section>
      ))}
    </div>
  );
}
