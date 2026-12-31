import type { ReactNode } from "react";
import { AdminMessages } from "./messages";

/** Carries the result of an action to the page that follows it. */
export default function AdminLayout({ children }: { children: ReactNode }) {
  return <AdminMessages>{children}</AdminMessages>;
}
