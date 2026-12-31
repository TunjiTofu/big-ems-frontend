import type { Metadata } from "next";
import { notFound } from "next/navigation";

export const metadata: Metadata = { title: "Page not found" };

/** Any address without a screen, so that "not found" shows inside the shell. */
export default function UnknownPage() {
  notFound();
}
