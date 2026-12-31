import { notFound } from "next/navigation";

/** Pages under /dev exist in development only. */
export default function DevLayout({ children }: LayoutProps<"/dev">) {
  if (process.env.NODE_ENV === "production") notFound();
  return children;
}
