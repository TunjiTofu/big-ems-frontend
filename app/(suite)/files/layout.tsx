import type { ReactNode } from "react";
import { FilesProvider } from "./files-context";

/** Uploads go on, and the Undo message stays, while a person moves from folder to folder. */
export default function FilesLayout({ children }: { children: ReactNode }) {
  return <FilesProvider>{children}</FilesProvider>;
}
