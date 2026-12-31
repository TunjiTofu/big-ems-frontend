import Link from "next/link";
import { type ReactNode, useId } from "react";
import { cn } from "@/lib/utils";

type SectionCardProps = {
  title: string;
  /** Beside the title, for example a count. */
  badge?: ReactNode;
  link?: { label: string; href: string };
  /** Set it when another page links here. */
  id?: string;
  /** False lets a list run to the card's edges. */
  padded?: boolean;
  children: ReactNode;
};

export function SectionCard({ title, badge, link, id, padded = true, children }: SectionCardProps) {
  const titleId = useId();
  return (
    <section id={id} aria-labelledby={titleId} className="min-w-0 scroll-mt-20 rounded-lg border bg-card">
      <div className="flex flex-wrap items-center gap-x-3 px-4 pt-4 sm:px-5">
        <h2 id={titleId} className="type-section-title">{title}</h2>
        {badge}
        {link && (
          <Link href={link.href} className="ml-auto inline-flex min-h-11 items-center rounded-sm text-primary hover:underline focus-visible:outline-2 sm:min-h-7">
            {link.label}
          </Link>
        )}
      </div>
      <div className={cn("pt-3", padded && "px-4 pb-4 sm:px-5 sm:pb-5")}>{children}</div>
    </section>
  );
}
