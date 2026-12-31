import type { Metadata } from "next";
import { Gallery } from "./gallery";

export const metadata: Metadata = { title: "Shared components" };

export default function ComponentsPage() {
  return <Gallery />;
}
