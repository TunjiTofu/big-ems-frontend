"use client";

import { CircleCheckBigIcon, HouseIcon, LayoutGridIcon, UserIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { moduleFor } from "@/modules/registry";
import { CountBadge } from "./count-badge";
import { ModuleList } from "./module-list";
import { ProfileMenu } from "./profile-menu";
import { UnitSwitcher } from "./unit-switcher";
import { useShellSummary } from "./use-shell-summary";

const itemClass = (isActive: boolean) =>
  cn(
    "type-small relative flex h-16 w-full flex-col items-center justify-center gap-1 -outline-offset-2 focus-visible:outline-2",
    isActive ? "font-medium text-primary before:absolute before:inset-x-4 before:top-0 before:h-0.5 before:bg-primary" : "text-muted-foreground",
  );

/** Phones only. */
export function BottomBar() {
  const pathname = usePathname();
  const { approvalsWaiting } = useShellSummary();
  const [isListOpen, setIsListOpen] = useState(false);
  const isAt = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));
  const current = (href: string) => (isAt(href) ? "page" : undefined);
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 border-t bg-card pb-[env(safe-area-inset-bottom)] sm:hidden print:hidden">
      <ul className="grid grid-cols-4">
        <li>
          <Link href="/" aria-current={current("/")} className={itemClass(isAt("/"))}>
            <HouseIcon aria-hidden className="size-5" /> Home
          </Link>
        </li>
        <li>
          <Link href="/approvals" aria-current={current("/approvals")} className={itemClass(isAt("/approvals"))}>
            <CircleCheckBigIcon aria-hidden className="size-5" /> Approvals
            <CountBadge count={approvalsWaiting} meaning="waiting on you" isYourTurn className="absolute top-1.5 left-1/2 ml-1.5" />
          </Link>
        </li>
        <li>
          <Sheet open={isListOpen} onOpenChange={setIsListOpen}>
            <SheetTrigger className={itemClass(moduleFor(pathname) !== null)}>
              <LayoutGridIcon aria-hidden className="size-5" /> Modules
            </SheetTrigger>
            <SheetContent side="bottom" className="max-h-[85dvh] overflow-y-auto rounded-t-lg">
              <SheetHeader className="pb-0"><SheetTitle>Modules</SheetTitle></SheetHeader>
              <div className="flex flex-col gap-4 px-4 pb-6">
                <UnitSwitcher className="w-full" />
                <ModuleList onNavigate={() => setIsListOpen(false)} />
              </div>
            </SheetContent>
          </Sheet>
        </li>
        <li>
          <ProfileMenu trigger={<button type="button" className={itemClass(isAt("/profile"))} />}>
            <UserIcon aria-hidden className="size-5" /> Profile
          </ProfileMenu>
        </li>
      </ul>
    </nav>
  );
}
