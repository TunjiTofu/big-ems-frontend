import "server-only";
import { cookies } from "next/headers";
import { cache } from "react";
import { ApiError } from "@/lib/api/client";
import { serverApi } from "@/lib/api/server";
import { getMe } from "@/lib/api/session";
import type { Me } from "@/lib/api/types";
import { type Can, createCan } from "@/lib/permissions";
import { UNIT_COOKIE } from "@/lib/preferences";

/** The signed-in person, or null. Read once per request. */
export const getSession = cache(async (): Promise<{ me: Me; can: Can } | null> => {
  try {
    const { data: me } = await getMe(await serverApi());
    return { me, can: createCan(me.id, me.grants) };
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
});

/** The unit chosen in the unit switcher, if it is still in the person's scope. Null means all units. */
export async function getUnitId(): Promise<string | null> {
  const session = await getSession();
  const chosen = (await cookies()).get(UNIT_COOKIE)?.value;
  return session?.me.units.find((unit) => unit.id === chosen)?.id ?? null;
}
