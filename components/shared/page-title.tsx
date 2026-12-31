"use client";

import { type ReactNode, createContext, useContext, useEffect, useMemo, useState } from "react";

type PageTitle = { title: string | null; setTitle: (title: string | null) => void };
const PageTitleContext = createContext<PageTitle | null>(null);

/** Lets a page's header name the page in the shell's phone top bar. */
export function PageTitleProvider({ children }: { children: ReactNode }) {
  const [title, setTitle] = useState<string | null>(null);
  const value = useMemo(() => ({ title, setTitle }), [title]);
  return <PageTitleContext value={value}>{children}</PageTitleContext>;
}

export const usePageTitle = () => useContext(PageTitleContext)?.title ?? null;

/** Returns true when a shell is showing the title. */
export function useShowTitleInShell(title: string): boolean {
  const setTitle = useContext(PageTitleContext)?.setTitle;
  useEffect(() => {
    setTitle?.(title);
    return () => setTitle?.(null);
  }, [setTitle, title]);
  return setTitle !== undefined;
}
