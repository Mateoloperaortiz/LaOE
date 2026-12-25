"use client";

import { useRef } from "react";
import { useDismissibleMenu } from "@/shared/admin-kit/use-dismissible-menu";
import { t } from "@/shared/copy/client";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { PlusIcon } from "@/shared/ui/icons/PlusIcon";
import type { CreateItem } from "../_kit/create-items";

// El botón «Crear» de la barra superior (ADR-167): lo que el actor puede crear, cada cosa dentro de
// su alcance, y lo mismo que ofrece ⌘K como acción. Sin nada que crear no aparece. Se abre con C
// cuando la pantalla no tiene su propio «Nuevo».

export function CreateMenu({ items }: { items: CreateItem[] }) {
  const menu = useRef<HTMLDetailsElement>(null);
  useDismissibleMenu(menu);
  if (items.length === 0) return null;
  return (
    <details
      ref={menu}
      className="admin-create"
      data-shortcut="crear"
      onToggle={(event) => {
        if (event.currentTarget.open) {
          event.currentTarget.querySelector<HTMLElement>("a")?.focus();
        }
      }}
    >
      <summary>
        <PlusIcon size={18} />
        <span className="admin-create-label">{t("T-4897")}</span>
      </summary>
      <ul className="admin-create-menu">
        {items.map((item) => (
          <li key={item.href}>
            <Link href={item.href} onClick={() => menu.current?.removeAttribute("open")}>
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </details>
  );
}
