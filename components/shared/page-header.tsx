"use client";

import { ArrowLeftIcon, EllipsisIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { useShowTitleInShell } from "./page-title";

export type PageHeaderAction = { label: string; onSelect: () => void; destructive?: boolean };

type PageHeaderProps = {
  title: string;
  description?: ReactNode;
  back?: { href: string; label: string };
  /** The status badge on a detail page. */
  status?: ReactNode;
  /** One button. Everything else goes in `menu`. */
  primaryAction?: ReactNode;
  menu?: PageHeaderAction[];
};

export function PageHeader({ title, description, back, status, primaryAction, menu = [] }: PageHeaderProps) {
  const isTitleInShell = useShowTitleInShell(title);
  return (
    <header className="flex flex-col gap-2">
      {back && (
        <Link
          href={back.href}
          className="inline-flex min-h-11 w-fit items-center gap-1 rounded-sm text-primary hover:underline sm:min-h-6"
        >
          <ArrowLeftIcon aria-hidden className="size-4" />
          {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {/* On phones the shell's top bar shows the title. */}
            <h1 className={cn("type-page-title break-words", isTitleInShell && "max-sm:sr-only")}>{title}</h1>
            {status}
          </div>
          {description && <p className="text-muted-foreground">{description}</p>}
        </div>
        {(primaryAction || menu.length > 0) && (
          <div className="flex items-center gap-2 print:hidden">
            {primaryAction}
            {menu.length > 0 && (
              <DropdownMenu>
                <DropdownMenuTrigger render={<Button variant="outline" size="icon" aria-label="More actions" />}>
                  <EllipsisIcon aria-hidden />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  {menu.map((action) => (
                    <DropdownMenuItem
                      key={action.label}
                      variant={action.destructive ? "destructive" : "default"}
                      onClick={action.onSelect}
                    >
                      {action.label}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        )}
      </div>
    </header>
  );
}
