import { todayInLagos } from "@/lib/dates";

/** This year and the next. From November the page opens on the next one, because that is when people plan it. */
export function planYears() {
  const [year, month] = todayInLagos().split("-").map(Number);
  return { years: [year, year + 1], usual: month >= 11 ? year + 1 : year };
}
export function readYear(params: URLSearchParams): number {
  const { years, usual } = planYears();
  return years.find((year) => String(year) === params.get("year")) ?? usual;
}
