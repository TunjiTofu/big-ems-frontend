import type { ListResponse } from "@/lib/api/types";

type CsvValue = string | number | null;

function escapeCell(value: CsvValue): string {
  if (value === null) return "";
  if (typeof value === "number") return String(value);
  // A leading = + - @ would run as a formula when the file is opened in Excel.
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

export function toCsv(headers: string[], rows: CsvValue[][]): string {
  return [headers, ...rows].map((row) => row.map(escapeCell).join(",")).join("\r\n");
}

export function downloadCsv(filename: string, csv: string) {
  // The byte order mark lets Excel read ₦ and accented names correctly.
  const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

/** Reads every page of a list, for an export. */
export async function listAll<T>(load: (page: number) => Promise<ListResponse<T>>): Promise<T[]> {
  const items: T[] = [];
  for (let page = 1; ; page += 1) {
    const { data, meta } = await load(page);
    items.push(...data);
    if (data.length === 0 || page * meta.perPage >= meta.total) return items;
  }
}
