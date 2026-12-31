"use client";

import { LogOutIcon, UserIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { type ReactElement, type ReactNode, useState } from "react";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { signOut } from "@/lib/session/client";
import { useSession } from "./session-context";

export function ProfileMenu({ trigger, children }: { trigger: ReactElement; children: ReactNode }) {
  const { me } = useSession();
  const router = useRouter();
  const [hasFailed, setHasFailed] = useState(false);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={trigger}>{children}</DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72 max-w-[calc(100vw-2rem)]">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex flex-col gap-0.5 px-2 py-2">
            <span className="type-body break-words text-foreground">{me.name}</span>
            <span className="type-small font-normal">{[me.jobTitle, me.unit?.name].filter(Boolean).join(", ")}</span>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => router.push("/profile")}>
          <UserIcon aria-hidden /> Profile
        </DropdownMenuItem>
        <DropdownMenuItem
          closeOnClick={false}
          onClick={() => {
            setHasFailed(false);
            signOut().catch(() => setHasFailed(true));
          }}
        >
          <LogOutIcon aria-hidden /> Sign out
        </DropdownMenuItem>
        {hasFailed && <p role="alert" className="type-small p-2 text-destructive">You are still signed in. Check your connection and try again.</p>}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
