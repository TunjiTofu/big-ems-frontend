/** Display choices kept in cookies so the server draws the page right first time. No personal data. */
export const UNIT_COOKIE = "big_ems_unit";
export const SIDEBAR_COOKIE = "big_ems_sidebar";

const YEAR = 31_536_000;

/** The chosen unit lasts until the browser closes or somebody signs in or out. The sidebar stays as it was left. */
export function savePreference(name: typeof UNIT_COOKIE | typeof SIDEBAR_COOKIE, value: string | null) {
  const age = !value ? "; Max-Age=0" : name === UNIT_COOKIE ? "" : `; Max-Age=${YEAR}`;
  document.cookie = `${name}=${encodeURIComponent(value ?? "")}; Path=/; SameSite=Lax${age}`;
}
