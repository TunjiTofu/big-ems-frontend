"use client";

import { CircleCheckBigIcon, HouseIcon, LogOutIcon, type LucideIcon, PanelLeftCloseIcon, PanelLeftOpenIcon, UserIcon } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { SIDEBAR_COOKIE, savePreference } from "@/lib/preferences";
import { signOut } from "@/lib/session/client";
import { cn } from "@/lib/utils";
import { mainMenu, moduleFor, navItemFor } from "@/modules/registry";
import { CountBadge } from "./count-badge";
import { useSession } from "./session-context";
import { useShellSummary } from "./use-shell-summary";

export function LogoTile({ size = 40 }: { size?: number }) {
  return (
    <span className="flex shrink-0 items-center justify-center rounded-lg bg-card" style={{ width: size, height: size }}>
      <Image src="/big-logo.png" alt="" width={Math.round(size * 0.68)} height={Math.round(size * 0.75)} />
    </span>
  );
}

type ItemProps = { icon: LucideIcon; label: string; isCollapsed: boolean; children?: ReactNode } & (
  | { href: string; isActive: boolean; onClick?: never }
  | { href?: never; isActive?: never; onClick: () => void }
);

const ITEM = "relative flex h-11 w-full items-center gap-3 rounded-md px-3.5 text-left outline-sidebar-ring hover:bg-sidebar-accent focus-visible:outline-2";

/** A link to a page, or a button when it does something. */
function SidebarItem({ href, icon: Icon, label, isActive, isCollapsed, onClick, children }: ItemProps) {
  return (
    <li>
      <Tooltip>
        <TooltipTrigger
          render={
            href === undefined ? (
              <button type="button" onClick={onClick} className={ITEM} />
            ) : (
              <Link
                href={href}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  ITEM,
                  isActive && "bg-sidebar-accent font-medium before:absolute before:inset-y-2 before:left-0 before:w-1 before:rounded-full before:bg-sky",
                )}
              />
            )
          }
        >
          <Icon aria-hidden className="size-5 shrink-0" />
          <span className={cn("flex-1 truncate max-lg:sr-only", isCollapsed && "sr-only")}>{label}</span>
          {children}
        </TooltipTrigger>
        {/* Names the icon while the sidebar is narrow. */}
        <TooltipContent side="right" className={cn(!isCollapsed && "lg:hidden")}>{label}</TooltipContent>
      </Tooltip>
    </li>
  );
}

/** 248px on desktop, or 72px of icons when collapsed. Tablets always get the icons. */
export function Sidebar({ startsCollapsed }: { startsCollapsed: boolean }) {
  const [isCollapsed, setIsCollapsed] = useState(startsCollapsed);
  const [hasSignOutFailed, setHasSignOutFailed] = useState(false);
  const { can } = useSession();
  const { approvalsWaiting } = useShellSummary();
  const pathname = usePathname();
  const { modules, groups } = mainMenu(can);
  const activeId = moduleFor(pathname)?.id;
  const activeScreen = navItemFor(groups.flatMap((group) => group.items), pathname)?.href;
  const menu = useRef<HTMLElement>(null);
  // A long menu scrolls, so the current page's item can start out of sight.
  useEffect(() => {
    menu.current?.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest" });
  }, [pathname]);

  return (
    <aside
      className={cn(
        "sticky top-0 hidden h-dvh w-[72px] shrink-0 flex-col bg-sidebar text-sidebar-foreground sm:flex print:hidden",
        !isCollapsed && "lg:w-[248px]",
      )}
    >
      <div className="flex h-16 items-center gap-3 px-4">
        <LogoTile />
        <span className={cn("text-lg font-semibold max-lg:sr-only", isCollapsed && "sr-only")}>BIG-EMS</span>
      </div>
      <nav ref={menu} aria-label="Main" className="flex flex-1 flex-col gap-2 overflow-y-auto px-3 py-2">
        <ul className="flex flex-col gap-1">
          <SidebarItem href="/" icon={HouseIcon} label="Home" isActive={pathname === "/"} isCollapsed={isCollapsed} />
          <SidebarItem href="/approvals" icon={CircleCheckBigIcon} label="Approvals" isActive={pathname.startsWith("/approvals")} isCollapsed={isCollapsed}>
            <CountBadge
              count={approvalsWaiting}
              meaning="waiting on you"
              isYourTurn
              className={cn("max-lg:absolute max-lg:top-0.5 max-lg:right-0.5", isCollapsed && "absolute top-0.5 right-0.5")}
            />
          </SidebarItem>
          {modules.map((entry) => (
            <SidebarItem key={entry.id} href={entry.href} icon={entry.icon} label={entry.label} isActive={entry.id === activeId} isCollapsed={isCollapsed} />
          ))}
        </ul>
        {groups.map((group) => (
          <div key={group.label} className="border-t border-sidebar-border pt-2">
            <p aria-hidden className={cn("type-small px-3.5 pb-1 text-sidebar-foreground/80 max-lg:hidden", isCollapsed && "hidden")}>{group.label}</p>
            <ul aria-label={group.label}>
              {group.items.map((item) => (
                <SidebarItem key={item.href} href={item.href} icon={item.icon} label={item.label} isActive={item.href === activeScreen} isCollapsed={isCollapsed} />
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <div className="flex flex-col gap-1 border-t border-sidebar-border p-3">
        <ul aria-label="Your account" className="flex flex-col gap-1">
          <SidebarItem href="/profile" icon={UserIcon} label="Profile" isActive={pathname.startsWith("/profile")} isCollapsed={isCollapsed} />
          <SidebarItem
            icon={LogOutIcon}
            label="Sign out"
            isCollapsed={isCollapsed}
            onClick={() => {
              setHasSignOutFailed(false);
              signOut().catch(() => setHasSignOutFailed(true));
            }}
          />
        </ul>
        {hasSignOutFailed && (
          // Beside the sidebar, because the icons alone leave no room for a sentence.
          <p role="alert" className="absolute bottom-3 left-full z-50 ml-3 w-72 rounded-lg border bg-card p-3 text-destructive shadow-lg">
            You are still signed in. Check your connection and try again.
          </p>
        )}
        <button
          type="button"
          aria-expanded={!isCollapsed}
          className={cn(ITEM, "hidden lg:flex")}
          onClick={() => {
            savePreference(SIDEBAR_COOKIE, isCollapsed ? null : "collapsed");
            setIsCollapsed(!isCollapsed);
          }}
        >
          {isCollapsed ? <PanelLeftOpenIcon aria-hidden className="size-5 shrink-0" /> : <PanelLeftCloseIcon aria-hidden className="size-5 shrink-0" />}
          <span className={cn(isCollapsed && "sr-only")}>{isCollapsed ? "Show menu names" : "Collapse menu"}</span>
        </button>
      </div>
    </aside>
  );
}
