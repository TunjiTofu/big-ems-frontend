"use client";

import { useQueryClient } from "@tanstack/react-query";
import { usePathname } from "next/navigation";
import { type ReactNode, createContext, memo, useCallback, useContext, useMemo, useState } from "react";
import { Notice } from "@/components/shared/notice";
import { messageOf } from "@/hooks/use-submit";

type Message = { id: number; text: string; path: string; isProblem: boolean };
type AdminActions = {
  /** Says what was done, and loads again whatever may have changed. `path` is the page that shows it. */
  done: (text: string, path?: string) => void;
  /** Does one thing at once, and says how it went. */
  run: (action: () => Promise<unknown>, text: string) => Promise<void>;
};
const AdminContext = createContext<AdminActions | null>(null);
export function useAdmin(): AdminActions {
  const value = useContext(AdminContext);
  if (!value) throw new Error("useAdmin needs AdminMessages");
  return value;
}

export function AdminMessages({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<Message | null>(null);
  const client = useQueryClient();
  const pathname = usePathname();
  const say = useCallback((text: string, path: string, isProblem: boolean) => setMessage((old) => ({ id: (old?.id ?? 0) + 1, text, path, isProblem })), []);
  const value = useMemo<AdminActions>(() => {
    // Roles, places and rules also shape menus and forms elsewhere.
    // A page that is being left does not load again: what it showed may be gone.
    const refresh = (stays = true) => void client.invalidateQueries({ refetchType: stays ? "active" : "none" });
    return {
      done: (text, path = pathname) => {
        say(text, path, false);
        refresh(path === pathname);
      },
      run: async (action, text) => {
        try {
          await action();
          say(text, pathname, false);
          refresh();
        } catch (error) {
          say(messageOf(error), pathname, true);
        }
      },
    };
  }, [client, pathname, say]);
  return (
    <AdminContext value={value}>
      <div className="flex flex-col gap-4">
        {message?.path === pathname && <Shown key={message.id} message={message} />}
        {children}
      </div>
    </AdminContext>
  );
}

const Shown = memo(function Shown({ message: { text, isProblem } }: { message: Message }) {
  return isProblem ? <p role="alert" className="rounded-lg bg-danger p-3 text-danger-foreground">{text}</p> : <Notice tone="success" takesFocus>{text}</Notice>;
});
