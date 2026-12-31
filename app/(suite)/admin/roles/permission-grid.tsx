"use client";

import { ShieldIcon } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import type { Permission } from "@/lib/permissions";
import { ACTION_NAMES, MAIN_ACTIONS, PERMISSION_MENUS, type PermissionInfo, type PermissionMenu, withViews } from "@/modules/admin/permission-catalogue";

const MODULES = [...new Set(PERMISSION_MENUS.map(({ module }) => module))];
type GridProps = { value: Permission[]; onChange: (permissions: Permission[]) => void; describedBy?: string };

/** One line for each menu, with View, Create, Edit, Delete and Approve, and then what only that menu has. */
export function PermissionGrid({ value, onChange, describedBy }: GridProps) {
  const set = (menu: PermissionMenu, ids: Permission[], isOn: boolean) => {
    if (isOn) return onChange(withViews([...value, ...ids]));
    const view = menu.permissions.find(({ action }) => action === "view");
    // Without View, the other actions of such a menu mean nothing.
    const gone = menu.needsView && view && ids.includes(view.id) ? menu.permissions.filter(({ action, id }) => action !== "extra" || ids.includes(id)).map(({ id }) => id) : ids;
    onChange(value.filter((id) => !gone.includes(id)));
  };
  return (
    <div className="flex flex-col gap-4" aria-describedby={describedBy}>
      {MODULES.map((module) => {
        const menus = PERMISSION_MENUS.filter((menu) => menu.module === module);
        const count = menus.flatMap(({ permissions }) => permissions).filter(({ id }) => value.includes(id)).length;
        return (
          <section key={module} aria-label={module} className="rounded-lg border bg-card">
            <h3 className="flex items-baseline gap-2 border-b px-4 py-3 font-medium sm:px-5">{module}<span className="type-small font-normal text-muted-foreground tabular-nums">{count === 0 ? "No access" : `${count} ticked`}</span></h3>
            <ul className="divide-y">{menus.map((menu) => <MenuRow key={menu.id} menu={menu} value={value} onSet={(ids, isOn) => set(menu, ids, isOn)} />)}</ul>
          </section>
        );
      })}
    </div>
  );
}

function MenuRow({ menu, value, onSet }: { menu: PermissionMenu; value: Permission[]; onSet: (ids: Permission[], isOn: boolean) => void }) {
  const ids = menu.permissions.map(({ id }) => id);
  const hasAll = ids.every((id) => value.includes(id));
  const box = (permission: PermissionInfo, text: string) => (
    // The words on screen come first in the name, so that voice control finds the box.
    <Checkbox key={permission.id} aria-label={`${text}: ${menu.name}${permission.sensitive ? ", sensitive" : ""}`} checked={value.includes(permission.id)} onChange={(event) => onSet([permission.id], event.target.checked)}>
      <span>{text}{permission.sensitive && <ShieldIcon aria-hidden className="ml-1 inline size-3.5 align-[-2px] text-muted-foreground" />}</span>
    </Checkbox>
  );
  return (
    <li>
      <fieldset className="grid gap-x-4 px-4 py-3 sm:px-5 lg:grid-cols-[13rem_minmax(0,1fr)]">
        <legend className="sr-only">{menu.name}</legend>
        <div className="flex items-start justify-between gap-2 lg:flex-col lg:justify-start lg:gap-0">
          <p aria-hidden className="pt-2.5 font-medium sm:pt-1.5">{menu.name}</p>
          {ids.length > 1 && <button type="button" onClick={() => onSet(ids, !hasAll)} className="type-small min-h-11 rounded-sm text-primary hover:underline sm:min-h-7">{hasAll ? "Clear" : "Tick all"}<span className="sr-only">: {menu.name}</span></button>}
        </div>
        <div className="min-w-0">
          <div className="grid grid-cols-3 gap-x-3 sm:grid-cols-5">
            {MAIN_ACTIONS.map((action) => {
              const permission = menu.permissions.find((item) => item.action === action);
              return permission ? box(permission, ACTION_NAMES[action]) : <span key={action} className="max-sm:hidden" />;
            })}
          </div>
          <div className="flex flex-wrap gap-x-6">{menu.permissions.filter(({ action }) => action === "extra").map((permission) => box(permission, permission.name))}</div>
          <details className="type-small">
            <summary className="flex min-h-11 w-fit cursor-pointer items-center text-primary hover:underline sm:min-h-7">What these mean<span className="sr-only">: {menu.name}</span></summary>
            <dl className="flex flex-col gap-1 pb-1 text-muted-foreground">
              {menu.permissions.map(({ id, action, name, explanation }) => <div key={id}><dt className="inline font-medium text-foreground">{action === "extra" ? name : ACTION_NAMES[action]}: </dt><dd className="inline">{explanation}</dd></div>)}
            </dl>
          </details>
        </div>
      </fieldset>
    </li>
  );
}
