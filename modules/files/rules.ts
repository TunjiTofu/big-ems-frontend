import type { FileKind, FileLevel, ShareLevel, ShareTargetKind } from "@/lib/api/types";
import { formatNumber } from "@/lib/format";

/** The screens and the API check files with the same rules. */
export const FILE_TYPES: Record<string, { kind: Exclude<FileKind, "folder">; mime: string }> = {
  pdf: { kind: "pdf", mime: "application/pdf" },
  jpg: { kind: "image", mime: "image/jpeg" },
  jpeg: { kind: "image", mime: "image/jpeg" },
  png: { kind: "image", mime: "image/png" },
  webp: { kind: "image", mime: "image/webp" },
  doc: { kind: "word", mime: "application/msword" },
  docx: { kind: "word", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" },
  xls: { kind: "excel", mime: "application/vnd.ms-excel" },
  xlsx: { kind: "excel", mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
  csv: { kind: "other", mime: "text/csv" },
  txt: { kind: "other", mime: "text/plain" },
  pptx: { kind: "other", mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation" },
};
/** A placeholder until BIG ICT sets the real one. */
export const MAX_FILE_MB = 50;

export const extensionOf = (name: string) => (name.includes(".") ? name.split(".").pop()!.toLowerCase() : "");
export const kindOf = (name: string): FileKind => FILE_TYPES[extensionOf(name)]?.kind ?? "other";
export const mimeOf = (name: string) => FILE_TYPES[extensionOf(name)]?.mime ?? "application/octet-stream";

export const KIND_NAMES: Record<FileKind, string> = { folder: "Folder", pdf: "PDF", image: "Picture", word: "Word document", excel: "Excel workbook", other: "File" };

const LEVELS: FileLevel[] = ["view", "comment", "edit", "manage"];
export const isAtLeast = (level: FileLevel | null, wanted: FileLevel) => level !== null && LEVELS.indexOf(level) >= LEVELS.indexOf(wanted);
export const highest = (levels: (FileLevel | null)[]): FileLevel | null => levels.reduce<FileLevel | null>((best, level) => (level && !isAtLeast(best, level) ? level : best), null);

export const LEVEL_NAMES: Record<FileLevel, string> = { view: "View", comment: "Comment", edit: "Edit", manage: "Manage" };
export const LEVEL_HINTS: Record<ShareLevel, string> = {
  view: "Open and download it.",
  comment: "Open it and write comments.",
  edit: "Open it, comment, and add new versions.",
};
const WILL: Record<ShareLevel, string> = { view: "open it but not change it", comment: "open it and comment", edit: "edit" };

/** "Everyone in Guest house (24 people) will be able to edit." */
export function shareStatement(kind: ShareTargetKind, name: string, people: number, level: ShareLevel): string {
  if (kind === "person") return `${name} will be able to ${WILL[level]}.`;
  const count = `${formatNumber(people)} ${people === 1 ? "person" : "people"}`;
  return `${kind === "role" ? `Everyone with the role ${name}` : `Everyone in ${name}`} (${count}) will be able to ${WILL[level]}.`;
}

/** The first problem with a file or folder name, or null. */
export function nameProblem(name: string): string | null {
  const text = name.trim();
  if (text === "") return "Enter a name.";
  if (text.length > 120) return "Shorten the name to 120 characters or fewer.";
  if (/[\\/:*?"<>|]/.test(text)) return "Leave out these signs: \\ / : * ? \" < > |";
  return null;
}

/** "Report.pdf" becomes "Report (2).pdf" when the name is taken. */
export function freeName(name: string, taken: readonly string[]): string {
  const used = new Set(taken.map((item) => item.toLowerCase()));
  if (!used.has(name.toLowerCase())) return name;
  const extension = extensionOf(name);
  const base = extension ? name.slice(0, -(extension.length + 1)) : name;
  for (let number = 2; ; number += 1) {
    const next = `${base} (${number})${extension ? `.${extension}` : ""}`;
    if (!used.has(next.toLowerCase())) return next;
  }
}
