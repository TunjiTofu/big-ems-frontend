"use client";

import { type ReactNode, createContext, useContext, useMemo } from "react";
import type { Me } from "@/lib/api/types";
import { type Can, createCan } from "@/lib/permissions";

type SessionValue = {
  me: Me;
  can: Can;
  /** The unit chosen in the unit switcher. Null means all units in scope. */
  unitId: string | null;
};
const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ me, unitId, children }: { me: Me; unitId: string | null; children: ReactNode }) {
  const value = useMemo(() => ({ me, unitId, can: createCan(me.id, me.grants) }), [me, unitId]);
  return <SessionContext value={value}>{children}</SessionContext>;
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useSession works only inside the app shell.");
  return value;
}
