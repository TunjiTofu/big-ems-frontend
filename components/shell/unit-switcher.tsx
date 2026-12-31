"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { SearchSelect } from "@/components/shared/search-select";
import { UNIT_COOKIE, savePreference } from "@/lib/preferences";
import { cn } from "@/lib/utils";
import { useSession } from "./session-context";

/** Only for people with more than one unit in scope. */
export function UnitSwitcher({ className }: { className?: string }) {
  const { me, unitId } = useSession();
  const router = useRouter();
  const queryClient = useQueryClient();
  if (me.units.length < 2) return null;
  return (
    <SearchSelect
      aria-label="Unit"
      className={cn("sm:w-54", className)}
      options={[{ value: "", label: "All units" }, ...me.units.map((unit) => ({ value: unit.id, label: unit.name }))]}
      value={unitId ?? ""}
      onChange={(unit) => {
        savePreference(UNIT_COOKIE, unit || null);
        router.refresh();
        void queryClient.invalidateQueries();
      }}
    />
  );
}
