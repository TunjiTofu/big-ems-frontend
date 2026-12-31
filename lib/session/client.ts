import { endDemoSession, startDemoSession } from "@/lib/api/session";
import { UNIT_COOKIE, savePreference } from "@/lib/preferences";
import { safeReturnPath, signInAddress } from "@/lib/session/shared";

// Both load a fresh page, so nothing one person saw stays in memory for the next.

export async function signIn(personId: string, returnTo?: string | null) {
  await startDemoSession(personId);
  // Everybody starts with all their units, whatever was chosen before.
  savePreference(UNIT_COOKIE, null);
  window.location.assign(safeReturnPath(returnTo));
}

export async function signOut({ returnTo, reason }: { returnTo?: string; reason?: "idle" } = {}) {
  await endDemoSession();
  savePreference(UNIT_COOKIE, null);
  window.location.assign(signInAddress(returnTo, reason));
}
