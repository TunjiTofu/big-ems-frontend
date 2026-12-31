"use client";

import { BellIcon, ChevronDownIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { usePageTitle } from "@/components/shared/page-title";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { navItemFor, visibleModules } from "@/modules/registry";
import { CountBadge } from "./count-badge";
import { ProfileMenu } from "./profile-menu";
import { SearchDialog } from "./search-dialog";
import { useSession } from "./session-context";
import { UnitSwitcher } from "./unit-switcher";
import { useShellSummary } from "./use-shell-summary";

function NotificationsLink() {
  const { unreadNotifications } = useShellSummary();
  return (
    <Link href="/notifications" className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "relative")}>
      <BellIcon aria-hidden className="size-5" />
      <span className="sr-only">Notifications</span>
      <CountBadge count={unreadNotifications} meaning="unread" className="absolute top-0 right-0" />
    </Link>
  );
}

export function TopBar() {
  const { me } = useSession();
  const title = usePageTitle();
  return (
    <header className="sticky top-0 z-40 flex h-14 items-center gap-2 border-b bg-card px-4 sm:h-16 sm:px-6 print:hidden">
      {/* The page's own h1 names the page to screen readers. */}
      <p aria-hidden className="type-section-title min-w-0 flex-1 truncate text-navy sm:hidden">{title ?? "BIG-EMS"}</p>
      <UnitSwitcher className="max-sm:hidden" />
      <div className="ml-auto flex items-center gap-1">
        <SearchDialog />
        <NotificationsLink />
        <ProfileMenu trigger={<Button variant="ghost" className="ml-1 max-w-60 max-sm:hidden" />}>
          <span className="truncate">{me.name}</span>
          <ChevronDownIcon aria-hidden />
        </ProfileMenu>
      </div>
    </header>
  );
}

/** The current module's screens, unless the main menu lists them. It scrolls sideways by itself on phones. */
export function ModuleNav() {
  const { can } = useSession();
  const pathname = usePathname();
  const list = useRef<HTMLUListElement>(null);
  // On a phone the current screen's tab can start outside the row.
  useEffect(() => {
    const tab = list.current?.querySelector("[aria-current]");
    if (!list.current || !tab) return;
    const hidden = tab.getBoundingClientRect().right - list.current.getBoundingClientRect().right;
    if (hidden > 0) list.current.scrollLeft += hidden + 16;
  }, [pathname]);
  const entry = visibleModules(can).find(({ navItems }) => navItemFor(navItems, pathname));
  if (!entry || entry.menuGroups || entry.navItems.length < 2) return null;
  // One record, such as /appraisals/AP-0012, can be the reader's own or somebody else's, so no list is marked as current.
  const isRecord = /\/[A-Z]{2}-\d+$/.test(pathname);
  const active = isRecord ? undefined : navItemFor(entry.navItems, pathname);
  return (
    <nav aria-label={entry.label} className="border-b bg-card print:hidden">
      <ul ref={list} className="flex gap-1 overflow-x-auto px-2 sm:px-4">
        {entry.navItems.map((item) => {
          const isActive = item === active;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "flex h-11 items-center border-b-2 border-transparent px-2 whitespace-nowrap -outline-offset-2 hover:text-primary focus-visible:outline-2",
                  isActive ? "border-primary font-medium text-primary" : "text-muted-foreground",
                )}
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
