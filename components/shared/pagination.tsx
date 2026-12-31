import { Button } from "@/components/ui/button";
import type { ListMeta } from "@/lib/api/types";
import { formatNumber } from "@/lib/format";

/** "1–25 of 64", with Previous and Next when there is more than one page. */
export function Pagination({ meta: { page, perPage, total }, onPageChange }: { meta: ListMeta; onPageChange: (page: number) => void }) {
  const first = (page - 1) * perPage + 1;
  const last = Math.min(page * perPage, total);
  return (
    <nav aria-label="Pages" className="flex flex-wrap items-center justify-between gap-3">
      <p role="status" className="text-muted-foreground tabular-nums">
        {formatNumber(first)}–{formatNumber(last)} of {formatNumber(total)}
      </p>
      {total > perPage && (
        <div className="flex gap-2">
          <Button variant="outline" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>Previous</Button>
          <Button variant="outline" disabled={last >= total} onClick={() => onPageChange(page + 1)}>Next</Button>
        </div>
      )}
    </nav>
  );
}
