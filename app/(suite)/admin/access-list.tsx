import { CheckIcon, ShieldIcon } from "lucide-react";
import type { ReactNode } from "react";
import type { Permission } from "@/lib/permissions";
import { PERMISSION_MENUS } from "@/modules/admin/permission-catalogue";

export const SensitiveMark = ({ text = "Sensitive" }: { text?: string }) => (
  <span className="type-small inline-flex items-center gap-1 rounded-sm bg-neutral px-1.5 py-0.5 text-neutral-foreground"><ShieldIcon aria-hidden className="size-3.5 shrink-0" />{text}</span>
);

/** What a role or a person may do, menu by menu. Menus without any access are left out. */
export function AccessList({ permissions, detail }: { permissions: readonly string[]; detail?: (permission: Permission) => ReactNode }) {
  const menus = PERMISSION_MENUS.map((menu) => ({ ...menu, permissions: menu.permissions.filter(({ id }) => permissions.includes(id)) })).filter((menu) => menu.permissions.length > 0);
  if (menus.length === 0) return <p className="text-muted-foreground">Nothing yet.</p>;
  return (
    <ul className="divide-y">
      {menus.map((menu) => (
        <li key={menu.id} className="grid gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0 sm:grid-cols-[11rem_minmax(0,1fr)]">
          <h3 className="font-medium">{menu.name}</h3>
          <ul className="flex flex-col gap-2">
            {menu.permissions.map(({ id, name, explanation, sensitive }) => (
              <li key={id} className="flex gap-2">
                <CheckIcon aria-hidden className="mt-1 size-4 shrink-0 text-primary" />
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-x-2">{name}{sensitive && <SensitiveMark />}</p>
                  <p className="type-small text-muted-foreground">{explanation}</p>
                  {detail?.(id)}
                </div>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}
